"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { ChristmasTree } from "./christmas-tree";
import "./snow-caps.css";

export type SnowIntensity = "light" | "normal" | "storm";

/** Flakes per CSS pixel of screen, how fast they fall and how hard the wind blows, for each intensity. */
const SETTINGS: Record<SnowIntensity, { density: number; fall: number; gust: number }> = {
  light: { density: 0.000032, fall: 0.8, gust: 14 },
  normal: { density: 0.00006, fall: 1, gust: 26 },
  storm: { density: 0.00014, fall: 1.7, gust: 90 },
};

/**
 * Three depth layers give the parallax: far flakes are small, slow and faint; near ones are big, fast and soft
 * like out-of-focus bokeh. `depth` also scales how much the wind and the scrolling push them.
 */
const LAYERS: ReadonlyArray<{ share: number; radius: readonly [number, number]; speed: readonly [number, number]; alpha: number; depth: number; soft: number; crystals?: number }> = [
  { share: 0.5, radius: [1, 1.9], speed: [22, 40], alpha: 0.55, depth: 0.5, soft: 0.35 },
  { share: 0.38, radius: [2, 3.2], speed: [42, 70], alpha: 0.8, depth: 1, soft: 0.55 },
  { share: 0.12, radius: [4, 7], speed: [80, 125], alpha: 0.5, depth: 1.8, soft: 1, crystals: 0.55 },
];

type Flake = {
  x: number;
  y: number;
  r: number;
  speed: number;
  alpha: number;
  depth: number;
  sway: number;
  swayRate: number;
  phase: number;
  twinkle: number;
  sprite: HTMLCanvasElement;
  /** Crystals turn slowly as they fall. */
  spin: number;
  angle: number;
};

type Puff = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number };

const sprites = new Map<string, HTMLCanvasElement>();

/** A soft white dot, drawn once per size and reused: much cheaper than gradients on every frame. */
function spriteFor(radius: number, soft: number): HTMLCanvasElement {
  const key = `${Math.round(radius * 2)}:${soft}`;
  const cached = sprites.get(key);
  if (cached) return cached;
  const size = Math.ceil(radius * 4);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const c = size / 2;
    const gradient = ctx.createRadialGradient(c, c, 0, c, c, c);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(Math.max(0.05, 1 - soft) * 0.5, "rgba(255,255,255,0.95)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  sprites.set(key, canvas);
  return canvas;
}

/** A six-armed snow crystal with little branches, drawn once per size. */
function crystalFor(radius: number): HTMLCanvasElement {
  const key = `crystal:${Math.round(radius * 2)}`;
  const cached = sprites.get(key);
  if (cached) return cached;
  const size = Math.ceil(radius * 3);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const c = size / 2;
    const arm = c * 0.88;
    ctx.translate(c, c);
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(1, radius * 0.22);
    ctx.shadowColor = "rgba(190,220,255,0.9)";
    ctx.shadowBlur = radius * 0.6;
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(arm, 0);
      for (const at of [0.45, 0.7]) {
        ctx.moveTo(arm * at, 0);
        ctx.lineTo(arm * (at + 0.16), arm * 0.2);
        ctx.moveTo(arm * at, 0);
        ctx.lineTo(arm * (at + 0.16), -arm * 0.2);
      }
      ctx.stroke();
      ctx.restore();
    }
  }
  sprites.set(key, canvas);
  return canvas;
}

const between = ([a, b]: readonly [number, number] | readonly number[]) => a + Math.random() * (b - a);

/**
 * Snow falling over the whole storefront (switched on in Paramètres → Site).
 * - three depth layers with parallax, soft out-of-focus flakes in front;
 * - a slow wind that gusts, leans toward the pointer and is stirred up when the page scrolls;
 * - some flakes twinkle, and the big ones in front are six-armed crystals that turn as they fall;
 * - a tap or click blows a little puff of snow;
 * - a faint frost on the edges of the screen;
 * - it never gets in the way: no pointer events, off for visitors who asked for less motion, paused in a hidden tab.
 */
