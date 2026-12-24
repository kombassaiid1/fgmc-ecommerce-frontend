"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Banner, Button, InlineStack, Select, Spinner, Text } from "@shopify/polaris";
import type { eventWithTime } from "@rrweb/types";
import type { Replayer } from "rrweb";
import "rrweb/dist/style.css";

import type { AssistCommand, AssistStatus } from "@/lib/remote-assist";
import { offerDirect, type DirectLink } from "@/lib/remote-assist-direct";

/** The server holds each request until there is news, so this is only a breath between two of them. */
const POLL_MS = 30;
/** Kept behind the customer by this much, to replay movements at their real pace. */
const BUFFER_MS = 50;
/** The direct line delivers steadily: hardly anything to smooth out. */
const BUFFER_DIRECT_MS = 8;
const KEYS = ["Backspace", "Delete", "Enter", "Escape", "Tab", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];

type Status = AssistStatus | "starting" | "error";
type Choice = { id: number; value: string; options: { label: string; value: string }[] };

const MESSAGES: Record<Status, string> = {
  starting: "Envoi de la demande…",
  pending: "En attente de la réponse du client (60 secondes)…",
  active: "Connecté",
  refused: "Le client a refusé la demande.",
  expired: "Le client n'a pas répondu à temps.",
  ended: "La session est terminée.",
  error: "La session a été interrompue.",
};

async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/admin/remote-assist${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    keepalive: path.endsWith("/end"),
  });
  const data = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!response.ok) throw new Error(data?.message || `Erreur ${response.status}`);
  return data as T;
}

/**
 * The customer's banner is left out of the copy: do not draw the empty box standing for it. Added here because
 * rrweb's own style rules are lost once the copy loads the shop's stylesheets; so is the one hiding <noscript>.
 */
function hideLeftovers(page: Document | null) {
  if (!page?.head || page.getElementById("remote-assist-hide")) return;
  const style = page.createElement("style");
  style.id = "remote-assist-hide";
  style.textContent = ".rr-block { visibility: hidden !important; } noscript { display: none !important; }";
  page.head.appendChild(style);
}

