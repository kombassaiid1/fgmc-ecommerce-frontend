"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import { ROUTE_START_EVENT, routeKey } from "./route-events";
import "./top-loader.css";

/** Never leave the bar hanging if a navigation is abandoned or redirected back to the same page. */
const GIVE_UP_MS = 15000;

/** Thin progress bar at the top of the storefront while the next page loads. Wrap in <Suspense> (useSearchParams). */
export function TopLoader() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const current = routeKey(pathname, search);
  const currentRef = useRef(current);
  /** null: hidden. 1: the page arrived, the bar fills up and fades out. */
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    const start = (event: Event) => {
      const url = new URL((event as CustomEvent<string>).detail, window.location.origin);
      if (url.pathname.startsWith("/admin_ben")) return;
      // Same page (anchor, or a link to where we already are): nothing will load.
      if (routeKey(url.pathname, url.search) === currentRef.current) return;
      setProgress(0.08);
    };
    window.addEventListener(ROUTE_START_EVENT, start);
    return () => window.removeEventListener(ROUTE_START_EVENT, start);
  }, []);

  // The address changed: the new page is on screen.
  useEffect(() => {
    if (currentRef.current === current) return;
    currentRef.current = current;
    setProgress((value) => (value === null ? null : 1));
  }, [current]);

  const loading = progress !== null && progress < 1;
  const done = progress === 1;

  // Creep towards 90 % while waiting; the last step is only taken when the page is there.
  useEffect(() => {
    if (!loading) return;
    const creep = window.setInterval(() => setProgress((v) => (v === null || v === 1 ? v : v + (0.9 - v) * 0.12)), 250);
    const giveUp = window.setTimeout(() => setProgress(1), GIVE_UP_MS);
    return () => {
      window.clearInterval(creep);
      window.clearTimeout(giveUp);
    };
  }, [loading]);

  useEffect(() => {
    if (!done) return;
    const hide = window.setTimeout(() => setProgress(null), 400);
    return () => window.clearTimeout(hide);
  }, [done]);

  if (progress === null) return null;

  return (
    <div className="top-loader" data-done={done || undefined} role="progressbar" aria-label="Chargement de la page">
      <div className="top-loader__bar" style={{ transform: `scaleX(${progress})` }} />
    </div>
  );
}
