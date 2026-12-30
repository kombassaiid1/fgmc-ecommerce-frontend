"use client";

import { useState, type ReactNode } from "react";

import "./product-card-gallery.css";

/** More bars than this would be too thin to read on a card. */
const MAX_PHOTOS = 8;

/**
 * A card's photos, "story" style: while the mouse is over the picture they follow one another, with one progress bar
 * each; leaving it goes back to the first. Touch screens and visitors who asked for reduced motion keep the first.
 *
 * `render` draws one photo; the others are only drawn (and downloaded) once the mouse has come over the card.
 */
export function ProductCardGallery({
  images,
  color,
  render,
}: {
  images: string[];
  color: string;
  render: (image: string, index: number) => ReactNode;
}) {
  const photos = images.slice(0, MAX_PHOTOS);
  const [active, setActive] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(1);

  if (photos.length < 2) return <>{render(photos[0], 0)}</>;

  const show = (index: number) => {
    setActive(index);
    // The next one is drawn ahead, so that it is there when its turn comes.
    setLoaded((count) => Math.max(count, Math.min(photos.length, index + 2)));
  };

  return (
    <span
      className="absolute inset-0 block"
      onPointerEnter={(event) => {
        if (event.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        show(0);
      }}
      onPointerLeave={() => setActive(null)}>
      {photos.slice(0, loaded).map((photo, index) => (
        <span
          key={`${index}-${photo}`}
          className="absolute inset-0 block transition-opacity duration-200"
          style={{ opacity: index === (active ?? 0) ? 1 : 0 }}>
          {render(photo, index)}
        </span>
      ))}
      {active !== null ? (
        <span className="pointer-events-none absolute inset-x-2 top-1 z-[1] flex gap-1" aria-hidden="true">
          {photos.map((photo, index) => (
            <span key={`${index}-${photo}`} className="block h-[3px] flex-1 overflow-hidden rounded-full bg-black/20">
              {index < active ? <span className="block size-full" style={{ background: color }} /> : null}
              {index === active ? (
                // The bar is the clock: when it is full, the next photo comes.
                <span
                  className="story-fill block size-full"
                  style={{ background: color }}
                  onAnimationEnd={() => show((index + 1) % photos.length)}
                />
              ) : null}
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
}
