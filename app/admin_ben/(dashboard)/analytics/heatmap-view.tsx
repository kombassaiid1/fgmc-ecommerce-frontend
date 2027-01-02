"use client";

/**
 * The shop's own page in a frame, with what visitors did drawn over it. Clicks are placed on the element
 * they were made on, so they stay right whatever the width, and the page can still be scrolled underneath.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownToLine, CalendarDays, ExternalLink, Eye, FileText, Flame, Maximize, MousePointer2, Monitor, MousePointerBan, MousePointerClick, Smartphone, Tablet } from "lucide-react";

import { analyticsApi, type Device, type HeatClick } from "@/lib/api/analytics";
import { count, DEVICE_LABELS, pathLabel } from "./format";
import styles from "./analytics.module.css";
import { Segmented, Select } from "./controls";

/** Tablets and phones are given a typical width; a computer is this computer's own window. */
const WIDTHS: Record<Exclude<Device, "desktop">, number> = { tablet: 834, mobile: 390 };

const watchWindow = (notify: () => void) => {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
};
const MODES = [
  { value: "clicks", label: "Clics", icon: <MousePointerClick aria-hidden="true" /> },
  { value: "scroll", label: "Défilement", icon: <ArrowDownToLine aria-hidden="true" /> },
  { value: "problems", label: "Clics sans réponse", icon: <MousePointerBan aria-hidden="true" /> },
] as const;
type Mode = (typeof MODES)[number]["value"];

const DEVICES = [
  { value: "desktop", label: DEVICE_LABELS.desktop, icon: <Monitor aria-hidden="true" /> },
  { value: "tablet", label: DEVICE_LABELS.tablet, icon: <Tablet aria-hidden="true" /> },
  { value: "mobile", label: DEVICE_LABELS.mobile, icon: <Smartphone aria-hidden="true" /> },
] as const;

const PERIODS = [
  { value: 1, label: "24 h" },
  { value: 7, label: "7 jours" },
  { value: 30, label: "30 jours" },
  { value: 90, label: "90 jours" },
];

/** The first clicked elements carry their rank on the page, the same as in the list. */
const PINNED = 5;

type Find = (selector: string) => Element | null;

function finder(doc: Document, cache: Map<string, Element | null>): Find {
  return (selector) => {
    let element = cache.get(selector);
    if (element === undefined || (element && !element.isConnected)) {
      try {
        element = selector ? doc.querySelector(selector) : null;
      } catch {
        element = null;
      }
      cache.set(selector, element);
    }
    return element;
  };
}

/** Whether this point of the element is on screen, not under the sticky header or a pinned panel. */
function uncovered(element: Element, x: number, y: number) {
  const hit = element.ownerDocument.elementFromPoint(x, y);
  return Boolean(hit && (element.contains(hit) || hit.contains(element)));
}

/** Where a click falls now, or null when what was clicked is not there to be seen. */
function locate(find: Find, click: HeatClick, view: Window, pageWidth: number): [number, number] | null {
  // Nothing to hold on to: the place on the page is all there is.
  if (!click.selector) return [click.x * pageWidth, click.y - view.scrollY];
  const element = find(click.selector);
  const rect = element?.getBoundingClientRect();
  if (!element || !rect?.width || !rect.height) return null;
  const x = rect.left + click.rx * rect.width;
  const y = rect.top + click.ry * rect.height;
  // Kept just inside the element: its very edge may belong to a neighbour.
  return uncovered(element, Math.min(rect.right - 1, Math.max(rect.left + 1, x)), Math.min(rect.bottom - 1, Math.max(rect.top + 1, y))) ? [x, y] : null;
}

/** Numbered pins beside the spots of the most clicked elements, and a frame round the one pointed at in the list. */
function mark(context: CanvasRenderingContext2D, find: Find, ranked: string[], focus: string, spots: Map<string, [number, number]>) {
  const element = focus ? find(focus) : null;
  const target = element?.getBoundingClientRect();
  if (element && target?.width && uncovered(element, target.left + target.width / 2, target.top + target.height / 2)) {
    context.lineWidth = 3;
    context.strokeStyle = "#101c3d";
    context.setLineDash([8, 5]);
    context.strokeRect(target.left - 4, target.top - 4, target.width + 8, target.height + 8);
    context.setLineDash([]);
  }
  ranked.slice(0, PINNED).forEach((selector, index) => {
    const spot = spots.get(selector);
    if (!spot) return;
    const x = Math.min(context.canvas.width - 13, Math.max(13, spot[0] + 18));
    const y = Math.max(13, spot[1] - 18);
    context.beginPath();
    context.arc(x, y, 12, 0, Math.PI * 2);
    context.fillStyle = "#101c3d";
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = "#fff";
    context.stroke();
    context.fillStyle = "#fff";
    context.font = "700 13px system-ui";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(index + 1), x, y + 1);
    context.textAlign = "start";
    context.textBaseline = "alphabetic";
  });
}

