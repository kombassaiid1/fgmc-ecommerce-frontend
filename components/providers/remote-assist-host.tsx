"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { MousePointer2 } from "lucide-react";
import type { eventWithTime } from "@rrweb/types";
import { setRemoteSharing } from "@/lib/analytics/recording-lock";

import { ApiError, apiRequest } from "@/lib/api/http-client";
import { getClientSession } from "@/lib/client-auth";
import { applyCommand, createRemoteHover, type AssistCommand, type AssistStatus } from "@/lib/remote-assist";
import { answerDirect, type DirectLink } from "@/lib/remote-assist-direct";

/** Kept in sessionStorage: it belongs to this tab only, and survives a change of page or a reload. */
const STORAGE_KEY = "fgmc_remote_assist";
const ASK_EVERY_MS = 4000;
/** A tab in the background still says it is there (the admin's "En ligne"), only less often. */
const ASK_HIDDEN_EVERY_MS = 30_000;
const SEND_EVERY_MS = 40;
/** On the direct line there is no request to wait for: about once per picture of the screen. */
const SEND_DIRECT_EVERY_MS = 16;
/** With nothing to send, the tab still says it is there. */
const HEARTBEAT_MS = 3000;
/** Bodies bigger than this are compressed: a whole page is a couple of megabytes. */
const COMPRESS_OVER = 8000;

type Assist = { id: string; adminName: string };

