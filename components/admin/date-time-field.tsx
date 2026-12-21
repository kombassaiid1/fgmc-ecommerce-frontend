"use client";

import { useState } from "react";
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  XIcon,
} from "@shopify/polaris-icons";

import {
  addDays,
  compareDays,
  describeLocal,
  endOfMonth,
  formatLocal,
  monthGrid,
  parseLocal,
  type LocalParts,
} from "@/lib/date-time-grid";
import styles from "./date-time-field.module.css";

const WEEKDAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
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
  const [view, setView] = useState<{ year: number; month: number }>(() => {
    const start = current ?? {
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
    };
    return { year: start.year, month: start.month };
  });

  const today = new Date();
  const todayDay = {
    year: today.getFullYear(),
    month: today.getMonth() + 1,
    day: today.getDate(),
  };
  const monthName = new Intl.DateTimeFormat("fr-FR", {
    month: "long",
    year: "numeric",
  }).format(new Date(view.year, view.month - 1, 1));

  const pick = (day: Pick<LocalParts, "year" | "month" | "day">) => {
    const time = current ?? {
      hour: defaultTime.hour,
      minute: defaultTime.minute,
    };
    onChange(formatLocal({ ...day, hour: time.hour, minute: time.minute }));
    setView({ year: day.year, month: day.month });
  };
  const setTime = (patch: Partial<Pick<LocalParts, "hour" | "minute">>) => {
    const base = current ?? {
      ...todayDay,
      hour: defaultTime.hour,
      minute: defaultTime.minute,
    };
    onChange(formatLocal({ ...base, ...patch }));
  };
  const shiftMonth = (delta: number) => {
    const date = new Date(view.year, view.month - 1 + delta, 1);
    setView({ year: date.getFullYear(), month: date.getMonth() + 1 });
  };
  const isBeforeMin = (day: Pick<LocalParts, "year" | "month" | "day">) =>
    minimum ? compareDays(day, minimum) < 0 : false;

  const quick: Array<{
    label: string;
    day: Pick<LocalParts, "year" | "month" | "day">;
  }> = [
    { label: "Aujourd’hui", day: todayDay },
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
        <CalendarIcon aria-hidden="true" />
        <span
          className={`${styles.value} ${current ? "" : styles.placeholder}`}
        >
          {current ? describeLocal(current) : "Choisir une date"}
        </span>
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
            <XIcon aria-hidden="true" />
          </span>
        ) : null}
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
          <div className={styles.month}>
            <button
              type="button"
              className={styles.nav}
              aria-label="Mois précédent"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeftIcon aria-hidden="true" />
            </button>
            <span className={styles.monthName} aria-live="polite">
              {monthName}
            </span>
            <button
              type="button"
              className={styles.nav}
              aria-label="Mois suivant"
              onClick={() => shiftMonth(1)}
            >
              <ChevronRightIcon aria-hidden="true" />
            </button>
          </div>

          <div className={styles.grid}>
            {WEEKDAYS.map((weekday) => (
              <span key={weekday} className={styles.weekday}>
                {weekday}
              </span>
            ))}
            {monthGrid(view.year, view.month).map((cell) => {
              const selected = current
                ? compareDays(cell, current) === 0
                : false;
              return (
                <button
                  key={`${cell.year}-${cell.month}-${cell.day}`}
                  type="button"
                  className={styles.day}
                  aria-pressed={selected}
                  aria-label={new Intl.DateTimeFormat("fr-FR", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  }).format(new Date(cell.year, cell.month - 1, cell.day))}
                  data-outside={cell.outside || undefined}
                  data-today={compareDays(cell, todayDay) === 0 || undefined}
                  disabled={isBeforeMin(cell)}
                  onClick={() => pick(cell)}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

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
