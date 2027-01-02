/**
 * Tells the shop who is on it (for the live view), where they click and how far they scroll (for the heat maps),
 * and records the screen (for the replays). Everything typed is masked, account pages are not recorded,
 * and nothing is sent by a browser that asks not to be tracked. Best effort: it never disturbs shopping.
 */
import type { eventWithTime } from "@rrweb/types";

import { watchRemoteSharing } from "@/lib/analytics/recording-lock";
import { getBackendBaseUrl } from "@/lib/backend-url";

const VISITOR_KEY = "fgmc-visitor";
const SESSION_KEY = "fgmc-visit";
const TAB_KEY = "fgmc-visit-tab";
const IDLE_MS = 30 * 60_000;
const BEAT_MS = 10_000;
const FLUSH_MS = 3_000;
const MAX_UPLOAD = 4_500_000;
const REPLAY_ENABLED = process.env.NEXT_PUBLIC_SESSION_REPLAY !== "0";

/** Never recorded. */
const UNRECORDED = /^\/(?:fr\/)?(?:login|signup|forgot-password|mon-compte|impersonate)(?:\/|$)/;
/** Recorded with every text hidden: the page shows an address and a phone number. */
const MASKED = /^\/(?:fr\/)?checkout(?:\/|$)/;

type Click = { selector: string; rx: number; ry: number; x: number; y: number; label?: string; rage?: boolean; dead?: boolean };

const clamp = (value: number) => Math.min(1, Math.max(0, value || 0));
const uuid = () => window.crypto.randomUUID();

function stored(storage: Storage, key: string) {
  let value = storage.getItem(key);
  if (!value) {
    value = uuid();
    storage.setItem(key, value);
  }
  return value;
}

/** The current visit; a new one after half an hour away. */
function currentSession() {
  const now = Date.now();
  let session: { id: string; at: number } | null = null;
  try {
    session = JSON.parse(window.localStorage.getItem(SESSION_KEY) ?? "null");
  } catch {
    // A damaged value starts a new visit.
  }
  const id = session && now - session.at < IDLE_MS ? session.id : uuid();
  window.localStorage.setItem(SESSION_KEY, JSON.stringify({ id, at: now }));
  return id;
}

const device = () => (window.innerWidth < 768 ? "mobile" : window.innerWidth < 1100 ? "tablet" : "desktop");

/** The way to an element from the page's body, or from the nearest element with a stable id. */
function cssPath(element: Element) {
  const parts: string[] = [];
  for (let node: Element | null = element; node && node !== document.body; node = node.parentElement) {
    // Ids made up by React or Radix change at every load.
    if (node.id && /^[A-Za-z][\w-]*$/.test(node.id) && !node.id.startsWith("radix")) {
      parts.unshift(`#${node.id}`);
      return parts.join(">");
    }
    const tag = node.tagName.toLowerCase();
    let index = 1;
    for (let previous = node.previousElementSibling; previous; previous = previous.previousElementSibling) {
      if (previous.tagName === node.tagName) index += 1;
    }
    parts.unshift(`${tag}:nth-of-type(${index})`);
  }
  return ["body", ...parts].join(">");
}

const INTERACTIVE = "a[href], button, input, select, textarea, label, summary, video, [role=button], [role=tab], [role=menuitem], [role=option], [role=checkbox], [role=switch], [tabindex]";

function labelOf(element: Element) {
  // Only what is written on a control: never what a customer typed or what an account page shows.
  if (UNRECORDED.test(location.pathname) || MASKED.test(location.pathname)) return undefined;
  const control = element.closest("a, button, summary, [role=button]") ?? element;
  const text =
    control.getAttribute("aria-label") ??
    (control instanceof HTMLImageElement ? control.alt : control.matches("a, button, summary, [role=button], h1, h2, h3") ? control.textContent : "");
  return text?.replace(/\s+/g, " ").trim().slice(0, 80) || undefined;
}

