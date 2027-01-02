"use client";

/**
 * The live globe: a white Earth whose lands are made of hexagons, blue points where visitors are or came from,
 * purple ones where an order was placed, and arcs from today's visitors to the shop.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Globe, { type GlobeMethods } from "react-globe.gl";
import { Eye, EyeOff, Globe2, Maximize, Minus, Plus } from "lucide-react";
import { MeshBasicMaterial } from "three";

import type { Place, Visit } from "@/lib/api/analytics";
import { place as placeName } from "./format";
import styles from "./analytics.module.css";
import { Select } from "./controls";

/** Where the arcs end: the shop. « latitude,longitude », France by default. */
const [SHOP_LAT, SHOP_LON] = (process.env.NEXT_PUBLIC_SHOP_COORDS ?? "46.6,2.4").split(",").map(Number);

const VISITOR = "#2f6bff";
const ORDER = "#8b5cf6";

const REGIONS = {
  world: { label: "Monde", lat: 30, lng: 5, altitude: 1.7 },
  france: { label: "France", lat: 46.5, lng: 2.5, altitude: 0.55 },
  europe: { label: "Europe", lat: 49, lng: 10, altitude: 1 },
  africa: { label: "Afrique du Nord", lat: 30, lng: 8, altitude: 1 },
  america: { label: "Amérique du Nord", lat: 44, lng: -95, altitude: 1.6 },
} as const;
type Region = keyof typeof REGIONS;

