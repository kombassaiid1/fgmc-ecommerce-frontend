"use client";

import { forwardRef, useImperativeHandle, useState } from "react";
import { Popover } from "radix-ui";
import { DayPicker } from "react-day-picker";
import { fr } from "react-day-picker/locale";
import "react-day-picker/style.css";
import { PiCalendarDotsDuotone as CalendarIcon, PiWarningCircleFill as Warning } from "react-icons/pi";

import "./date-field.css";

const MIN_YEAR = 1900;
const FORMAT_ERROR = "Cette date n’existe pas. Saisissez-la sous la forme jj/mm/aaaa, par exemple 24/03/1990.";
const INCOMPLETE_ERROR = "Saisissez la date complète, par exemple 24/03/1990.";

const pad = (value: number) => String(value).padStart(2, "0");
const toIso = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const toText = (date: Date) => `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;

function fromIso(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : undefined;
}

/** « 24031990 » becomes « 24/03/1990 » as the digits are typed. */
function mask(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** A real date between 1900 and today, or why the text is not one. */
function parse(text: string): Date | "empty" | "incomplete" | "invalid" {
  if (!text) return "empty";
  if (text.length < 10) return "incomplete";
  const [day, month, year] = text.split("/").map(Number);
  const date = new Date(year, month - 1, day);
  const real = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return real && year >= MIN_YEAR && date.getTime() <= Date.now() ? date : "invalid";
}

export type DateFieldHandle = {
  /** Checks the date, shows the problem under the field and returns it (null when the date is fine or left empty). */
  validate: () => string | null;
  reset: () => void;
};

type DateFieldProps = {
  /** Id of the text box: point the label's `htmlFor` at it. */
  id: string;
  /** The date as yyyy-mm-dd (what the server stores), or "" when empty. */
  value: string;
  onChange: (value: string) => void;
};

/**
 * A date of birth the French way: typed as jj/mm/aaaa (the slashes come by themselves) or picked in a calendar
 * with Monday first, month and year menus, and every label in French.
 */
export const DateField = forwardRef<DateFieldHandle, DateFieldProps>(function DateField({ id, value, onChange }, ref) {
  const [text, setText] = useState(() => {
    const initial = fromIso(value);
    return initial ? toText(initial) : "";
  });
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const parsed = parse(text);
  const selected = parsed instanceof Date ? parsed : undefined;
  // A complete date that is not one shows at once; a half-typed one only after the person moves on.
  const liveError = parsed === "invalid" ? FORMAT_ERROR : parsed === "incomplete" && touched && !open ? INCOMPLETE_ERROR : null;
  const error = submitError || liveError;

  useImperativeHandle(
    ref,
    () => ({
      validate() {
        const problem = parsed === "invalid" ? FORMAT_ERROR : parsed === "incomplete" ? INCOMPLETE_ERROR : null;
        setSubmitError(problem);
        setTouched(true);
        return problem;
      },
      reset() {
        setText("");
        setTouched(false);
        setSubmitError(null);
        setOpen(false);
      },
    }),
    [parsed],
  );

  function typed(raw: string) {
    const next = mask(raw);
    setText(next);
    setSubmitError(null);
    const result = parse(next);
    onChange(result instanceof Date ? toIso(result) : "");
  }

  function pick(day: Date) {
    setText(toText(day));
    setSubmitError(null);
    onChange(toIso(day));
    setOpen(false);
  }

  function clear() {
    setText("");
    setSubmitError(null);
    onChange("");
    setOpen(false);
  }

  const today = new Date();

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className="df">
        <Popover.Anchor asChild>
          <div className="df-box">
            <input
              id={id}
              type="text"
              inputMode="numeric"
              autoComplete="bday"
              placeholder="jj/mm/aaaa"
              maxLength={10}
              value={text}
              onChange={(event) => typed(event.target.value)}
              onBlur={() => setTouched(true)}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${id}-error` : undefined}
            />
            <Popover.Trigger asChild>
              <button type="button" className="df-btn" aria-label="Choisir la date dans le calendrier">
                <CalendarIcon className="size-5" aria-hidden="true" />
              </button>
            </Popover.Trigger>
          </div>
        </Popover.Anchor>

        {error ? (
          <p id={`${id}-error`} role="alert" className="df-error">
            <Warning className="size-4" aria-hidden="true" />
            {error}
          </p>
        ) : null}

        <Popover.Portal>
          <Popover.Content className="df-pop" align="start" sideOffset={8} collisionPadding={12} aria-label="Calendrier">
            <DayPicker
              mode="single"
              required
              locale={fr}
              captionLayout="dropdown"
              startMonth={new Date(MIN_YEAR, 0)}
              endMonth={today}
              defaultMonth={selected ?? new Date(today.getFullYear() - 30, 0)}
              selected={selected}
              onSelect={(day) => day && pick(day)}
              disabled={{ after: today }}
              showOutsideDays
              labels={{
                labelMonthDropdown: () => "Mois",
                labelYearDropdown: () => "Année",
                labelPrevious: () => "Mois précédent",
                labelNext: () => "Mois suivant",
              }}
            />
            {text ? (
              <div className="df-foot">
                <button type="button" onClick={clear}>Effacer la date</button>
              </div>
            ) : null}
          </Popover.Content>
        </Popover.Portal>
      </div>
    </Popover.Root>
  );
});