export function SnowEffect({ intensity = "normal" }: { intensity?: SnowIntensity }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pathname = usePathname();
  const hidden = pathname?.startsWith("/admin_ben") ?? false;

  // The snow caps and icicles (snow-caps.css) hang on this flag: on in the shop, never in the admin.
  useEffect(() => {
    if (hidden) return;
    const root = document.documentElement;
    root.setAttribute("data-snow", "on");
    return () => root.removeAttribute("data-snow");
  }, [hidden]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || hidden) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const config = SETTINGS[intensity] ?? SETTINGS.normal;
    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];

    const make = (layer: (typeof LAYERS)[number], anywhere: boolean): Flake => {
      const r = between(layer.radius);
      const crystal = Math.random() < (layer.crystals ?? 0);
      return {
        x: Math.random() * width,
        y: anywhere ? Math.random() * height : -r * 2 - Math.random() * 60,
        r,
        speed: between(layer.speed) * config.fall,
        alpha: crystal ? 0.9 : layer.alpha * (0.7 + Math.random() * 0.3),
        depth: layer.depth,
        sway: 8 + Math.random() * 22,
        swayRate: 0.4 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        twinkle: Math.random() < 0.18 ? 0.8 + Math.random() * 1.6 : 0,
        sprite: crystal ? crystalFor(r) : spriteFor(r, layer.soft),
        spin: crystal ? (Math.random() - 0.5) * 1.2 : 0,
        angle: Math.random() * Math.PI * 2,
      };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Fewer flakes on small screens, and never more than 420 whatever the screen.
      const total = Math.min(420, Math.round(width * height * config.density * (width < 640 ? 0.8 : 1)));
      flakes = LAYERS.flatMap((layer) => Array.from({ length: Math.round(total * layer.share) }, () => make(layer, true)));
    };

    // Wind: a slow gust (two sines) + a lean toward the pointer + a kick when the page scrolls.
    let lean = 0;
    let leanTarget = 0;
    let scrollKick = 0;
    let lastScroll = window.scrollY;
    const onPointer = (event: PointerEvent) => {
      leanTarget = (event.clientX / Math.max(1, width) - 0.5) * 2 * 28;
    };
    const onScroll = () => {
      const delta = window.scrollY - lastScroll;
      lastScroll = window.scrollY;
      scrollKick = Math.max(-900, Math.min(900, scrollKick + delta * 6));
    };

    // A tap or click makes a small puff of snow, as if you had brushed it off the screen.
    const puffs: Puff[] = [];
    const puffSprite = spriteFor(2.6, 0.6);
    const onDown = (event: PointerEvent) => {
      for (let i = 0; i < 16; i++) {
        const angle = Math.random() * Math.PI * 2;
        const force = 40 + Math.random() * 130;
        puffs.push({ x: event.clientX, y: event.clientY, vx: Math.cos(angle) * force, vy: Math.sin(angle) * force - 40, life: 0, max: 0.6 + Math.random() * 0.7, size: 0.6 + Math.random() * 0.9 });
      }
      if (puffs.length > 160) puffs.splice(0, puffs.length - 160);
    };

    let frame = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - previous) / 1000);
      previous = now;
      const t = now / 1000;
      const gust = (Math.sin(t * 0.23) * 0.6 + Math.sin(t * 0.61 + 1.3) * 0.4) * config.gust;
      lean += (leanTarget - lean) * Math.min(1, dt * 1.5);
      scrollKick *= Math.pow(0.04, dt);

      ctx.clearRect(0, 0, width, height);
      for (const flake of flakes) {
        flake.y += (flake.speed - scrollKick * 0.12 * flake.depth) * dt;
        flake.x += (Math.sin(t * flake.swayRate + flake.phase) * flake.sway + (gust + lean) * flake.depth) * dt;
        if (flake.y > height + flake.r * 2) {
          flake.y = -flake.r * 2;
          flake.x = Math.random() * width;
        } else if (flake.y < -height * 0.2) {
          flake.y = height + flake.r;
        }
        if (flake.x > width + 20) flake.x = -20;
        else if (flake.x < -20) flake.x = width + 20;

        const sparkle = flake.twinkle ? 0.65 + 0.35 * Math.sin(t * flake.twinkle * 3 + flake.phase) : 1;
        ctx.globalAlpha = flake.alpha * sparkle;
        const size = flake.sprite.width;
        if (flake.spin) {
          flake.angle += flake.spin * dt;
          ctx.save();
          ctx.translate(flake.x, flake.y);
          ctx.rotate(flake.angle);
          ctx.drawImage(flake.sprite, -size / 2, -size / 2);
          ctx.restore();
        } else {
          ctx.drawImage(flake.sprite, flake.x - size / 2, flake.y - size / 2);
        }
      }
      for (let i = puffs.length - 1; i >= 0; i--) {
        const puff = puffs[i];
        puff.life += dt;
        if (puff.life >= puff.max) {
          puffs.splice(i, 1);
          continue;
        }
        puff.vx *= Math.pow(0.12, dt);
        puff.vy = puff.vy * Math.pow(0.12, dt) + 160 * dt;
        puff.x += puff.vx * dt;
        puff.y += puff.vy * dt;
        const fade = 1 - puff.life / puff.max;
        const side = puffSprite.width * puff.size;
        ctx.globalAlpha = fade * 0.9;
        ctx.drawImage(puffSprite, puff.x - side / 2, puff.y - side / 2, side, side);
      }
      ctx.globalAlpha = 1;
      frame = requestAnimationFrame(tick);
    };

    const start = () => {
      if (frame || document.hidden) return;
      previous = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    const onMotion = () => {
      if (motion.matches) {
        stop();
        ctx.clearRect(0, 0, width, height);
      } else start();
    };

    resize();
    start();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    motion.addEventListener("change", onMotion);
    return () => {
      stop();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointerdown", onDown);
      document.removeEventListener("visibilitychange", onVisibility);
      motion.removeEventListener("change", onMotion);
    };
  }, [intensity, hidden]);

  if (hidden) return null;
  return (
    <>
      <div className="snow-frost" aria-hidden="true" />
      <ChristmasTree />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[45] animate-[snow-in_1.6s_ease-out_both]"
      />
    </>
  );
}
