"use client";

/**
 * The shop's own page in a frame, with what visitors did drawn over it. Clicks are placed on the element
 * they were made on, so they stay right whatever the width, and the page can still be scrolled underneath.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { analyticsApi, type Device, type HeatClick } from "@/lib/api/analytics";
import { count, DEVICE_LABELS, pathLabel } from "./format";
import styles from "./analytics.module.css";

const SCREENS: Record<Device, { width: number }> = {
  desktop: { width: 1360 },
  tablet: { width: 834 },
  mobile: { width: 390 },
};
const MODES = [
  { key: "clicks", label: "Clics" },
  { key: "scroll", label: "Défilement" },
  { key: "problems", label: "Clics sans réponse" },
] as const;
type Mode = (typeof MODES)[number]["key"];

/** Transparent → blue → green → yellow → red, by how many clicks overlap. */
function palette() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  const gradient = context.createLinearGradient(0, 0, 256, 0);
  for (const [stop, color] of [[0, "#1d4ed8"], [0.35, "#06b6d4"], [0.55, "#22c55e"], [0.75, "#facc15"], [1, "#ef4444"]] as const) gradient.addColorStop(stop, color);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 1);
  return context.getImageData(0, 0, 256, 1).data;
}

function draw(canvas: HTMLCanvasElement, doc: Document, mode: Mode, clicks: HeatClick[], scroll: number[], cache: Map<string, Element | null>, colors: Uint8ClampedArray) {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const view = doc.defaultView;
  if (!context || !view) return;
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  const pageWidth = doc.documentElement.scrollWidth;
  const pageHeight = doc.documentElement.scrollHeight;

  if (mode === "scroll") {
    for (let step = 0; step < 20; step += 1) {
      const top = (step / 20) * pageHeight - view.scrollY;
      const band = pageHeight / 20;
      if (top > height || top + band < 0) continue;
      const reached = scroll[step + 1] ?? 0;
      // Red where everybody went, blue where few did.
      context.fillStyle = `hsla(${Math.round((100 - reached) * 2.2)}, 85%, 50%, 0.34)`;
      context.fillRect(0, top, width, band + 1);
      context.fillStyle = "rgba(11,20,36,0.9)";
      context.fillRect(width - 176, top + 4, 168, 24);
      context.fillStyle = "#fff";
      context.font = "600 13px system-ui";
      context.fillText(`${reached} % vont jusqu’ici`, width - 166, top + 21);
    }
    return;
  }

  const points: [number, number, HeatClick][] = [];
  for (const click of clicks) {
    if (mode === "problems" && !click.rage && !click.dead) continue;
    let element = cache.get(click.selector);
    if (element === undefined || (element && !element.isConnected)) {
      try {
        element = click.selector ? doc.querySelector(click.selector) : null;
      } catch {
        element = null;
      }
      cache.set(click.selector, element);
    }
    const rect = element?.getBoundingClientRect();
    const visible = rect && rect.width > 0 && rect.height > 0;
    const x = visible ? rect.left + click.rx * rect.width : click.x * pageWidth;
    const y = visible ? rect.top + click.ry * rect.height : click.y - view.scrollY;
    if (x > -40 && x < width + 40 && y > -40 && y < height + 40) points.push([x, y, click]);
  }

  if (mode === "problems") {
    for (const [x, y, click] of points) {
      context.beginPath();
      context.arc(x, y, click.rage ? 16 : 9, 0, Math.PI * 2);
      context.fillStyle = click.rage ? "rgba(239,68,68,0.45)" : "rgba(168,85,247,0.45)";
      context.fill();
      context.lineWidth = 2;
      context.strokeStyle = click.rage ? "#b91c1c" : "#7e22ce";
      context.stroke();
    }
    return;
  }

  // Each click adds a soft spot of darkness; the darkness then picks the colour.
  const strength = Math.max(0.08, Math.min(0.45, 12 / (points.length + 20)));
  for (const [x, y] of points) {
    const spot = context.createRadialGradient(x, y, 0, x, y, 34);
    spot.addColorStop(0, `rgba(0,0,0,${strength})`);
    spot.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = spot;
    context.fillRect(x - 34, y - 34, 68, 68);
  }
  const image = context.getImageData(0, 0, width, height);
  for (let i = 3; i < image.data.length; i += 4) {
    const alpha = image.data[i];
    if (!alpha) continue;
    const color = alpha * 4;
    image.data[i - 3] = colors[color];
    image.data[i - 2] = colors[color + 1];
    image.data[i - 1] = colors[color + 2];
    image.data[i] = Math.min(215, alpha * 2 + 40);
  }
  context.putImageData(image, 0, 0);
}

