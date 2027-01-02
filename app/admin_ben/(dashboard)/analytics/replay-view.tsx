"use client";

/**
 * What a visitor saw: their screen rebuilt from the recording, played like a video, or followed as it happens.
 * The replayer rebuilds the page in a sandboxed frame where no script runs.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Gauge, Pause, Play, Radio, RotateCcw } from "lucide-react";
import type { eventWithTime } from "@rrweb/types";
import type { Replayer } from "rrweb";
import "rrweb/dist/style.css";

import { analyticsApi } from "@/lib/api/analytics";
import { DEVICE_LABELS, duration, pathLabel, place } from "./format";
import styles from "./analytics.module.css";
import { Select } from "./controls";

const SPEEDS = [1, 2, 4, 8];
/** Behind the visitor, so that the next slice is there when it is needed. */
const LIVE_DELAY_MS = 7000;

type Mark = { at: number; kind: "click" | "page"; label: string };

function marksOf(events: eventWithTime[]) {
  const start = events[0]?.timestamp ?? 0;
  const marks: Mark[] = [];
  for (const event of events) {
    const data = event.data as { source?: number; type?: number; href?: string };
    if (event.type === 4 && data.href) marks.push({ at: event.timestamp - start, kind: "page", label: data.href });
    // A mouse click: incremental snapshot, mouse interaction, click.
    else if (event.type === 3 && data.source === 2 && data.type === 2) marks.push({ at: event.timestamp - start, kind: "click", label: "Clic" });
  }
  return marks;
}

function Player({ id, online }: { id: string; online: boolean }) {
  const screen = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const player = useRef<Replayer | null>(null);
  const [size, setSize] = useState({ width: 1280, height: 720 });
  const [available, setAvailable] = useState({ width: 0, height: 0 });
  const [status, setStatus] = useState("Chargement de l’enregistrement…");
  const [live, setLive] = useState(online);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [time, setTime] = useState(0);
  const [total, setTotal] = useState(0);
  const [marks, setMarks] = useState<Mark[]>([]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setAvailable({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;

    const load = async () => {
      const { Replayer } = await import("rrweb");
      const events: eventWithTime[] = [];
      let cursor = 0;
      let tabId: string | undefined;
      let more = true;
      // The whole recording first.
      while (more && !stopped) {
        const slice = await analyticsApi.replay(id, cursor, tabId);
        tabId = slice.tabId;
        more = slice.more && slice.cursor > cursor;
        cursor = slice.cursor;
        for (const event of slice.events) events.push(event);
      }
      if (stopped || !screen.current) return;
      // A recording starts with a complete picture of the page.
      if (events.length < 2 || !events.some((event) => event.type === 2)) {
        setStatus("L’enregistrement commence à peine. Réessayez dans quelques secondes.");
        return;
      }
      // A live replayer only draws what is handed to it once it runs, so it starts empty.
      const replayer = new Replayer(live ? [] : events, {
        root: screen.current,
        liveMode: live,
        skipInactive: !live,
        mouseTail: { strokeStyle: "#f59e0b", lineWidth: 3 },
        showWarning: false,
      });
      player.current = replayer;
      replayer.on("resize", (dimension) => setSize(dimension as { width: number; height: number }));
      replayer.on("finish", () => setPlaying(false));
      const meta = events.find((event) => event.type === 4)?.data as { width?: number; height?: number } | undefined;
      if (meta?.width && meta.height) setSize({ width: meta.width, height: meta.height });
      if (!live) {
        setTotal(replayer.getMetaData().totalTime);
        setMarks(marksOf(events));
      }
      setStatus("");

      if (live) {
        // From the visitor's own clock, which may differ from ours.
        replayer.startLive(events[events.length - 1].timestamp - LIVE_DELAY_MS);
        // From the latest complete picture (and the screen size just before it): what came earlier is gone from view.
        const picture = events.findLastIndex((event) => event.type === 2);
        for (const event of events.slice(Math.max(0, picture - 1))) replayer.addEvent(event);
        const follow = async () => {
          try {
            const slice = await analyticsApi.replay(id, cursor, tabId);
            if (stopped) return;
            cursor = slice.cursor;
            for (const event of slice.events) replayer.addEvent(event);
          } catch {
            // The next turn tries again.
          }
          if (!stopped) timer = window.setTimeout(follow, 2500);
        };
        void follow();
      } else {
        replayer.play();
        setPlaying(true);
      }
    };

    void load().catch((error: Error) => !stopped && setStatus(error.message));
    const element = screen.current;
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      player.current?.destroy();
      player.current = null;
      element?.replaceChildren();
    };
  }, [id, live]);

  useEffect(() => {
    if (live || !playing) return;
    const timer = window.setInterval(() => setTime(Math.min(total, player.current?.getCurrentTime() ?? 0)), 200);
    return () => window.clearInterval(timer);
  }, [live, playing, total]);

  const seek = useCallback((to: number) => {
    setTime(to);
    if (playing) player.current?.play(to);
    else player.current?.pause(to);
  }, [playing]);

  const toggle = () => {
    if (!player.current) return;
    if (playing) player.current.pause();
    else player.current.play(time >= total ? 0 : time);
    setPlaying(!playing);
  };

  const scale = available.width ? Math.min(1, available.width / size.width, available.height / size.height) : 1;

  return (
    <div className={styles.player}>
      <div ref={stage} className={styles.playerStage}>
        <div style={{ width: size.width * scale, height: size.height * scale }}>
          <div ref={screen} className={styles.screen} style={{ width: size.width, height: size.height, transform: `scale(${scale})` }} />
        </div>
        {status ? <p className={styles.empty} role="status">{status}</p> : null}
      </div>

      <div className={styles.controls}>
        {online ? (
          <button type="button" className={styles.liveButton} aria-pressed={live} onClick={() => { setStatus("Chargement de l’enregistrement…"); setLive(!live); }}>
            <Radio aria-hidden="true" /> En direct
          </button>
        ) : null}
        {live ? <span>Vous voyez son écran avec quelques secondes de décalage.</span> : (
          <>
            <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Lecture"}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</button>
            <button type="button" onClick={() => seek(0)} aria-label="Revenir au début"><RotateCcw aria-hidden="true" /></button>
            <div className={styles.timeline}>
              <input type="range" min={0} max={total || 1} value={time} step={100} onChange={(event) => seek(Number(event.target.value))} aria-label="Position dans l’enregistrement" aria-valuetext={duration(time / 1000)} />
              <div aria-hidden="true">
                {marks.map((mark, index) => <i key={index} data-kind={mark.kind} style={{ left: `${total ? (mark.at / total) * 100 : 0}%` }} />)}
              </div>
            </div>
            <span>{duration(time / 1000)} / {duration(total / 1000)}</span>
            <Select
              up
              label="Vitesse"
              icon={<Gauge aria-hidden="true" />}
              value={speed}
              onChange={(next) => { setSpeed(next); player.current?.setConfig({ speed: next }); }}
              options={SPEEDS.map((value) => ({ value, label: `×${value}` }))}
            />
          </>
        )}
      </div>
    </div>
  );
}