/** A readable name for an element nothing is written on. */
function describe(element: Element | null) {
  if (!element) return "Élément disparu";
  const image = element.matches("img") ? element : element.querySelector("img");
  const text = element.getAttribute("aria-label") || image?.getAttribute("alt") || element.textContent?.replace(/\s+/g, " ").trim().slice(0, 60);
  if (text) return text;
  if (image) return "Image";
  return element.matches("input, textarea, select") ? "Champ de saisie" : element.matches("a, button") ? "Bouton sans texte" : "Zone de la page";
}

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

/** Draws the chosen view and returns, for each element, the spot of its first click on screen. */
function draw(canvas: HTMLCanvasElement, doc: Document, mode: Mode, clicks: HeatClick[], scroll: number[], find: Find, colors: Uint8ClampedArray) {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const view = doc.defaultView;
  const spots = new Map<string, [number, number]>();
  if (!context || !view) return spots;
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
    return spots;
  }

  const points: [number, number, HeatClick][] = [];
  for (const click of clicks) {
    if (mode === "problems" && !click.rage && !click.dead) continue;
    const spot = locate(find, click, view, pageWidth);
    if (!spot) continue;
    const [x, y] = spot;
    if (x < -40 || x > width + 40 || y < -40 || y > height + 40) continue;
    points.push([x, y, click]);
    if (!spots.has(click.selector)) spots.set(click.selector, spot);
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
    return spots;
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
  return spots;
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

  const focus = useRef("");
  const ranked = useRef<string[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const box = useRef<HTMLDivElement>(null);

  const pages = useQuery({ queryKey: ["analytics", "pages", days], queryFn: () => analyticsApi.pages(days) });
  // Paths are reported by browsers: only a page of the shop may go in the frame.
  const shopPages = pages.data?.filter((page) => /^\/(?![/\\])(?!admin_ben|api\/)/.test(page.path)) ?? [];
  const path = chosen || shopPages[0]?.path || "";
  const heat = useQuery({ queryKey: ["analytics", "heatmap", path, device, days], queryFn: () => analyticsApi.heatmap(path, device, days), enabled: Boolean(path) });
  const windowWidth = useSyncExternalStore(watchWindow, () => window.innerWidth, () => 1440);
  // The shop is laid out exactly as it would be in this browser window, then shrunk to fit the panel.
  const screen = { width: device === "desktop" ? Math.max(1280, windowWidth) : WIDTHS[device] };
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
    let find: Find | undefined;
    let seen: Document | undefined;
    let last = "";
    let drawnAt = 0;
    let request = 0;
    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      const doc = frame.current?.contentDocument;
      if (!doc?.body || !canvas.current || !heat.data) return;
      // Redrawn when the page moves, and once in a while for what loads late.
      const position = `${doc.defaultView?.scrollY}:${doc.documentElement.scrollHeight}:${focus.current}`;
      if (position === last && now - drawnAt < 800) return;
      last = position;
      drawnAt = now;
      if (doc !== seen) {
        seen = doc;
        cache.clear();
        find = finder(doc, cache);
      }
      const spots = draw(canvas.current, doc, mode, heat.data.clicks, heat.data.scroll, find!, colors);
      const context = canvas.current.getContext("2d");
      if (context && mode === "clicks") mark(context, find!, ranked.current, focus.current, spots);
      // Elements with no recorded text are named from the page itself.
      const unnamed = heat.data.clicks.filter((click) => click.selector && !click.label);
      if (unnamed.length) {
        const found = Object.fromEntries(unnamed.map((click) => [click.selector, describe(find!(click.selector))]));
        setNames((previous) => (Object.keys(found).every((key) => previous[key] === found[key]) ? previous : { ...previous, ...found }));
      }
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [heat.data, mode, device, loadedSrc, height, screen.width]);

  const top = useMemo(() => {
    const byElement = new Map<string, { selector: string; label: string; clicks: number }>();
    for (const click of heat.data?.clicks ?? []) {
      if (!click.selector) continue;
      const entry = byElement.get(click.selector) ?? { selector: click.selector, label: click.label ?? "", clicks: 0 };
      entry.clicks += 1;
      byElement.set(click.selector, entry);
    }
    return [...byElement.values()].sort((a, b) => b.clicks - a.clicks).slice(0, 10);
  }, [heat.data]);

  useEffect(() => {
    ranked.current = top.map((item) => item.selector);
  }, [top]);

  const point = (selector: string) => {
    focus.current = selector;
  };

  const show = (selector: string) => {
    point(selector);
    try {
      frame.current?.contentDocument?.querySelector(selector)?.scrollIntoView({ block: "center", behavior: "smooth" });
    } catch {
      // The element is not on the page any more.
    }
  };

  const clicks = heat.data?.clicks ?? [];
  const rage = clicks.filter((click) => click.rage).length;
  const dead = clicks.filter((click) => click.dead).length;
  const most = top[0]?.clicks ?? 1;

  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <Select
          label="Page"
          icon={<FileText aria-hidden="true" />}
          value={path}
          onChange={setChosen}
          options={shopPages.map((page) => ({ value: page.path, label: pathLabel(page.path), hint: `${count.format(page.views)} vue${page.views > 1 ? "s" : ""}` }))}
        />
        <Select label="Période" icon={<CalendarDays aria-hidden="true" />} value={days} onChange={setDays} options={PERIODS} />
        <Segmented label="Appareil" options={DEVICES} value={device} onChange={setDevice} />
        <Segmented label="Affichage" options={MODES} value={mode} onChange={setMode} />
      </div>

      {pages.data && pages.data.length === 0 ? <p className={styles.empty}>Aucune page visitée sur cette période. La carte se remplit avec les premières visites.</p> : null}
      {pages.error || heat.error ? <p role="alert" className={styles.error}>{(pages.error ?? heat.error)!.message}</p> : null}

      <div className={styles.legend}>
        <span className={styles.stat}><Eye aria-hidden="true" /><strong>{count.format(heat.data?.views ?? 0)}</strong> affichages</span>
        <span className={styles.stat}><MousePointer2 aria-hidden="true" /><strong>{count.format(clicks.length)}</strong> clics</span>
        <button type="button" className={styles.stat} data-tone="rage" disabled={!rage} onClick={() => setMode("problems")} title="Plusieurs clics énervés au même endroit">
          <Flame aria-hidden="true" /><strong>{count.format(rage)}</strong> clics de rage
        </button>
        <button type="button" className={styles.stat} data-tone="dead" disabled={!dead} onClick={() => setMode("problems")} title="Clics là où rien ne répond">
          <MousePointerBan aria-hidden="true" /><strong>{count.format(dead)}</strong> clics dans le vide
        </button>
        {mode === "clicks" ? <span className={styles.scale}>peu <i aria-hidden="true" /> beaucoup</span> : null}
      </div>

      <div className={styles.heatLayout}>
        <div ref={box} className={styles.window}>
          <div className={styles.bar}>
            <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>
            <span className={styles.address}>{path || "—"}</span>
            <span className={styles.size} title="Taille d’écran simulée">{screen.width} × {height}</span>
            {path ? <a href={path} target="_blank" rel="noreferrer" aria-label="Ouvrir la page dans un nouvel onglet" title="Ouvrir la page"><ExternalLink aria-hidden="true" /></a> : null}
            <button type="button" aria-label="Plein écran" title="Plein écran" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())}>
              <Maximize aria-hidden="true" />
            </button>
          </div>
        <div ref={stage} className={styles.stage}>
          {path ? (
            <div style={{ width: screen.width * scale, height: height * scale, margin: "0 auto" }}>
              <div style={{ width: screen.width, height, transform: `scale(${scale})`, transformOrigin: "top left", position: "relative" }}>
                <iframe ref={frame} key={`${path}-${device}`} src={path} title={`Page ${pathLabel(path)}`} width={screen.width} height={height} onLoad={(event) => {
                  // The page as a visitor sees it: without the bar of the staff, which would push it down.
                  const doc = event.currentTarget.contentDocument;
                  doc?.head.insertAdjacentHTML("beforeend", '<style>nav[aria-label="Barre d’administration"],.admin-bar-space,nextjs-portal{display:none!important}:root{--admin-bar-height:0px!important}</style>');
                  setLoadedSrc(`${path}-${device}`);
                }} />
                <canvas ref={canvas} width={screen.width} height={height} aria-hidden="true" />
              </div>
            </div>
          ) : null}
        </div>
        </div>
        <aside className={styles.panel}>
          <h3>Les plus cliqués</h3>
          {top.length === 0 ? <p className={styles.empty}>Aucun clic sur cette période.</p> : null}
          <ol className={`${styles.topElements} ${styles.scroll}`} onPointerLeave={() => point("")}>
            {top.map((item, index) => {
              const label = item.label || names[item.selector] || "Élément sans texte";
              return (
                <li key={item.selector}>
                  <button type="button" onClick={() => show(item.selector)} onPointerEnter={() => point(item.selector)} onFocus={() => point(item.selector)} title={`${label} : montrer sur la page`}>
                    <b data-pinned={index < PINNED || undefined}>{index + 1}</b>
                    <span>
                      <span>{label}</span>
                      <i style={{ width: `${(item.clicks / most) * 100}%` }} aria-hidden="true" />
                    </span>
                    <strong>{count.format(item.clicks)}</strong>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>
      </div>
    </div>
  );
}