/** The admin's side of remote help: a live copy of the customer's tab that can be clicked, typed in and scrolled. */
export function RemoteAssistViewer({ clientId, onClose }: { clientId: string; onClose: () => void }) {
  const [clientName, setClientName] = useState("Client");
  const [status, setStatus] = useState<Status>("starting");
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [isDirect, setIsDirect] = useState(false);
  const [page, setPage] = useState({ width: 0, height: 0 });
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [choice, setChoice] = useState<Choice | null>(null);

  const stage = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const keyboard = useRef<HTMLTextAreaElement>(null);
  const replayer = useRef<Replayer | null>(null);
  const sessionId = useRef<string | null>(null);
  const direct = useRef<DirectLink | null>(null);
  const outbox = useRef<AssistCommand[]>([]);
  const sending = useRef(false);
  const lastPointer = useRef(0);

  const scale = page.width ? Math.min(stageSize.width / page.width, stageSize.height / page.height) : 1;

  /**
   * One request at a time, so that actions arrive in order. What happens while it travels leaves together in the
   * next one, with pointer moves, scrolling and typing merged: nothing piles up on a slow line.
   */
  const send = useCallback((command: AssistCommand) => {
    if (!sessionId.current) return;
    // Straight to the customer's tab: no request to wait for, so nothing to group.
    if (direct.current?.isOpen()) return direct.current.send({ commands: [command] });
    const queue = outbox.current;
    const last = queue[queue.length - 1];
    if (command.type === "pointer" && last?.type === "pointer") queue[queue.length - 1] = command;
    else if (command.type === "scroll" && last?.type === "scroll" && last.id === command.id) {
      queue[queue.length - 1] = { ...command, dx: last.dx + command.dx, dy: last.dy + command.dy };
    } else if (command.type === "text" && last?.type === "text") queue[queue.length - 1] = { type: "text", text: last.text + command.text };
    else queue.push(command);

    if (sending.current) return;
    sending.current = true;
    void (async () => {
      while (outbox.current.length && sessionId.current) {
        await api(`/${sessionId.current}/commands`, { commands: outbox.current.splice(0, 50) }).catch(() => {});
      }
      sending.current = false;
    })();
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let frame = 0;
    let after = 0;
    let liveSince = 0;
    /** Admin clock minus customer clock, plus the quickest delivery seen. */
    let offset = Number.POSITIVE_INFINITY;
    const queue: eventWithTime[] = [];

    /** Plays what is due, so that the pointer and the scrolling move as they did on the customer's side. */
    const play = () => {
      const current = replayer.current;
      let played = false;
      while (current && queue.length && queue[0].timestamp + offset + (direct.current?.isOpen() ? BUFFER_DIRECT_MS : BUFFER_MS) <= Date.now()) {
        const event = queue.shift()!;
        // 4 is the page's size, sent with every new page.
        if (event.type === 4) setPage({ width: event.data.width, height: event.data.height });
        current.addEvent({ ...event, timestamp: liveSince - 1 });
        played = true;
      }
      // rrweb only draws the pointer of past events when told to.
      // On every frame: the copy is rebuilt for each new page, later than the events that ask for it.
      if (current) hideLeftovers(current.iframe.contentDocument);
      if (played) (current as unknown as { emitter: { emit: (name: string) => void } }).emitter.emit("flush");
      frame = requestAnimationFrame(play);
    };

    /** Given the customer's reply to the last proposal of a direct line. */
    let accept: ((sdp: string) => void) | undefined;
    let proposal = 0;
    /** When the direct line started to carry the page: anything older from the server is out of date. */
    let directSince = 0;

    const connect = async () => {
      const mine = ++proposal;
      direct.current?.close();
      const offered = await offerDirect<{ events: eventWithTime[] }>({
        onOpen: () => {
          if (mine === proposal) setIsDirect(true);
        },
        onMessage: ({ events }) => {
          if (stopped || mine !== proposal) return;
          directSince ||= events[0]?.timestamp ?? 0;
          receive(events);
        },
        onClose: () => {
          if (mine !== proposal) return;
          directSince = 0;
          setIsDirect(false);
        },
      });
      if (stopped || mine !== proposal) return offered.link.close();
      direct.current = offered.link;
      accept = offered.accept;
      send({ type: "rtc-offer", sdp: offered.sdp });
    };

    const receive = (events: eventWithTime[]) => {
      for (const event of events) {
        // Messages between the two browsers, not part of the page.
        if (event.type === 5) {
          if (event.data.tag === "rtc-ready") void connect().catch(() => {});
          else if (event.data.tag === "rtc-answer") accept?.((event.data.payload as { sdp: string }).sdp);
          continue;
        }
        offset = Math.min(offset, Date.now() - event.timestamp);
        // Pointer positions travel in groups (1: mouse, 6: finger): play each at its own moment.
        if (event.type === 3 && (event.data.source === 1 || event.data.source === 6)) {
          for (const position of event.data.positions) {
            queue.push({
              ...event,
              timestamp: event.timestamp + position.timeOffset,
              data: { ...event.data, positions: [{ ...position, timeOffset: 0 }] },
            });
          }
        } else queue.push(event);
      }
      queue.sort((a, b) => a.timestamp - b.timestamp);
    };

    const start = async () => {
      const [{ Replayer }, request] = await Promise.all([
        import("rrweb"),
        api<{ id: string; status: AssistStatus; online: boolean; clientName: string }>("/requests", { clientId }),
      ]);
      if (stopped) {
        void api(`/${request.id}/end`, {}).catch(() => {});
        return;
      }
      sessionId.current = request.id;
      setClientName(request.clientName);
      document.title = `Assistance : ${request.clientName}`;
      setStatus(request.status);
      setOnline(request.online);
      let known: AssistStatus = request.status;

      const poll = async () => {
        try {
          const answer = await api<{ status: AssistStatus; online: boolean; events: eventWithTime[]; next: number }>(
            `/${request.id}?after=${after}&status=${known}`,
          );
          if (stopped) return;
          after = answer.next;
          known = answer.status;
          setStatus(answer.status);
          setOnline(answer.online);

          if (answer.events.length && !replayer.current && screen.current) {
            replayer.current = new Replayer([], { root: screen.current, liveMode: true, mouseTail: false, showWarning: false });
            replayer.current.on("resize", (size) => setPage(size as { width: number; height: number }));
            liveSince = Date.now();
            replayer.current.startLive(liveSince);
            frame = requestAnimationFrame(play);
          }
          receive(answer.events.filter((event) => event.timestamp >= directSince));
        } catch (pollError) {
          if (stopped) return;
          setError(pollError instanceof Error ? pollError.message : "Connexion perdue.");
          setStatus("error");
          return;
        }
        if (known === "pending" || known === "active") timer = setTimeout(poll, POLL_MS);
      };
      void poll();
    };

    // Deferred: in development React mounts twice, and only one request must be sent.
    timer = setTimeout(() => {
      start().catch((startError) => {
        if (stopped) return;
        setError(startError instanceof Error ? startError.message : "Demande impossible.");
        setStatus("error");
      });
    }, 0);

    const leave = () => {
      if (sessionId.current) void api(`/${sessionId.current}/end`, {}).catch(() => {});
      sessionId.current = null;
    };
    window.addEventListener("pagehide", leave);

    return () => {
      stopped = true;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener("pagehide", leave);
      leave();
      proposal++;
      direct.current?.close();
      direct.current = null;
      replayer.current?.destroy();
      replayer.current = null;
    };
  }, [clientId, send]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setStageSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const pointAt = (event: { clientX: number; clientY: number }) => {
    const box = overlay.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    return { x: Math.round((event.clientX - box.left) / scale), y: Math.round((event.clientY - box.top) / scale) };
  };

  /** The element of the copied page under the pointer, with its number. */
  const nodeAt = (x: number, y: number) => {
    const current = replayer.current;
    let element = current?.iframe.contentDocument?.elementFromPoint(x, y) ?? null;
    while (element?.shadowRoot) {
      const inner = element.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === element) break;
      element = inner;
    }
    while (element && current && current.getMirror().getId(element) < 0) element = element.parentElement;
    return element && current ? { element, id: current.getMirror().getId(element) } : null;
  };

  const handleClick = (event: React.MouseEvent) => {
    const { x, y } = pointAt(event);
    const node = nodeAt(x, y);
    if (!node) return;
    keyboard.current?.focus({ preventScroll: true });
    // A list cannot be opened from a distance: its choices are offered here instead.
    if (node.element.tagName === "SELECT") {
      const select = node.element as HTMLSelectElement;
      setChoice({ id: node.id, value: select.value, options: Array.from(select.options, (o) => ({ label: o.text, value: o.value })) });
      return;
    }
    setChoice(null);
    send({ type: "click", id: node.id, x, y });
  };

  const typed = (element: HTMLTextAreaElement) => {
    if (element.value) send({ type: "text", text: element.value });
    element.value = "";
  };

  const active = status === "active";

  return (
    <div role="dialog" aria-modal="true" aria-label={`Assistance à distance : ${clientName}`}
      style={{ position: "fixed", inset: 0, zIndex: 100000, display: "flex", flexDirection: "column", background: "var(--p-color-bg)" }}>
      <div style={{ padding: "var(--p-space-300)", background: "var(--p-color-bg-surface)", borderBottom: "1px solid var(--p-color-border)" }}>
        <InlineStack align="space-between" blockAlign="center" gap="300">
          <InlineStack gap="300" blockAlign="center">
            <Text as="h2" variant="headingMd">{clientName}</Text>
            <span role="status"><Text as="span" tone="subdued">{MESSAGES[status]}</Text></span>
            {active ? <Text as="span" tone={isDirect ? "success" : "subdued"}>{isDirect ? "Liaison directe" : "Via le serveur"}</Text> : null}
            {active && page.width ? (
              <Text as="span" tone="subdued">{`Fenêtre du client : ${page.width} × ${page.height}`}</Text>
            ) : null}
          </InlineStack>
          {choice && active ? (
            <Select label="Choisir dans la liste" labelInline options={choice.options} value={choice.value}
              onChange={(value) => {
                send({ type: "select", id: choice.id, value });
                setChoice(null);
              }} />
          ) : null}
          <InlineStack gap="200">
            <Button onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>
              Plein écran
            </Button>
            <Button variant="primary" tone={active ? "critical" : undefined} onClick={onClose}>
              {active ? "Mettre fin à la session" : "Fermer"}
            </Button>
          </InlineStack>
        </InlineStack>
      </div>

      {error ? <Banner tone="critical">{error}</Banner> : null}
      {status === "pending" && !online ? (
        <Banner tone="warning">Ce client ne semble pas avoir le site ouvert et connecté à son compte en ce moment.</Banner>
      ) : null}

      <div ref={stage} style={{ flex: 1, minHeight: 0, margin: "var(--p-space-100)", position: "relative", overflow: "hidden", background: active ? "#1f2023" : undefined }}>
        {status === "starting" || status === "pending" ? (
          <InlineStack align="center"><Spinner accessibilityLabel={MESSAGES[status]} /></InlineStack>
        ) : null}

        <div style={{
          position: "absolute",
          // In the middle: the customer's window rarely has the same shape as the admin's.
          left: Math.max(0, (stageSize.width - page.width * scale) / 2), top: Math.max(0, (stageSize.height - page.height * scale) / 2),
          width: page.width * scale, height: page.height * scale, visibility: active && page.width ? "visible" : "hidden",
        }}>
          <div ref={screen} style={{ width: page.width, height: page.height, transform: `scale(${scale})`, transformOrigin: "top left", background: "white" }} />
          <div ref={overlay}
            style={{ position: "absolute", inset: 0, cursor: "default", outline: "1px solid var(--p-color-border)" }}
            onClick={handleClick}
            onPointerMove={(event) => {
              if (Date.now() - lastPointer.current < (isDirect ? 16 : 40)) return;
              lastPointer.current = Date.now();
              send({ type: "pointer", ...pointAt(event) });
            }}
            onWheel={(event) => {
              const { x, y } = pointAt(event);
              const node = nodeAt(x, y);
              if (node) send({ type: "scroll", id: node.id, dx: Math.round(event.deltaX), dy: Math.round(event.deltaY) });
            }}
          />
        </div>

        {/* Receives the keyboard: a real field, so that accents (ê, ç) and pasting work. */}
        <textarea ref={keyboard} aria-label="Saisie envoyée à la page du client"
          style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1, opacity: 0 }}
          onInput={(event) => {
            if (!(event.nativeEvent as InputEvent).isComposing) typed(event.currentTarget);
          }}
          onCompositionEnd={(event) => typed(event.currentTarget)}
          onKeyDown={(event) => {
            if (!KEYS.includes(event.key)) return;
            event.preventDefault();
            send({ type: "key", key: event.key });
          }}
        />
      </div>
    </div>
  );
}
