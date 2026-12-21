/** Pure helpers behind the date and time picker. Values are `YYYY-MM-DDTHH:mm`, the same as a datetime-local field. */

export type LocalParts = { year: number; month: number; day: number; hour: number; minute: number };

const two = (value: number) => String(value).padStart(2, "0");

/** `2026-12-21T14:30` → its parts; null when it is empty or not a real date. */
export function parseLocal(value: string): LocalParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const check = new Date(year, month - 1, day, hour, minute);
  if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day || hour > 23 || minute > 59) return null;
  return { year, month, day, hour, minute };
}

export function formatLocal(parts: LocalParts): string {
  return `${parts.year}-${two(parts.month)}-${two(parts.day)}T${two(parts.hour)}:${two(parts.minute)}`;
}

/** The 42 days of a month's calendar, weeks starting on Monday, with the days of the next and previous months around. */
export function monthGrid(year: number, month: number): Array<{ year: number; month: number; day: number; outside: boolean }> {
  const first = new Date(year, month - 1, 1);
  const lead = (first.getDay() + 6) % 7; // Monday = 0
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(year, month - 1, 1 - lead + index);
    return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(), outside: date.getMonth() !== month - 1 };
  });
}

/** Compares two days (not the time): negative when `a` is before `b`. */
export const compareDays = (a: Pick<LocalParts, "year" | "month" | "day">, b: Pick<LocalParts, "year" | "month" | "day">) =>
  a.year - b.year || a.month - b.month || a.day - b.day;

export function addDays(base: Date, days: number): Pick<LocalParts, "year" | "month" | "day"> {
  const date = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

export function endOfMonth(base: Date): Pick<LocalParts, "year" | "month" | "day"> {
  const date = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

/** "lundi 21 décembre 2026 à 14:30", for the button. */
export function describeLocal(parts: LocalParts): string {
  const date = new Date(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  const day = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(date);
  return `${day} à ${two(parts.hour)}:${two(parts.minute)}`;
}