type Live = { lat: number; lon: number; count: number; label: string; ordered: boolean };
type Country = { geometry: { coordinates: unknown } };

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const watchMotion = (notify: () => void) => {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** Mint in the north, blue in the south, as one soft gradient. */
const shades = new WeakMap<object, string>();
function landColor(country: object) {
  let color = shades.get(country);
  if (!color) {
    let min = 90;
    let max = -90;
    const walk = (value: unknown) => {
      if (!Array.isArray(value)) return;
      if (typeof value[1] === "number") {
        min = Math.min(min, value[1]);
        max = Math.max(max, value[1]);
      } else value.forEach(walk);
    };
    walk((country as Country).geometry.coordinates);
    const north = Math.min(1, Math.max(0, ((min + max) / 2 - 10) / 55));
    color = `hsl(${Math.round(218 - north * 60)}, 82%, ${Math.round(58 + north * 6)}%)`;
    shades.set(country, color);
  }
  return color;
}

const PIN = `<svg width="22" height="28" viewBox="0 0 24 30" aria-hidden="true"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.5 12 30 12 30s12-9.500 12-18.3C24 5.200 18.6 0 12 0Z" fill="${ORDER}"/><circle cx="12" cy="11.5" r="4.5" fill="#fff"/></svg>`;

export default function LiveGlobe({ visitors, places, focus }: { visitors: Visit[]; places: Place[]; focus: Visit | null }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const globe = useRef<GlobeMethods | undefined>(undefined);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [ready, setReady] = useState(false);
  const [countries, setCountries] = useState<object[]>([]);
  const [region, setRegion] = useState<Region>("world");
  const [lines, setLines] = useState(true);
  const [hovered, setHovered] = useState(false);
  const still = useSyncExternalStore(watchMotion, reducedMotion, () => true);
  const [material] = useState(() => new MeshBasicMaterial({ color: "#f5f9ff" }));

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let stopped = false;
    void fetch("/analytics/countries.geojson")
      .then((response) => response.json() as Promise<{ features: object[] }>)
      .then((data) => !stopped && setCountries(data.features))
      // Without the map the points are still shown on the sphere.
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, []);

  // Visitors of one town share one point. The key keeps the rings from restarting at every refresh.
  const key = visitors
    .filter((visit) => visit.lat != null && visit.lon != null)
    .map((visit) => `${visit.lat!.toFixed(1)}|${visit.lon!.toFixed(1)}|${placeName(visit)}|${visit.ordered ? 1 : 0}`)
    .sort()
    .join("~");
  const live = useMemo(() => {
    const byTown = new Map<string, Live>();
    for (const entry of key ? key.split("~") : []) {
      const [lat, lon, label, ordered] = entry.split("|");
      const town = byTown.get(`${lat},${lon}`) ?? { lat: Number(lat), lon: Number(lon), count: 0, label, ordered: false };
      town.count += 1;
      town.ordered ||= ordered === "1";
      byTown.set(`${lat},${lon}`, town);
    }
    return [...byTown.values()];
  }, [key]);

  // Bright arcs: who is here now. Faint ones: where people came from over the period.
  const arcs = useMemo(() => {
    const far = (town: { lat: number; lon: number }) => Math.hypot(town.lat - SHOP_LAT, town.lon - SHOP_LON) > 1.5;
    return [...places.filter(far).map((town) => ({ lat: town.lat, lon: town.lon, past: true })), ...live.filter(far).map((town) => ({ lat: town.lat, lon: town.lon, past: false }))];
  }, [places, live]);

  const orders = useMemo(() => live.filter((town) => town.ordered), [live]);

  useEffect(() => {
    if (!ready || !globe.current) return;
    const controls = globe.current.controls();
    // The Earth holds still under the mouse, so that what is aimed at stays there.
    controls.autoRotate = !still && !focus && !hovered && region === "world";
    controls.autoRotateSpeed = 0.35;
    // Over the globe the mouse wheel zooms, within the same limits as the two buttons.
    controls.enableZoom = true;
    const radius = globe.current.getGlobeRadius();
    controls.minDistance = radius * 1.35;
    controls.maxDistance = radius * 5;
  }, [ready, still, focus, region, hovered]);

  useEffect(() => {
    if (!ready) return;
    const view = REGIONS[region];
    // Further away on a narrow screen, so that the whole Earth fits.
    const narrow = (frame.current?.clientWidth ?? 900) < 600 ? 1.6 : 1;
    globe.current?.pointOfView({ lat: view.lat, lng: view.lng, altitude: view.altitude * narrow }, still ? 0 : 900);
  }, [ready, region, still]);

  useEffect(() => {
    if (focus?.lat != null && focus.lon != null) globe.current?.pointOfView({ lat: focus.lat, lng: focus.lon, altitude: 0.9 }, still ? 0 : 900);
  }, [focus, still]);

  const zoom = (factor: number) => {
    const view = globe.current?.pointOfView();
    if (view) globe.current?.pointOfView({ altitude: Math.min(4, Math.max(0.35, view.altitude * factor)) }, still ? 0 : 400);
  };

  const pins = focus?.lat != null && focus.lon != null ? [...orders, { lat: focus.lat, lon: focus.lon }] : orders;

  return (
    <div ref={box} className={styles.globeArea} role="group" aria-label={`Globe terrestre : ${visitors.length} visiteurs en ligne. La liste à côté donne le détail.`}>
      <div ref={frame} className={styles.globeFrame} onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}>
        {size.width > 0 && (
          <Globe
            ref={globe}
            width={size.width}
            height={size.height}
            onGlobeReady={() => setReady(true)}
            backgroundColor="rgba(0,0,0,0)"
            globeMaterial={material}
            atmosphereColor="#8fc2ff"
            atmosphereAltitude={0.22}
            hexPolygonsData={countries}
            hexPolygonResolution={3}
            hexPolygonMargin={0.28}
            hexPolygonAltitude={0.006}
            hexPolygonColor={landColor}
            polygonsData={countries}
            polygonAltitude={0.004}
            polygonCapColor={() => "rgba(0,0,0,0)"}
            polygonSideColor={() => "rgba(0,0,0,0)"}
            polygonStrokeColor={() => "rgba(86,128,224,0.35)"}
            // Past visits: small columns, taller where more people came from.
            pointsData={places}
            pointLat="lat"
            pointLng="lon"
            pointColor={(item) => ((item as Place).orders ? ORDER : VISITOR)}
            pointAltitude={(item) => 0.012 + Math.min(0.16, Math.log2(1 + (item as Place).count) * 0.022)}
            pointRadius={0.34}
            pointLabel={(item) => {
              const p = item as Place;
              const ordered = p.orders ? ` · ${p.orders} commande${p.orders > 1 ? "s" : ""}` : "";
              return `<div style="font:600 12px system-ui;background:#101c3d;color:#fff;padding:5px 9px;border-radius:7px">${escape(placeName(p))}<br/>${p.count} visite${p.count > 1 ? "s" : ""}${ordered}</div>`;
            }}
            ringsData={live}
            ringLat="lat"
            ringLng="lon"
            ringAltitude={0.012}
            ringColor={(item: object) => (t: number) => `rgba(${(item as Live).ordered ? "139,92,246" : "47,107,255"}, ${1 - t})`}
            ringMaxRadius={(item: object) => 2.5 + Math.min(5, (item as Live).count)}
            ringPropagationSpeed={still ? 0 : 1.8}
            ringRepeatPeriod={1000}
            arcsData={lines ? arcs : []}
            arcStartLat="lat"
            arcStartLng="lon"
            arcEndLat={() => SHOP_LAT}
            arcEndLng={() => SHOP_LON}
            arcColor={(item: object) => ((item as { past: boolean }).past ? ["rgba(47,107,255,0.28)", "rgba(139,92,246,0.28)"] : [VISITOR, ORDER])}
            arcStroke={(item: object) => ((item as { past: boolean }).past ? 0.15 : 0.45)}
            arcAltitudeAutoScale={0.45}
            arcDashLength={(item: object) => ((item as { past: boolean }).past ? 1 : 0.7)}
            arcDashGap={(item: object) => ((item as { past: boolean }).past ? 0 : 0.3)}
            arcDashAnimateTime={(item: object) => (still || (item as { past: boolean }).past ? 0 : 3000)}
            htmlElementsData={pins}
            htmlLat="lat"
            htmlLng="lon"
            htmlAltitude={0.02}
            htmlElement={() => {
              const pin = document.createElement("div");
              pin.innerHTML = PIN;
              pin.style.cssText = "pointer-events:none;transform:translateY(-14px)";
              return pin;
            }}
          />
        )}
      </div>

      <ul className={styles.globeLegend}>
        <li><i style={{ background: ORDER }} aria-hidden="true" />Commande</li>
        <li><i style={{ background: VISITOR }} aria-hidden="true" />Visiteur</li>
      </ul>

      <div className={styles.globeControls}>
        <span>
          <button type="button" aria-label="Dézoomer" title="Dézoomer" onClick={() => zoom(1.4)}><Minus aria-hidden="true" /></button>
          <button type="button" aria-label="Zoomer" title="Zoomer" onClick={() => zoom(0.7)}><Plus aria-hidden="true" /></button>
        </span>
        <Select
          up
          label="Région affichée"
          icon={<Globe2 aria-hidden="true" />}
          value={region}
          onChange={setRegion}
          options={Object.entries(REGIONS).map(([value, item]) => ({ value: value as Region, label: item.label }))}
        />
        <button type="button" aria-pressed={lines} aria-label="Afficher les trajets" title="Afficher les trajets" onClick={() => setLines(!lines)}>
          {lines ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
        </button>
        <button type="button" aria-label="Plein écran" title="Plein écran" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())}>
          <Maximize aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