async function api<T>(path: string, body?: unknown): Promise<T> {
  const token = getClientSession()?.token;
  if (!token) throw new ApiError("Non connecté.", 401);
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  let payload: BodyInit | undefined = body === undefined ? undefined : JSON.stringify(body);
  if (typeof payload === "string" && payload.length > COMPRESS_OVER && typeof CompressionStream !== "undefined") {
    payload = await new Response(new Blob([payload]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
    headers["Content-Encoding"] = "gzip";
  }
  return apiRequest<T>({
    path: `/remote-assist${path}`,
    method: body === undefined ? "GET" : "POST",
    body: payload,
    headers,
    timeoutMs: 30_000,
  });
}

/**
 * The customer's side of remote help: asks for consent, then shows the admin this tab's page (never the screen
 * or another tab) and carries out their clicks and typing, until either side stops.
 */
export function RemoteAssistHost() {
  const pathname = usePathname();
  const inShop = !pathname.startsWith("/admin_ben") && !pathname.startsWith("/impersonate");
  const [request, setRequest] = useState<Assist | null>(null);
  const [active, setActive] = useState<Assist | null>(null);
  const [answering, setAnswering] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const cursor = useRef<HTMLDivElement>(null);

  const stop = useCallback((tellServer: boolean) => {
    setActive((current) => {
      if (current && tellServer) void api(`/${current.id}/end`, {}).catch(() => {});
      return null;
    });
    window.sessionStorage.removeItem(STORAGE_KEY);
  }, []);

  // Read after the first render (the server has no sessionStorage).
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = window.sessionStorage.getItem(STORAGE_KEY);
        if (saved) setActive(JSON.parse(saved) as Assist);
      } catch {
        window.sessionStorage.removeItem(STORAGE_KEY);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Waiting for a request.
  useEffect(() => {
    if (!inShop || active) return;
    let stopped = false;
    let refusedToken: string | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      const token = getClientSession()?.token;
      if (!token) setRequest(null);
      else if (token !== refusedToken) {
        try {
          const answer = await api<{ request: Assist | null }>("/pending");
          if (!stopped) setRequest(answer.request);
        } catch (error) {
          // Not a customer's own session (staff, "log in as customer"): no point asking again.
          if (error instanceof ApiError && error.status === 403) refusedToken = token;
        }
      }
      if (!stopped) timer = setTimeout(ask, document.visibilityState === "visible" ? ASK_EVERY_MS : ASK_HIDDEN_EVERY_MS);
    };
    void ask();
    // Coming back to the tab: do not wait for the slow timer to show a request.
    const comeBack = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      void ask();
    };
    document.addEventListener("visibilitychange", comeBack);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", comeBack);
    };
  }, [inShop, active]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (request && !active && !element.open) element.showModal();
    else if ((!request || active) && element.open) element.close();
  }, [request, active]);

  // Sharing.
  useEffect(() => {
    if (!active) return;
    if (!inShop) {
      // Leaving the shop for the back office ends the sharing.
      queueMicrotask(() => stop(true));
      return;
    }
    let stopped = false;
    let stopRecording: (() => void) | undefined;
    let releaseLock: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let inboxTimer: ReturnType<typeof setTimeout>;
    let lastSent = 0;
    let hover: ReturnType<typeof createRemoteHover> | undefined;
    const queue: eventWithTime[] = [];
    /** The direct line to the admin's browser, once there is one. Without it everything goes through the server. */
    let direct: DirectLink | undefined;
    let announced = false;
    /** Messages to the admin's browser itself, carried along with the page's events. */
    const tell = (tag: string, payload: unknown) =>
      void queue.push({ type: 5, timestamp: Date.now(), data: { tag, payload } } as eventWithTime);

    /** The session is over, or this is no longer the customer: stop. */
    const over = (error: unknown) => {
      if (!(error instanceof ApiError) || ![401, 403, 404].includes(error.status)) return false;
      stop(false);
      return true;
    };

    // The customer's own pointer is marked too, so that the admin sees the menus it opens.
    const ownPointer = (event: PointerEvent) => {
      if (event.isTrusted && event.target instanceof Element) hover?.follow(event.target);
    };
    document.addEventListener("pointerover", ownPointer, { passive: true });

    const share = async () => {
      const { record } = await import("rrweb");
      if (stopped) return;
      hover = createRemoteHover();
      setRemoteSharing(true);
      const connect = async (offer: string) => {
        direct?.close();
        const answered = await answerDirect<{ commands: AssistCommand[] }>(offer, {
          // A complete picture first: what was still on its way through the server no longer matters.
          onOpen: () => record.takeFullSnapshot(),
          onMessage: ({ commands }) => {
            if (!stopped) commands.forEach((command) => perform(command));
          },
          // Back through the server, from a complete picture again.
          onClose: () => {
            if (!stopped) record.takeFullSnapshot();
          },
        });
        if (stopped) return answered.link.close();
        direct = answered.link;
        tell("rtc-answer", { sdp: answered.sdp });
      };

      const perform = (command: AssistCommand) => {
        if (command.type === "rtc-offer") {
          // No direct line on this network or browser: the server keeps carrying the session.
          void connect(command.sdp).catch(() => {});
        } else if (command.type === "pointer") {
          hover?.move(command.x, command.y);
          if (cursor.current) {
            cursor.current.style.transform = `translate(${command.x}px, ${command.y}px)`;
            cursor.current.style.opacity = "1";
          }
        } else {
          try {
            if (command.type === "click") hover?.move(command.x, command.y);
            applyCommand(command, (id) => record.mirror.getNode(id));
          } catch {
            // one command that cannot be done must not end the help session
          }
        }
      };

      stopRecording = record({
        emit: (event) => {
          queue.push(event);
          // Once the first picture is taken: this tab can be offered a direct line (again after a reload).
          if (event.type === 2 && !announced) {
            announced = true;
            tell("rtc-ready", null);
          }
        },
        maskInputOptions: { password: true },
        // The admin's browser loads the shop's stylesheets itself (same site): a page is many times lighter to send.
        inlineStylesheet: false,
        slimDOMOptions: "all",
        // Do not wait for every picture of a new page before showing it.
        recordAfter: "DOMContentLoaded",
        sampling: { mousemove: 30, mousemoveCallback: 40, scroll: 30 },
      });

      const send = async () => {
        if (!getClientSession()?.token) return stop(false);
        if (direct?.isOpen() && queue.length) direct.send({ events: queue.splice(0) });
        // The server is still told that this tab is there, and takes the events when there is no direct line.
        if ((!direct?.isOpen() && queue.length) || Date.now() - lastSent >= HEARTBEAT_MS) {
          const events = direct?.isOpen() ? [] : queue.splice(0);
          lastSent = Date.now();
          try {
            const answer = await api<{ status: AssistStatus; commands: AssistCommand[] }>(`/${active.id}/events`, { events });
            if (stopped) return;
            if (answer.status !== "active") return stop(false);
            if (answer.commands.some((command) => command.type === "snapshot")) record.takeFullSnapshot();
          } catch (error) {
            if (over(error)) return;
            // What was not delivered is lost: send a complete picture again.
            if (events.length) record.takeFullSnapshot();
          }
        }
        if (!stopped) timer = setTimeout(send, direct?.isOpen() ? SEND_DIRECT_EVERY_MS : SEND_EVERY_MS);
      };

      // The admin's actions arrive on their own line, the moment they are made.
      const receive = async () => {
        let wait = 0;
        try {
          const answer = await api<{ status: AssistStatus; commands: AssistCommand[] }>(`/${active.id}/inbox`, {});
          if (stopped) return;
          if (answer.status !== "active") return stop(false);
          answer.commands.forEach(perform);
        } catch (error) {
          if (over(error)) return;
          wait = 1000;
        }
        if (!stopped) inboxTimer = setTimeout(receive, wait);
      };

      void send();
      void receive();
    };

    // A duplicated tab copies sessionStorage: only one tab at a time may be the shared one.
    if (navigator.locks) {
      void navigator.locks.request(`remote-assist-${active.id}`, { ifAvailable: true }, (lock) => {
        if (!lock || stopped) return;
        return new Promise<void>((resolve) => {
          releaseLock = resolve;
          void share();
        });
      });
    } else void share();

    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(inboxTimer);
      document.removeEventListener("pointerover", ownPointer);
      direct?.close();
      stopRecording?.();
      setRemoteSharing(false);
      hover?.dispose();
      releaseLock?.();
    };
  }, [active, inShop, stop]);

  const answer = async (accept: boolean) => {
    if (!request) return;
    setAnswering(true);
    try {
      const { status } = await api<{ status: AssistStatus }>(`/${request.id}/respond`, { accept });
      if (status === "active") {
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(request));
        setActive(request);
      }
    } catch {
      // expired meanwhile: the window simply closes
    } finally {
      setAnswering(false);
      setRequest(null);
    }
  };

  return (
    <>
      <dialog
        ref={dialog}
        aria-labelledby="remote-assist-title"
        // Escape counts as a refusal.
        onCancel={(event) => {
          event.preventDefault();
          void answer(false);
        }}
        className="rr-block m-auto w-[min(92vw,28rem)] rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl backdrop:bg-slate-900/60">
        <h2 id="remote-assist-title" className="text-lg font-semibold">Demande d&apos;assistance à distance</h2>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          <strong>{request?.adminName}</strong> (notre équipe) souhaite voir cet onglet et le contrôler pour vous aider.
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-700">
          <li>Seul cet onglet de notre site est partagé, y compris les informations de votre compte affichées.</li>
          <li>Vos autres onglets, votre écran et vos fichiers restent inaccessibles.</li>
          <li>Vous pouvez arrêter à tout moment.</li>
        </ul>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" autoFocus disabled={answering} onClick={() => void answer(false)}
            className="min-h-11 cursor-pointer rounded-lg border border-slate-300 px-5 text-sm font-medium hover:bg-slate-100 disabled:opacity-50">
            Refuser
          </button>
          <button type="button" disabled={answering} onClick={() => void answer(true)}
            className="min-h-11 cursor-pointer rounded-lg bg-slate-900 px-5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50">
            Accepter
          </button>
        </div>
      </dialog>

      {active ? (
        <>
          <div role="status" data-remote-block
            className="rr-block fixed bottom-4 left-1/2 z-[2147483000] flex w-max max-w-[92vw] -translate-x-1/2 items-center gap-4 rounded-full bg-slate-900 py-2 pl-5 pr-2 text-sm text-white shadow-xl">
            <span>{active.adminName} voit et contrôle cet onglet</span>
            <button type="button" onClick={() => stop(true)}
              className="min-h-11 cursor-pointer rounded-full bg-red-600 px-4 font-semibold hover:bg-red-700">
              Arrêter
            </button>
          </div>
          {/* Zero size, so that the admin's copy of the page shows nothing here. */}
          <div aria-hidden className="rr-block pointer-events-none fixed left-0 top-0 z-[2147483001] size-0">
            <div ref={cursor} className="absolute opacity-0 transition-transform duration-75 motion-reduce:transition-none">
              <MousePointer2 className="size-6 fill-red-600 text-white drop-shadow" />
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
