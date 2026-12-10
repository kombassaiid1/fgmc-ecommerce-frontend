const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const compactEuro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 1 });
const number = new Intl.NumberFormat("fr-FR");

export const formatEuro = (value: number) => euro.format(value);
export const formatCompactEuro = (value: number) => compactEuro.format(value);
export const formatNumber = (value: number) => number.format(value);

export const formatDateTime = (value: string) =>
  new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));

/** Bucket keys are local dates ("2026-12", "2026-12-10", "2026-12-10T14"). */
export function formatBucket(key: string, long = false) {
  const [datePart, hour] = key.split("T");
  if (hour !== undefined) return `${hour} h`;
  const [year, month, day] = datePart.split("-").map(Number);
  const date = new Date(year, month - 1, day || 1);
  const options: Intl.DateTimeFormatOptions = day
    ? { day: "numeric", month: long ? "long" : "short" }
    : { month: long ? "long" : "short", year: long ? "numeric" : "2-digit" };
  return new Intl.DateTimeFormat("fr-FR", options).format(date);
}