export function HeatmapView() {
  const [days, setDays] = useState(7);
  const [chosen, setChosen] = useState("");
  const [device, setDevice] = useState<Device>("desktop");
  const [mode, setMode] = useState<Mode>("clicks");
  const [loadedSrc, setLoadedSrc] = useState("");
  const [available, setAvailable] = useState({ width: 0, height: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  const pages = useQuery({ queryKey: ["analytics", "pages", days], queryFn: () => analyticsApi.pages(days) });
  // Paths are reported by browsers: only a page of the shop may go in the frame.
  const shopPages = pages.data?.filter((page) => /^\/(?![/\\])(?!admin_ben|api\/)/.test(page.path)) ?? [];
  const path = chosen || shopPages[0]?.path || "";
  const heat = useQuery({ queryKey: ["analytics", "heatmap", path, device, days], queryFn: () => analyticsApi.heatmap(path, device, days), enabled: Boolean(path) });
  const screen = SCREENS[device];
  const scale = available.width ? Math.min(1, available.width / screen.width) : 1;
  // As tall as the panel allows, once brought back to the screen's real size.
  const height = Math.round((available.height || 600) / scale);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setAvailable({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // The opening animation of the shop would hide the page in the frame.
  useEffect(() => {
    try {
      sessionStorage.setItem("fgmc-splash-seen", "1");
    } catch {
      // The animation simply plays.
    }
  }, []);

  useEffect(() => {
    const colors = palette();
    const cache = new Map<string, Element | null>();
    let last = "";
    let drawnAt = 0;
    let request = 0;
    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      const doc = frame.current?.contentDocument;
      if (!doc?.body || !canvas.current || !heat.data) return;
      // Redrawn when the page moves, and once in a while for what loads late.
      const position = `${doc.defaultView?.scrollY}:${doc.documentElement.scrollHeight}`;
      if (position === last && now - drawnAt < 800) return;
      last = position;
      drawnAt = now;
      draw(canvas.current, doc, mode, heat.data.clicks, heat.data.scroll, cache, colors);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [heat.data, mode, device, loadedSrc, height]);

  const top = useMemo(() => {
    const byElement = new Map<string, { selector: string; label: string; clicks: number }>();
    for (const click of heat.data?.clicks ?? []) {
      if (!click.selector) continue;
      const entry = byElement.get(click.selector) ?? { selector: click.selector, label: click.label ?? "Élément sans texte", clicks: 0 };
      entry.clicks += 1;
      byElement.set(click.selector, entry);
    }
    return [...byElement.values()].sort((a, b) => b.clicks - a.clicks).slice(0, 10);
  }, [heat.data]);

  const show = (selector: string) => {
    try {
      frame.current?.contentDocument?.querySelector(selector)?.scrollIntoView({ block: "center", behavior: "smooth" });
    } catch {
      // The element is not on the page any more.
    }
  };

  const clicks = heat.data?.clicks ?? [];

  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <select value={path} aria-label="Page" onChange={(event) => setChosen(event.target.value)}>
          {shopPages.map((page) => <option key={page.path} value={page.path}>{pathLabel(page.path)} ({count.format(page.views)})</option>)}
        </select>
        <select value={days} aria-label="Période" onChange={(event) => setDays(Number(event.target.value))}>
          <option value={1}>24 h</option>
          <option value={7}>7 jours</option>
          <option value={30}>30 jours</option>
          <option value={90}>90 jours</option>
        </select>
        <div className={styles.segmented} role="group" aria-label="Appareil">
          {(Object.keys(SCREENS) as Device[]).map((key) => <button key={key} type="button" aria-pressed={device === key} onClick={() => setDevice(key)}>{DEVICE_LABELS[key]}</button>)}
        </div>
        <div className={styles.segmented} role="group" aria-label="Affichage">
          {MODES.map((item) => <button key={item.key} type="button" aria-pressed={mode === item.key} onClick={() => setMode(item.key)}>{item.label}</button>)}
        </div>
      </div>

      {pages.data && pages.data.length === 0 ? <p className={styles.empty}>Aucune page visitée sur cette période. La carte se remplit avec les premières visites.</p> : null}
      {pages.error || heat.error ? <p role="alert" className={styles.error}>{(pages.error ?? heat.error)!.message}</p> : null}

      <p className={styles.legend}>
        <span><strong>{count.format(heat.data?.views ?? 0)}</strong> affichages</span>
        <span><strong>{count.format(clicks.length)}</strong> clics</span>
        <span><strong>{count.format(clicks.filter((c) => c.rage).length)}</strong> clics de rage (rouge)</span>
        <span><strong>{count.format(clicks.filter((c) => c.dead).length)}</strong> clics dans le vide (violet)</span>
        {mode === "clicks" ? <span className={styles.scale}>peu <i aria-hidden="true" /> beaucoup</span> : null}
      </p>

      <div className={styles.heatLayout}>
        <div ref={stage} className={styles.stage}>
          {path ? (
            <div style={{ width: screen.width * scale, height: height * scale, margin: "0 auto" }}>
              <div style={{ width: screen.width, height, transform: `scale(${scale})`, transformOrigin: "top left", position: "relative" }}>
                <iframe ref={frame} key={`${path}-${device}`} src={path} title={`Page ${pathLabel(path)}`} width={screen.width} height={height} onLoad={(event) => {
                  // The page as a visitor sees it: without the bar of the staff, which would push it down.
                  const doc = event.currentTarget.contentDocument;
                  doc?.head.insertAdjacentHTML("beforeend", '<style>nav[aria-label="Barre d’administration"],.admin-bar-space{display:none!important}</style>');
                  setLoadedSrc(`${path}-${device}`);
                }} />
                <canvas ref={canvas} width={screen.width} height={height} aria-hidden="true" />
              </div>
            </div>
          ) : null}
        </div>
        <aside className={styles.panel}>
          <h3>Les plus cliqués</h3>
          {top.length === 0 ? <p className={styles.empty}>Aucun clic.</p> : null}
          <ol className={`${styles.topElements} ${styles.scroll}`}>
            {top.map((item) => (
              <li key={item.selector}>
                <button type="button" onClick={() => show(item.selector)} title="Montrer sur la page">
                  <span>{item.label}</span>
                  <strong>{count.format(item.clicks)}</strong>
                </button>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}