export function ReplayView({ selected, onSelect }: { selected: string | null; onSelect: (id: string) => void }) {
  const [days, setDays] = useState(7);
  const sessions = useQuery({ queryKey: ["analytics", "sessions", days], queryFn: () => analyticsApi.sessions(days), refetchInterval: 10_000 });
  const current = sessions.data?.find((session) => session.id === selected) ?? null;

  return (
    <div className={styles.replayLayout}>
      <aside className={styles.panel}>
        <header className={styles.panelHead}>
          <h3>Visites</h3>
          <Select label="Période" icon={<CalendarDays aria-hidden="true" />} value={days} onChange={setDays} options={[{ value: 1, label: "24 h" }, { value: 7, label: "7 jours" }]} />
        </header>
        {sessions.error ? <p role="alert" className={styles.error}>{sessions.error.message}</p> : null}
        {sessions.data?.length === 0 ? <p className={styles.empty}>Aucun enregistrement.</p> : null}
        <ul className={`${styles.sessions} ${styles.scroll}`}>
          {sessions.data?.map((session) => (
            <li key={session.id}>
              <button type="button" aria-pressed={session.id === selected} onClick={() => onSelect(session.id)}>
                <span className={styles.two}>
                  <strong>{place(session)}{session.online ? <em>En ligne</em> : null}</strong>
                  <small>
                    {new Date(session.startedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })} · {duration((new Date(session.lastSeenAt).getTime() - new Date(session.startedAt).getTime()) / 1000)} · {session.pageViews} p. · {session.clicks} clics
                  </small>
                  <small>{pathLabel(session.entryPath)} · {DEVICE_LABELS[session.device]} · {session.source}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <section className={styles.panel}>
        {current ? <Player key={current.id} id={current.id} online={current.online} /> : <p className={styles.empty}>Choisissez une visite pour voir ce que la personne a vu.</p>}
      </section>
    </div>
  );
}
