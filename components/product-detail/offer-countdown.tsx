"use client";

import { Clock } from "lucide-react";

import { ClockProvider, useNow } from "@/components/puck-blocks/daily-offers/clock";
import { computeOfferClock } from "@/components/puck-blocks/daily-offers/offers";

/** Time left before the running offer ends. Same clock and rules as « Offres du jour ». */
export function OfferCountdown({ startsAt, expiresAt }: { startsAt: string | null; expiresAt: string }) {
  return (
    <ClockProvider>
      <Countdown startsAt={startsAt} expiresAt={expiresAt} />
    </ClockProvider>
  );
}

function Countdown({ startsAt, expiresAt }: { startsAt: string | null; expiresAt: string }) {
  const clock = computeOfferClock({ startsAt, expiresAt }, useNow());
  // Nothing until the browser's first tick (the server does not know the visitor's time), nor once it is over.
  if (!clock.ready || clock.expired) return null;

  const units = [
    { value: clock.days, label: "j" },
    { value: clock.hours, label: "h" },
    { value: clock.minutes, label: "min" },
    { value: clock.seconds, label: "s" },
  ];

  return (
    <div className="pd-countdown" role="timer">
      <Clock className="size-4" aria-hidden="true" />
      <span>L’offre se termine dans</span>
      <span className="pd-countdown-units">
        {units.map((unit) => (
          <span key={unit.label}>
            <b>{String(unit.value).padStart(2, "0")}</b> {unit.label}
          </span>
        ))}
      </span>
    </div>
  );
}