export function startAnalytics(): () => void {
  const navigatorPrivacy = navigator as Navigator & { globalPrivacyControl?: boolean };
  // Inside a frame is the back office's own heat map, which must not count as a visit.
  if (window.self !== window.top || !window.crypto?.randomUUID) return () => {};
  if (navigatorPrivacy.globalPrivacyControl || navigator.doNotTrack === "1") return () => {};

  let visitorId: string;
  let tabId: string;
  let sessionId: string;
  try {
    visitorId = stored(window.localStorage, VISITOR_KEY);
    tabId = stored(window.sessionStorage, TAB_KEY);
    sessionId = currentSession();
  } catch {
    return () => {};
  }

  const base = `${getBackendBaseUrl()}/track`;
  const post = (path: string, body: unknown, keepalive = false) =>
    fetch(`${base}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive })
      .then((response) => response.ok)
      .catch(() => false);

  let stopped = false;
  let path = location.pathname;
  let pageId = uuid();
  let scroll = 0;
  const clicks: Click[] = [];
  let recent: { x: number; y: number; at: number }[] = [];
  let announced = false;
  let ordered = false;

  // ---- screen recording
  let events: eventWithTime[] = [];
  let stopRecording: (() => void) | undefined;
  let snapshot: (() => void) | undefined;
  let starting = false;
  let remoteSharing = false;

  const mayRecord = () => REPLAY_ENABLED && !stopped && !remoteSharing && announced && !UNRECORDED.test(location.pathname);

  const stopRecorder = () => {
    stopRecording?.();
    stopRecording = snapshot = undefined;
  };

  const startRecorder = async () => {
    if (stopRecording || starting || !mayRecord()) return;
    starting = true;
    try {
      const { record } = await import("rrweb");
      if (!mayRecord()) return;
      stopRecording = record({
        emit: (event) => {
          if (!UNRECORDED.test(location.pathname)) events.push(event);
        },
        maskAllInputs: true,
        maskTextSelector: "*",
        maskTextFn: (text) => (MASKED.test(location.pathname) || UNRECORDED.test(location.pathname) ? text.replace(/\S/g, "•") : text),
        blockSelector: "[data-remote-block]",
        inlineStylesheet: false,
        slimDOMOptions: "all",
        recordAfter: "DOMContentLoaded",
        sampling: { mousemove: 50, scroll: 100, input: "last" },
      });
      snapshot = () => record.takeFullSnapshot();
    } finally {
      starting = false;
    }
  };

  const flushReplay = async () => {
    if (!events.length) return;
    const batch = events.splice(0);
    const json = JSON.stringify(batch);
    const sent = json.length <= MAX_UPLOAD && (await post("replay", { sessionId, tabId, events: json }));
    // What was lost would leave the replay broken: start again from a complete picture.
    if (!sent && json.length <= MAX_UPLOAD) snapshot?.();
  };

  // ---- presence, clicks and scroll
  const measureScroll = () => {
    const height = document.documentElement.scrollHeight;
    if (height) scroll = Math.max(scroll, Math.round(clamp((window.scrollY + window.innerHeight) / height) * 100));
  };

  const beat = async (keepalive = false) => {
    const next = currentSession();
    if (next !== sessionId) {
      sessionId = next;
      pageId = uuid();
      events = [];
      snapshot?.();
    }
    const params = new URLSearchParams(location.search);
    const batch = clicks.splice(0, 50);
    const ok = await post(
      "beat",
      {
        sessionId,
        visitorId,
        pageId,
        path: path.slice(0, 300),
        device: device(),
        scroll,
        ordered: ordered || undefined,
        referrer: document.referrer.slice(0, 500) || undefined,
        utmSource: (params.get("utm_source") ?? (params.has("gclid") ? "google" : params.has("fbclid") ? "facebook" : null))?.slice(0, 80),
        campaign: params.get("utm_campaign")?.slice(0, 120) ?? undefined,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone?.slice(0, 60),
        clicks: batch.length ? batch : undefined,
      },
      keepalive,
    );
    if (ok && !announced) {
      announced = true;
      void startRecorder();
    }
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target;
    // A click made by a script (keyboard activation, remote help) has no place on the page.
    if (!(target instanceof Element) || !event.isTrusted || (!event.clientX && !event.clientY)) return;
    const rect = target.getBoundingClientRect();
    const now = Date.now();
    recent = recent.filter((click) => now - click.at < 800 && Math.hypot(click.x - event.pageX, click.y - event.pageY) < 30);
    recent.push({ x: event.pageX, y: event.pageY, at: now });
    const selector = cssPath(target);
    clicks.push({
      selector: selector.length <= 400 ? selector : "",
      rx: clamp((event.clientX - rect.left) / rect.width),
      ry: clamp((event.clientY - rect.top) / rect.height),
      x: clamp(event.pageX / document.documentElement.scrollWidth),
      y: Math.min(200_000, Math.max(0, Math.round(event.pageY))),
      label: labelOf(target),
      // Three clicks at the same place in under a second: something does not answer.
      rage: recent.length === 3,
      dead: !target.closest(INTERACTIVE) && getComputedStyle(target).cursor !== "pointer",
    });
  };

  const onPage = () => {
    if (location.pathname === path) return;
    // The clicks and the scroll still waiting belong to the page being left.
    void beat();
    path = location.pathname;
    pageId = uuid();
    scroll = 0;
    if (UNRECORDED.test(path)) stopRecorder();
    // After the new page has drawn itself.
    window.setTimeout(() => {
      measureScroll();
      void beat();
      void startRecorder();
    }, 800);
  };

  const onOrdered = () => {
    ordered = true;
    void beat(true);
  };

  const onHide = () => {
    measureScroll();
    void beat(true);
    void flushReplay();
  };

  const unwatch = watchRemoteSharing((sharing) => {
    remoteSharing = sharing;
    if (sharing) stopRecorder();
    else void startRecorder();
  });

  document.addEventListener("click", onClick, { capture: true, passive: true });
  window.addEventListener("scroll", measureScroll, { passive: true });
  window.addEventListener("pagehide", onHide);
  window.addEventListener("fgmc:ordered", onOrdered);
  const pageTimer = window.setInterval(onPage, 500);
  const beatTimer = window.setInterval(() => {
    if (document.visibilityState === "visible") void beat();
  }, BEAT_MS);
  const flushTimer = window.setInterval(() => void flushReplay(), FLUSH_MS);
  // Once the page has settled: the first screen counts as seen.
  const first = window.setTimeout(() => {
    measureScroll();
    void beat();
  }, 600);

  return () => {
    stopped = true;
    stopRecorder();
    unwatch();
    document.removeEventListener("click", onClick, { capture: true });
    window.removeEventListener("scroll", measureScroll);
    window.removeEventListener("pagehide", onHide);
    window.removeEventListener("fgmc:ordered", onOrdered);
    window.clearInterval(pageTimer);
    window.clearInterval(beatTimer);
    window.clearInterval(flushTimer);
    window.clearTimeout(first);
  };
}
