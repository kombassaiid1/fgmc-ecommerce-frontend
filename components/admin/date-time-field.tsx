"use client";

import { useState } from "react";
import { Calendar as CalendarIcon, X } from "lucide-react";

import { Calendar } from "./calendar";

import {
  addDays,
  compareDays,
  endOfMonth,
  formatLocal,
  parseLocal,
  type LocalParts,
} from "@/lib/date-time-grid";
import styles from "./date-time-field.module.css";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const two = (value: number) => String(value).padStart(2, "0");

type Props = {
  id: string;
  label: string;
  /** `YYYY-MM-DDTHH:mm`, or "" for no date. */
  value: string;
  onChange: (value: string) => void;
  helpText?: string;
  error?: string;
  /** The time given to a day when none was chosen yet: the start of the day, or its end. */
  defaultTime?: { hour: number; minute: number };
  /** Days before this one cannot be chosen (`YYYY-MM-DDTHH:mm`). */
  min?: string;
};

/** A French date and time picker: a calendar, quick choices, and the time in 24 hours (no AM / PM). */
export function DateTimeField({
  id,
  label,
  value,
  onChange,
  helpText,
  error,
  defaultTime = { hour: 0, minute: 0 },
  min,
}: Props) {
  const [open, setOpen] = useState(false);
  const current = parseLocal(value);
  const minimum = min ? parseLocal(min) : null;
  const today = new Date();
  const todayDay = {
    year: today.getFullYear(),
    month: today.getMonth() + 1,
    day: today.getDate(),
  };
  const pick = (day: Pick<LocalParts, "year" | "month" | "day">) => {
    const time = current ?? {
      hour: defaultTime.hour,
      minute: defaultTime.minute,
    };
    onChange(formatLocal({ ...day, hour: time.hour, minute: time.minute }));
  };
  const setTime = (patch: Partial<Pick<LocalParts, "hour" | "minute">>) => {
    const base = current ?? {
      ...todayDay,
      hour: defaultTime.hour,
      minute: defaultTime.minute,
    };
    onChange(formatLocal({ ...base, ...patch }));
  };
  const isBeforeMin = (day: Pick<LocalParts, "year" | "month" | "day">) =>
    minimum ? compareDays(day, minimum) < 0 : false;

  const quick: Array<{
    label: string;
    day: Pick<LocalParts, "year" | "month" | "day">;
  }> = [
    { label: "Demain", day: addDays(today, 1) },
    { label: "Dans 7 jours", day: addDays(today, 7) },
    { label: "Dans 30 jours", day: addDays(today, 30) },
    { label: "Fin du mois", day: endOfMonth(today) },
  ];

  const minutes = Array.from({ length: 12 }, (_, step) => step * 5);
  if (current && !minutes.includes(current.minute))
    minutes.push(current.minute);
  minutes.sort((a, b) => a - b);

  return (
    <div className={styles.root}>
      <span className={styles.label} id={`${id}-label`}>
        {label}
      </span>
      <button
        id={id}
        type="button"
        className={styles.trigger}
        aria-labelledby={`${id}-label`}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-invalid={error ? true : undefined}
        onClick={() => setOpen((previous) => !previous)}
      >
        <span
          className={`${styles.value} ${current ? "" : styles.placeholder}`}
        >
          {current ? `${two(current.day)}/${two(current.month)}/${current.year} · ${two(current.hour)}:${two(current.minute)}` : "jj/mm/aaaa"}
        </span>
        {current ? <span className={styles.weekdayShort} aria-hidden="true">{new Intl.DateTimeFormat("fr-FR", { weekday: "short" }).format(new Date(current.year, current.month - 1, current.day))}</span> : null}
        {current ? (
          <span
            role="button"
            tabIndex={0}
            className={styles.clear}
            aria-label={`Effacer : ${label}`}
            onClick={(event) => {
              event.stopPropagation();
              onChange("");
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              event.stopPropagation();
              onChange("");
            }}
          >
            <X aria-hidden="true" />
          </span>
        ) : null}
        <CalendarIcon aria-hidden="true" />
      </button>
      {open ? (
        <div
          className={styles.panel}
          role="dialog"
          aria-label={label}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setOpen(false);
            }
          }}
        >
          <Calendar value={current} min={minimum} onPick={pick} />

          <div className={styles.quick}>
            {quick.map((entry) => (
              <button
                key={entry.label}
                type="button"
                className={styles.chip}
                disabled={isBeforeMin(entry.day)}
                onClick={() => pick(entry.day)}
              >
                {entry.label}
              </button>
            ))}
          </div>

          <div className={styles.time}>
            <span>Heure</span>
            <select
              className={styles.select}
              aria-label="Heure"
              value={current?.hour ?? defaultTime.hour}
              onChange={(event) =>
                setTime({ hour: Number(event.target.value) })
              }
            >
              {HOURS.map((hour) => (
                <option key={hour} value={hour}>
                  {two(hour)}
                </option>
              ))}
            </select>
            <span className={styles.sep}>:</span>
            <select
              className={styles.select}
              aria-label="Minutes"
              value={current?.minute ?? defaultTime.minute}
              onChange={(event) =>
                setTime({ minute: Number(event.target.value) })
              }
            >
              {minutes.map((minute) => (
                <option key={minute} value={minute}>
                  {two(minute)}
                </option>
              ))}
            </select>
            <span>24 h</span>
          </div>

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.linkButton}
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
            >
              Effacer
            </button>
            <button
              type="button"
              className={styles.done}
              onClick={() => setOpen(false)}
            >
              OK
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : helpText ? (
        <p className={styles.help}>{helpText}</p>
      ) : null}
    </div>
  );
}
