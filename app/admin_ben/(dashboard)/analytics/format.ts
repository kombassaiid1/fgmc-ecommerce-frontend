const regions = new Intl.DisplayNames(["fr"], { type: "region" });

export function countryName(code: string | null) {
  if (!code) return "Pays inconnu";
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

export const place = (visit: { city: string | null; country: string | null }) =>
  visit.city ? `${visit.city}, ${countryName(visit.country)}` : countryName(visit.country);

export const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
export const count = new Intl.NumberFormat("fr-FR");

export function duration(seconds: number) {
  const value = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(value / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
  return minutes ? `${minutes} min ${String(value % 60).padStart(2, "0")}` : `${value} s`;
}

const PAGE_NAMES: Record<string, string> = {
  "/": "Accueil", "/cart": "Panier", "/checkout": "Paiement", "/contact": "Contact", "/favoris": "Favoris", "/informations": "Aide & SAV",
};

export const pathLabel = (path: string) => {
  const clean = path.replace(/^\/fr(?=\/|$)/, "") || "/";
  try {
    return PAGE_NAMES[clean] ?? decodeURIComponent(clean);
  } catch {
    return clean;
  }
};

export const DEVICE_LABELS = { desktop: "Ordinateur", tablet: "Tablette", mobile: "Mobile" } as const;
