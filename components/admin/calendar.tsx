"use client";

/** The back office's calendar: week numbers, Monday first, French. */
import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

import { compareDays, monthGrid } from "@/lib/date-time-grid";
import "./calendar.css";

export type Day = { year: number; month: number; day: number };

const WEEKDAYS = [["L", "lundi"], ["M", "mardi"], ["M", "mercredi"], ["J", "jeudi"], ["V", "vendredi"], ["S", "samedi"], ["D", "dimanche"]];
const MONTHS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const longDate = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export const today = (): Day => {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
};

/** ISO 8601: week 1 is the one holding the year's first Thursday. */
function weekNumber({ year, month, day }: Day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  return Math.ceil(((date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
}

export function Calendar({ value, onPick, onClear, min, max }: { value: Day | null; onPick: (day: Day) => void; onClear?: () => void; min?: Day | null; max?: Day | null }) {
  const now = today();
  const [view, setView] = useState(() => ({ year: (value ?? now).year, month: (value ?? now).month }));

  // The list of months or of years, drawn over the days.
  const [list, setList] = useState<"month" | "year" | null>(null);
  /** Closes the list and gives the focus back to the title that opened it. */
  const closeList = (from: Element) => {
    from.closest(".cal")?.querySelector<HTMLButtonElement>(`[data-list="${list}"]`)?.focus();
    setList(null);
  };

  // A date typed in the field moves the calendar to its month.
  const key = value ? `${value.year}-${value.month}-${value.day}` : "";
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    if (value) setView({ year: value.year, month: value.month });
  }

  const shift = (delta: number) => {
    const date = new Date(view.year, view.month - 1 + delta, 1);
    setView({ year: date.getFullYear(), month: date.getMonth() + 1 });
  };
  const allowed = (day: Day) => !(min && compareDays(day, min) < 0) && !(max && compareDays(day, max) > 0);
  const firstYear = Math.min(1900, view.year);
  const lastYear = Math.max(now.year + 20, view.year);
  const cells = monthGrid(view.year, view.month);

  return (
    <div
      className="cal"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !list) return;
        // Escape closes the list first, the calendar next.
        event.preventDefault();
        event.stopPropagation();
        closeList(event.currentTarget.querySelector(".cal-head")!);
      }}
    >
      <div className="cal-head">
        <button type="button" className="cal-nav" aria-label="Mois précédent" onClick={() => shift(-1)}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <span className="cal-title">
          {(["month", "year"] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              data-list={kind}
              className={kind === "year" ? "cal-year" : undefined}
              aria-label={kind === "month" ? `Mois : ${MONTHS[view.month - 1]}` : `Année : ${view.year}`}
              aria-expanded={list === kind}
              onClick={() => setList(list === kind ? null : kind)}
            >
              {kind === "month" ? MONTHS[view.month - 1] : view.year}
              <ChevronDown aria-hidden="true" />
            </button>
          ))}
        </span>
        <button type="button" className="cal-nav" aria-label="Mois suivant" onClick={() => shift(1)}>
          <ChevronRight aria-hidden="true" />
        </button>
      </div>

      <div className="cal-body">
      {list ? (
        <div
          key={list}
          className={`cal-list is-${list}`}
          role="group"
          aria-label={list === "month" ? "Choisir le mois" : "Choisir l’année"}
          // Opens with the year shown in view.
          ref={(node) => {
            const chosen = node?.querySelector<HTMLElement>('[aria-pressed="true"]');
            if (node && chosen) node.scrollTop = chosen.offsetTop - node.clientHeight / 2 + chosen.offsetHeight / 2;
          }}
        >
          {list === "month"
            ? MONTHS.map((name, index) => (
                <button key={name} type="button" aria-pressed={view.month === index + 1} aria-current={view.year === now.year && now.month === index + 1 ? "date" : undefined} onClick={(event) => { setView({ ...view, month: index + 1 }); closeList(event.currentTarget); }}>
                  {name}
                </button>
              ))
            : Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index).map((year) => (
                <button key={year} type="button" aria-pressed={view.year === year} aria-current={now.year === year ? "date" : undefined} onClick={(event) => { setView({ ...view, year }); closeList(event.currentTarget); }}>
                  {year}
                </button>
              ))}
        </div>
      ) : null}
      {/* The arrow keys move from day to day: one day sideways, one week up or down. */}
      <div
        className="cal-grid"
        onKeyDown={(event) => {
          const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
          if (!step) return;
          event.preventDefault();
          const days = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".cal-day")];
          days[days.indexOf(event.target as HTMLButtonElement) + step]?.focus();
        }}
      >
        <abbr className="cal-weekday cal-week" title="Semaine">S</abbr>
        {WEEKDAYS.map(([short, name]) => <abbr key={name} className="cal-weekday" title={name}>{short}</abbr>)}
        {cells.map((cell, index) => {
          const selected = value ? compareDays(cell, value) === 0 : false;
          const current = compareDays(cell, now) === 0;
          return [
            index % 7 === 0 ? <span key={`week-${index}`} className="cal-week">{weekNumber(cell)}</span> : null,
            <button
              key={`${cell.month}-${cell.day}`}
              type="button"
              className="cal-day"
              aria-label={longDate.format(new Date(cell.year, cell.month - 1, cell.day))}
              aria-pressed={selected}
              aria-current={current ? "date" : undefined}
              data-outside={cell.outside || undefined}
              data-weekend={index % 7 > 4 || undefined}
              data-marked={selected || (!value && current) || undefined}
              disabled={!allowed(cell)}
              onClick={() => onPick({ year: cell.year, month: cell.month, day: cell.day })}
            >
              {cell.day}
            </button>,
          ];
        })}
      </div>

      <div className="cal-foot">
        <button type="button" className="cal-today" disabled={!allowed(now)} onClick={() => onPick(now)}>Aujourd’hui</button>
        {onClear && value ? <button type="button" className="cal-clear" onClick={onClear}>Effacer</button> : null}
      </div>
      </div>
    </div>
  );
}
