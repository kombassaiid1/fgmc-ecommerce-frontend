"use client";

/**
 * The back office's date field: the date typed as jj/mm/aaaa (the slashes come by themselves) or picked in the
 * calendar, with the day of the week beside it. Its value is yyyy-mm-dd, as a native date field gives it.
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";

import { pmFonts } from "@/app/admin_ben/(dashboard)/products/fonts";
import { compareDays } from "@/lib/date-time-grid";
import { Calendar, type Day } from "./calendar";
import "./date-input.css";

const two = (value: number) => String(value).padStart(2, "0");
const toIso = ({ year, month, day }: Day) => `${year}-${two(month)}-${two(day)}`;

function fromIso(value?: string): Day | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  return match ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) } : null;
}

const toText = (value: string) => {
  const day = fromIso(value);
  return day ? `${two(day.day)}/${two(day.month)}/${day.year}` : "";
};

function mask(raw: string) {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join("/");
}

/** A complete, real date as yyyy-mm-dd; "" otherwise. */
function fromText(text: string) {
  const match = /^(\d{2})\/(\d{2})\/([1-9]\d{3})$/.exec(text);
  if (!match) return "";
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day ? toIso({ year, month, day }) : "";
}

const weekday = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** A label drawn above the field; give `aria-label` instead when something else names it. */
  label?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  /** A short word inside the box, before the date (« Du », « Au »). */
  prefix?: string;
  id?: string;
  form?: string;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
};

export function DateInput({ value, onChange, label, prefix, id, form, min, max, required, disabled, className, ...aria }: Props) {
  const own = useId();
  const inputId = id ?? own;
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [field, setField] = useState({ value, text: toText(value) });
  // A value changed from outside (reset, loaded data) replaces what is written.
  if (field.value !== value) setField({ value, text: toText(value) });

  const day = fromIso(value);
  const minimum = fromIso(min);
  const maximum = fromIso(max);
  const outOfRange = day ? Boolean((minimum && compareDays(day, minimum) < 0) || (maximum && compareDays(day, maximum) > 0)) : false;
  const invalid = aria["aria-invalid"] || outOfRange || (!focused && field.text !== "" && !value);

  const write = (next: string, text = toText(next)) => {
    setField({ value: next, text });
    onChange(next);
  };
  const choose = (next: string) => {
    write(next);
    setOpen(false);
    root.current?.querySelector("input")?.focus();
  };

  const place = useCallback(() => {
    const node = panel.current;
    const box = root.current?.querySelector(".di-box");
    if (!node || !box) return;
    const anchor = box.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = node;
    const below = anchor.bottom + 6;
    const above = anchor.top - height - 6;
    const top = below + height <= window.innerHeight - 8 || above < 8 ? Math.max(8, Math.min(below, window.innerHeight - height - 8)) : above;
    node.style.top = `${top}px`;
    node.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8))}px`;
  }, []);

  // In the top layer, so that no dialog or card can clip the calendar.
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      panel.current = node;
      if (!node) return;
      node.showPopover?.();
      place();
    },
    [place],
  );

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  return (
    <div
      ref={root}
      className={["di", pmFonts, className].filter(Boolean).join(" ")}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        // Escape closes the calendar only, not the dialog around it.
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        root.current?.querySelector("input")?.focus();
      }}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (next && root.current?.contains(next)) return;
        setFocused(false);
        if (next) setOpen(false);
      }}
    >
      {label ? <label className="di-label" htmlFor={inputId}>{label}</label> : null}
      <div className="di-box" data-invalid={invalid || undefined} data-disabled={disabled || undefined}>
        {prefix ? <span className="di-prefix" aria-hidden="true">{prefix}</span> : null}
        <input
          id={inputId}
          form={form}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="jj/mm/aaaa"
          maxLength={10}
          required={required}
          disabled={disabled}
          aria-label={aria["aria-label"]}
          aria-invalid={invalid || undefined}
          value={field.text}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            const text = mask(event.target.value);
            write(fromText(text), text);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
            } else if (event.key === "Enter") setOpen(false);
          }}
        />
        <span className="di-weekday" aria-hidden="true">{day ? weekday.format(new Date(day.year, day.month - 1, day.day)) : ""}</span>
        <button type="button" className="di-open" aria-label="Ouvrir le calendrier" aria-expanded={open} disabled={disabled} onClick={() => setOpen((current) => !current)}>
          <CalendarDays aria-hidden="true" />
        </button>
      </div>
      {open && !disabled ? (
        <div ref={attach} popover="manual" className="cal-pop" role="dialog" aria-label="Choisir une date">
          <Calendar value={day} min={minimum} max={maximum} onPick={(picked) => choose(toIso(picked))} onClear={required ? undefined : () => choose("")} />
        </div>
      ) : null}
    </div>
  );
}

/** A date and a time, as a datetime-local field writes them: yyyy-mm-ddThh:mm:ss. */
export function DateTimeInput({ value, onChange, "aria-label": name, form, required, disabled, className }: { value: string; onChange: (value: string) => void; "aria-label": string; form?: string; required?: boolean; disabled?: boolean; className?: string }) {
  const [date = "", time = ""] = value.split("T");
  const now = () => {
    const moment = new Date();
    return `${two(moment.getHours())}:${two(moment.getMinutes())}:00`;
  };
  return (
    <div className={["di-both", className].filter(Boolean).join(" ")}>
      <DateInput aria-label={name} form={form} required={required} disabled={disabled} value={date} onChange={(next) => onChange(next ? `${next}T${time || now()}` : "")} />
      <input className="di-time" type="time" step={1} form={form} aria-label={`${name} : heure`} disabled={disabled || !date} value={time} onChange={(event) => onChange(`${date}T${event.target.value || "00:00:00"}`)} />
    </div>
  );
}
