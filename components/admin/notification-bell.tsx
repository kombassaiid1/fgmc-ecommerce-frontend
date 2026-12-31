"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BellRing, CheckCheck, ChevronRight, FileText, Mail, MessageSquare, ShoppingBag, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";

import { pmFonts } from "@/app/admin_ben/(dashboard)/products/fonts";
import { can } from "@/lib/permissions";
import "./notification-bell.css";

type OrderItem = { id: string; total: number; createdAt: string; customerName: string };
type MessageItem = { id: string; name: string; subject: string | null; isQuote: boolean; createdAt: string };
type Summary = { orders: { recent: OrderItem[] } | null; messages: { unread: number; recent: MessageItem[] } | null };

const SUMMARY_EVERY = 30_000;
const MAILBOX_EVERY = 60_000;
const STORE = "admin-notifications";

/** What the person has already seen, kept in this browser. */
type Seen = { ordersAt: string | null; inboxBaseline: number | null; messagesBaseline: number | null; sound: boolean };
const readSeen = (): Seen => {
  try {
    return { ordersAt: null, inboxBaseline: null, messagesBaseline: null, sound: true, ...JSON.parse(localStorage.getItem(STORE) ?? "{}") };
  } catch {
    return { ordersAt: null, inboxBaseline: null, messagesBaseline: null, sound: true };
  }
};
const writeSeen = (seen: Seen) => {
  try {
    localStorage.setItem(STORE, JSON.stringify(seen));
  } catch {
    // Private mode: the bell still works, it just forgets between visits.
  }
};

const euro = (value: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(value);

function ago(value: string): string {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return "À l’instant";
  if (minutes < 60) return `Il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Il y a ${hours} h`;
  return new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

function keyBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

/** "on": this browser receives pushes even with the tab closed. "unavailable": the server has no push keys. */
type Push = "unsupported" | "off" | "on" | "blocked" | "unavailable";

/** Registers the service worker and subscribes this browser (the permission must already be granted). */
async function subscribeBrowser(): Promise<Push> {
  const keyResponse = await fetch("/frontend-api/admin/notifications/push/key", { cache: "no-store" });
  if (!keyResponse.ok) return "unavailable";
  const { key } = (await keyResponse.json()) as { key: string };

  const registration = await navigator.serviceWorker.register("/admin_ben/sw.js", { scope: "/admin_ben/" });
  await navigator.serviceWorker.ready;
  const subscription = (await registration.pushManager.getSubscription()) ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
  const saved = await fetch("/frontend-api/admin/notifications/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
  return saved.ok ? "on" : "off";
}

/** A short two-note chime, made in the browser so there is no sound file to ship. */
function chime() {
  try {
    const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const context = new AudioContextClass();
    [880, 1175].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + index * 0.14;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.3);
    });
    window.setTimeout(() => void context.close(), 800);
  } catch {
    // Browsers keep sound off until the page has been clicked once; that is fine.
  }
}

