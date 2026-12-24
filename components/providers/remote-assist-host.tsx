"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { MousePointer2 } from "lucide-react";
import type { eventWithTime } from "@rrweb/types";

import { ApiError, apiRequest } from "@/lib/api/http-client";
import { getClientSession } from "@/lib/client-auth";
import { applyCommand, type AssistCommand, type AssistStatus } from "@/lib/remote-assist";

/** Kept in sessionStorage: it belongs to this tab only, and survives a change of page or a reload. */
const STORAGE_KEY = "fgmc_remote_assist";
const ASK_EVERY_MS = 4000;
const SEND_EVERY_MS = 100;

type Assist = { id: string; adminName: string };

function api<T>(path: string, body?: unknown): Promise<T> {
  const token = getClientSession()?.token;
  if (!token) return Promise.reject(new ApiError("Non connecté.", 401));
  return apiRequest<T>({
    path: `/remote-assist${path}`,
    method: body === undefined ? "GET" : "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { Authorization: `Bearer ${token}` },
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
      else if (token !== refusedToken && document.visibilityState === "visible") {
        try {
          const answer = await api<{ request: Assist | null }>("/pending");
          if (!stopped) setRequest(answer.request);
        } catch (error) {
          // Not a customer's own session (staff, "log in as customer"): no point asking again.
          if (error instanceof ApiError && error.status === 403) refusedToken = token;
        }
      }
      if (!stopped) timer = setTimeout(ask, ASK_EVERY_MS);
    };
    void ask();
    return () => {
      stopped = true;
      clearTimeout(timer);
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
    const queue: eventWithTime[] = [];

    const share = async () => {
      const { record } = await import("rrweb");
      if (stopped) return;
      stopRecording = record({
        emit: (event) => void queue.push(event),
        maskInputOptions: { password: true },
        checkoutEveryNms: 120_000,
        sampling: { mousemove: 40, mousemoveCallback: 100, scroll: 50 },
      });

      const send = async () => {
        if (!getClientSession()?.token) return stop(false);
        const events = queue.splice(0);
        try {
          const answer = await api<{ status: AssistStatus; commands: AssistCommand[] }>(`/${active.id}/events`, { events });
          if (stopped) return;
          if (answer.status !== "active") return stop(false);
          for (const command of answer.commands) {
            if (command.type === "snapshot") record.takeFullSnapshot();
            else if (command.type === "pointer") {
              if (cursor.current) {
                cursor.current.style.transform = `translate(${command.x}px, ${command.y}px)`;
                cursor.current.style.opacity = "1";
              }
            } else {
              try {
                applyCommand(command, (id) => record.mirror.getNode(id));
              } catch {
                // one command that cannot be done must not end the help session
              }
            }
          }
        } catch (error) {
          if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return stop(false);
          // What was not delivered is lost: send a complete picture again.
          if (events.length) record.takeFullSnapshot();
        }
        if (!stopped) timer = setTimeout(send, SEND_EVERY_MS);
      };
      void send();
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
      stopRecording?.();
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
            <div ref={cursor} className="absolute opacity-0 transition-transform duration-150 motion-reduce:transition-none">
              <MousePointer2 className="size-6 fill-red-600 text-white drop-shadow" />
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