/** Bell of the back office: new orders, unread contact messages and new e-mails. */
export function NotificationBell({ permissions }: { permissions: string[] }) {
  const pathname = usePathname();
  const canOrders = can(permissions, "orders.view");
  const canMessages = can(permissions, "clients.view");

  const [summary, setSummary] = useState<Summary | null>(null);
  const [inbox, setInbox] = useState<number | null>(null);
  const [seen, setSeen] = useState<Seen>({ ordersAt: null, inboxBaseline: null, messagesBaseline: null, sound: true });
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [push, setPush] = useState<Push>("off");
  const [pushBusy, setPushBusy] = useState(false);
  const pushOn = useRef(false);
  const pollSummary = useRef<() => void>(() => undefined);
  const pollMail = useRef<() => void>(() => undefined);
  const root = useRef<HTMLDivElement>(null);
  // What the last poll already announced, so a toast fires once per arrival.
  const announced = useRef({ orderAt: "", messageIds: new Set<string>(), inbox: -1, firstPoll: true });
  const seenRef = useRef(seen);
  seenRef.current = seen;

  const update = useCallback((next: Partial<Seen>) => {
    setSeen((current) => {
      const merged = { ...current, ...next };
      writeSeen(merged);
      return merged;
    });
  }, []);

  useEffect(() => {
    setSeen(readSeen());
    setReady(true);
    if (typeof Notification === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPush("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setPush("blocked");
      return;
    }
    // Already allowed: subscribe again each visit, which also refreshes what this person may be told about.
    if (Notification.permission === "granted") {
      subscribeBrowser().then((state) => { pushOn.current = state === "on"; setPush(state); }).catch(() => undefined);
    }
    // The service worker nudges the page the moment a push arrives: look at once instead of waiting for the next round.
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type === "push") {
        pollSummary.current();
        pollMail.current();
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  async function enablePush() {
    setPushBusy(true);
    try {
      const answer = await Notification.requestPermission();
      if (answer !== "granted") {
        setPush(answer === "denied" ? "blocked" : "off");
        return;
      }
      const state = await subscribeBrowser();
      pushOn.current = state === "on";
      setPush(state);
      if (state === "on") toast.success("Notifications activées", { description: "Vous les recevrez même quand cet onglet est fermé." });
      else if (state === "unavailable") toast.error("Notifications indisponibles", { description: "Le serveur n’a pas encore ses clés de notification." });
    } catch {
      toast.error("Impossible d’activer les notifications dans ce navigateur.");
    } finally {
      setPushBusy(false);
    }
  }

  async function disablePush() {
    setPushBusy(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/admin_ben/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await fetch("/frontend-api/admin/notifications/push/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
        await subscription.unsubscribe();
      }
      pushOn.current = false;
      setPush("off");
    } finally {
      setPushBusy(false);
    }
  }

  const tell = useCallback((title: string, description: string, href: string) => {
    toast(title, { description, action: { label: "Ouvrir", onClick: () => window.location.assign(href) } });
    if (seenRef.current.sound) chime();
    if (!pushOn.current && typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
      const system = new Notification(title, { body: description, tag: href });
      system.onclick = () => {
        window.focus();
        window.location.assign(href);
      };
    }
  }, []);

  // Orders and contact messages.
  useEffect(() => {
    if (!ready || (!canOrders && !canMessages)) return;
    let stopped = false;

    async function poll() {
      try {
        const response = await fetch("/frontend-api/admin/notifications/summary", { cache: "no-store" });
        if (!response.ok || stopped) return;
        const next = (await response.json()) as Summary;
        setSummary(next);
        if (next.messages) {
          const unread = next.messages.unread;
          const baseline = seenRef.current.messagesBaseline;
          if (baseline != null && unread < baseline) update({ messagesBaseline: unread });
        }

        const state = announced.current;
        const newest = next.orders?.recent[0];
        // First visit: what is already there is not news.
        if (newest && seenRef.current.ordersAt == null) update({ ordersAt: newest.createdAt });

        if (!state.firstPoll) {
          const arrived = (next.orders?.recent ?? []).filter((order) => order.createdAt > state.orderAt && order.createdAt > (seenRef.current.ordersAt ?? ""));
          if (arrived.length === 1) tell("Nouvelle commande", `${arrived[0].customerName} · ${euro(arrived[0].total)}`, `/admin_ben/orders/${arrived[0].id}`);
          else if (arrived.length > 1) tell(`${arrived.length} nouvelles commandes`, "Ouvrir la liste des commandes", "/admin_ben/orders");

          const freshMessages = (next.messages?.recent ?? []).filter((message) => !state.messageIds.has(message.id));
          if (freshMessages.length === 1) {
            const message = freshMessages[0];
            tell(message.isQuote ? "Nouvelle demande de devis" : "Nouveau message", `${message.name}${message.subject ? ` · ${message.subject}` : ""}`, "/admin_ben/messages");
          } else if (freshMessages.length > 1) tell(`${freshMessages.length} nouveaux messages`, "Ouvrir les messages", "/admin_ben/messages");
        }
        if (newest) state.orderAt = newest.createdAt;
        state.messageIds = new Set((next.messages?.recent ?? []).map((message) => message.id));
        state.firstPoll = false;
      } catch {
        // Offline for a moment: the next poll tries again.
      }
    }

    pollSummary.current = () => void poll();
    void poll();
    const id = window.setInterval(() => void poll(), SUMMARY_EVERY);
    const onVisible = () => { if (!document.hidden) void poll(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ready, canOrders, canMessages, tell, update]);

  // E-mails: the inbox holds hundreds of old unread mails, so only the increase counts.
  useEffect(() => {
    if (!ready || !canMessages) return;
    let stopped = false;

    async function poll() {
      try {
        const response = await fetch("/frontend-api/admin/mailbox/folders", { cache: "no-store" });
        if (!response.ok || stopped) return;
        const data = (await response.json()) as { folders?: Array<{ kind: string; unread: number }> };
        const unread = data.folders?.find((folder) => folder.kind === "inbox")?.unread;
        if (typeof unread !== "number") return;
        setInbox(unread);

        const baseline = seenRef.current.inboxBaseline;
        if (baseline == null || unread < baseline) update({ inboxBaseline: unread });
        const state = announced.current;
        if (state.inbox >= 0 && unread > state.inbox) {
          const count = unread - state.inbox;
          tell(count === 1 ? "Nouvel e-mail" : `${count} nouveaux e-mails`, "Boîte de réception", "/admin_ben/email");
        }
        state.inbox = unread;
      } catch {
        // The mailbox may not be set up; the bell simply has no e-mail line.
      }
    }

    pollMail.current = () => void poll();
    void poll();
    const id = window.setInterval(() => void poll(), MAILBOX_EVERY);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [ready, canMessages, tell, update]);

  const newestOrderAt = summary?.orders?.recent[0]?.createdAt ?? null;
  const newOrders = (summary?.orders?.recent ?? []).filter((order) => order.createdAt > (seen.ordersAt ?? "9999"));
  const unreadTotal = summary?.messages?.unread ?? 0;
  // « Marquer comme vu » keeps the messages unread; the bell only counts those that arrived after it.
  const unreadMessages = Math.max(0, unreadTotal - Math.min(seen.messagesBaseline ?? 0, unreadTotal));
  const newMails = inbox != null && seen.inboxBaseline != null ? Math.max(0, inbox - seen.inboxBaseline) : 0;
  const total = newOrders.length + unreadMessages + newMails;

  const markOrdersSeen = useCallback(() => { if (newestOrderAt) update({ ordersAt: newestOrderAt }); }, [newestOrderAt, update]);
  const markMessagesSeen = useCallback(() => { if (summary?.messages) update({ messagesBaseline: summary.messages.unread }); }, [summary, update]);
  const markMailSeen = useCallback(() => { if (inbox != null) update({ inboxBaseline: inbox }); }, [inbox, update]);

  // Being on the page is seeing it.
  useEffect(() => {
    if (pathname.startsWith("/admin_ben/orders")) markOrdersSeen();
    if (pathname.startsWith("/admin_ben/email")) markMailSeen();
    if (pathname.startsWith("/admin_ben/messages")) markMessagesSeen();
  }, [pathname, markOrdersSeen, markMailSeen, markMessagesSeen, summary, inbox]);

  // The tab title tells you from another tab.
  useEffect(() => {
    const clean = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = total > 0 ? `(${total}) ${clean}` : clean;
    return () => { document.title = document.title.replace(/^\(\d+\)\s*/, ""); };
  }, [total, pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!canOrders && !canMessages) return null;

  const markAllSeen = () => { markOrdersSeen(); markMessagesSeen(); markMailSeen(); };
  const Icon = total > 0 ? BellRing : Bell;
  const messageItems = (summary?.messages?.recent ?? []).slice(0, unreadMessages);
  const empty = newOrders.length === 0 && unreadMessages === 0 && newMails === 0;

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={total > 0 ? `Notifications : ${total} à voir` : "Notifications"}
        className="relative grid size-10 cursor-pointer place-items-center rounded-lg border border-white/30 text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
        <Icon className="size-5" aria-hidden="true" />
        {total > 0 ? (
          <span className="absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-[#c8102e] px-1 text-[11px] font-bold leading-5 text-white tabular-nums ring-2 ring-[#1a1a1a]">{total > 99 ? "99+" : total}</span>
        ) : null}
      </button>

      {open ? (
        <div role="dialog" aria-label="Notifications" className={`nb-panel ${pmFonts}`}>
          <header className="nb-head">
            <h2>
              Notifications
              {total > 0 ? <span>{total > 99 ? "99+" : total}</span> : null}
            </h2>
            <button type="button" className="nb-sound" onClick={() => update({ sound: !seen.sound })} aria-pressed={seen.sound} aria-label={seen.sound ? "Couper le son" : "Activer le son"} title={seen.sound ? "Couper le son" : "Activer le son"}>
              {seen.sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
            </button>
            {!empty ? (
              <button type="button" className="nb-all" onClick={markAllSeen}>
                <CheckCheck aria-hidden="true" />
                Tout marquer comme vu
              </button>
            ) : null}
          </header>

          <div className="nb-body">
            {empty ? (
              <div className="nb-empty">
                <span aria-hidden="true"><Bell /></span>
                <strong>Rien de nouveau</strong>
                <p>Les commandes, messages et e-mails arriveront ici.</p>
              </div>
            ) : (
              <>
                {newOrders.length > 0 ? (
                  <section aria-label="Commandes">
                    <h3>Commandes · {newOrders.length}</h3>
                    <ul>
                      {newOrders.map((order) => (
                        <li key={order.id}>
                          <Link href={`/admin_ben/orders/${order.id}`} onClick={() => { setOpen(false); update({ ordersAt: order.createdAt > (seen.ordersAt ?? "") ? order.createdAt : seen.ordersAt }); }} className="nb-row">
                            <span className="nb-icon is-order"><ShoppingBag aria-hidden="true" /></span>
                            <span className="nb-text">
                              <strong>{order.customerName}</strong>
                              <span>Nouvelle commande · <b>{euro(order.total)}</b></span>
                              <small>{ago(order.createdAt)}</small>
                            </span>
                            <ChevronRight className="nb-go" aria-hidden="true" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {unreadMessages > 0 ? (
                  <section aria-label="Messages">
                    <h3>Messages non lus · {unreadMessages}</h3>
                    <ul>
                      {messageItems.map((message) => (
                        <li key={message.id}>
                          <Link href="/admin_ben/messages" onClick={() => setOpen(false)} className="nb-row">
                            <span className={message.isQuote ? "nb-icon is-quote" : "nb-icon is-message"}>
                              {message.isQuote ? <FileText aria-hidden="true" /> : <MessageSquare aria-hidden="true" />}
                            </span>
                            <span className="nb-text">
                              <strong>{message.name}</strong>
                              <span className="nb-clip">{message.isQuote ? "Demande de devis" : message.subject || "Message du formulaire de contact"}</span>
                              <small>{ago(message.createdAt)}</small>
                            </span>
                            <ChevronRight className="nb-go" aria-hidden="true" />
                          </Link>
                        </li>
                      ))}
                      {unreadMessages > messageItems.length ? <li className="nb-more">et {unreadMessages - messageItems.length} autres non lus</li> : null}
                    </ul>
                  </section>
                ) : null}

                {newMails > 0 ? (
                  <section aria-label="E-mails">
                    <h3>E-mails</h3>
                    <Link href="/admin_ben/email" onClick={() => { setOpen(false); markMailSeen(); }} className="nb-row">
                      <span className="nb-icon is-mail"><Mail aria-hidden="true" /></span>
                      <span className="nb-text">
                        <strong>{newMails === 1 ? "1 nouvel e-mail" : `${newMails} nouveaux e-mails`}</strong>
                        <span>dans la boîte de réception</span>
                      </span>
                      <ChevronRight className="nb-go" aria-hidden="true" />
                    </Link>
                  </section>
                ) : null}
              </>
            )}
          </div>

          {push !== "unsupported" ? (
            <footer className="nb-foot">
              {push === "on" ? (
                <>
                  <p className="nb-live">Notifications actives, même onglet fermé.</p>
                  <button type="button" className="nb-off" onClick={() => void disablePush()} disabled={pushBusy}>Désactiver</button>
                </>
              ) : push === "blocked" ? (
                <p>Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages du navigateur (cadenas à côté de l’adresse).</p>
              ) : push === "unavailable" ? (
                <p>Les notifications ne sont pas encore configurées sur le serveur.</p>
              ) : (
                <button type="button" className="nb-on" onClick={() => void enablePush()} disabled={pushBusy}>
                  <BellRing aria-hidden="true" />
                  {pushBusy ? "Activation…" : "Activer les notifications, même onglet fermé"}
                </button>
              )}
            </footer>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
