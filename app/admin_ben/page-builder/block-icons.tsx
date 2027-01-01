/*
 * A miniature drawing of every block, shown on its tile in the left panel so the
 * editor can pick by what it looks like rather than by name. 96 x 60 viewBox.
 * Fills come from classes in puck-theme.css: "k" ink, "s" soft, "a" accent,
 * "w" white, "o" accent outline.
 */

type Shape = [kind: "k" | "s" | "a" | "w" | "o", x: number, y: number, w: number, h: number, r?: number];

const row = (n: number, make: (i: number) => Shape[]) => Array.from({ length: n }, (_, i) => make(i)).flat();

const ART: Record<string, Shape[]> = {
  Heading: [["k", 14, 18, 60, 8, 3], ["k", 14, 30, 42, 8, 3], ["a", 14, 44, 18, 3, 1.5]],
  Text: row(5, (i) => [["s", 14, 13 + i * 8, i === 4 ? 40 : 68, 4, 2]]),
  Image: [["s", 14, 9, 68, 42, 5], ["a", 24, 17, 9, 9, 4.5], ["k", 28, 36, 22, 15, 3], ["k", 46, 28, 28, 23, 3]],
  Faq: row(3, (i) => [["s", 12, 9 + i * 15, 72, 11, 3], ["k", 17, 13 + i * 15, 34, 3, 1.5], ["a", 74, 12 + i * 15, 5, 5, 2.5]]),
  Spacer: [["k", 16, 12, 64, 5, 2.5], ["k", 16, 43, 64, 5, 2.5], ["a", 47, 22, 2, 16, 1], ["a", 44, 22, 8, 2, 1], ["a", 44, 36, 8, 2, 1]],
  ContactForm: [["s", 18, 7, 60, 10, 3], ["s", 18, 20, 60, 10, 3], ["s", 18, 33, 60, 12, 3], ["a", 18, 48, 28, 7, 3.5]],
  ContactInfo: row(3, (i) => [["a", 16, 10 + i * 15, 10, 10, 5], ["k", 32, 12 + i * 15, 30, 3, 1.5], ["s", 32, 17 + i * 15, 44, 3, 1.5]]),
  Map: [["s", 10, 7, 76, 46, 5], ["w", 10, 28, 76, 3], ["w", 34, 7, 3, 46], ["w", 64, 7, 3, 46], ["a", 45, 17, 12, 12, 6], ["a", 49.5, 27, 3, 8, 1.5]],
  Hours: row(4, (i) => [["k", 16, 11 + i * 11, 22, 4, 2], [i === 3 ? "a" : "s", 56, 11 + i * 11, 24, 4, 2]]),
  Hero: [["s", 6, 6, 84, 48, 5], ["k", 14, 19, 38, 6, 2], ["k", 14, 28, 28, 6, 2], ["a", 14, 40, 20, 7, 3.5], ["w", 58, 14, 24, 32, 4]],
  DailyOffers: [["k", 8, 8, 30, 5, 2], ["a", 66, 7, 22, 7, 3.5], ...row(3, (i) => [["s", 8 + i * 28, 20, 24, 32, 4], ["a", 11 + i * 28, 44, 12, 4, 2]])],
  FeaturedProducts: row(4, (i) => [["s", 7 + i * 22, 14, 18, 22, 4], ["k", 7 + i * 22, 40, 16, 3, 1.5], ["a", 7 + i * 22, 45, 9, 3, 1.5]]),
  ProductShowcase: [["s", 8, 8, 44, 44, 5], ["k", 58, 14, 30, 5, 2], ["s", 58, 23, 30, 3, 1.5], ["s", 58, 29, 24, 3, 1.5], ["a", 58, 39, 22, 8, 4]],
  ImageMosaic: [["s", 8, 8, 40, 44, 5], ["k", 52, 8, 36, 20, 5], ["a", 52, 32, 16, 20, 5], ["s", 72, 32, 16, 20, 5]],
  BrandsShowcase: row(3, (i) => [["s", 8 + i * 28, 20, 24, 20, 5], ["k", 14 + i * 28, 28, 12, 4, 2]]),
  CategorySlider: [...row(4, (i) => [[i === 1 ? "a" : "s", 7 + i * 22, 16, 18, 18, 9], ["k", 9 + i * 22, 40, 14, 3, 1.5]]), ["a", 40, 50, 8, 3, 1.5], ["s", 50, 50, 6, 3, 1.5]],
  Container: [["o", 8, 8, 80, 44, 6], ["s", 16, 16, 64, 12, 3], ["s", 16, 32, 64, 12, 3]],
  Grid: row(3, (i) => [["o", 8 + i * 28, 10, 24, 40, 5], ["s", 13 + i * 28, 16, 14, 14, 3], ["k", 13 + i * 28, 36, 14, 3, 1.5]]),
  Button: [["a", 23, 20, 50, 20, 10], ["w", 35, 28.5, 26, 3, 1.5]],
  Input: [["k", 14, 16, 22, 4, 2], ["o", 14, 26, 68, 18, 5], ["s", 20, 33, 30, 4, 2]],
};

const FALLBACK: Shape[] = [["s", 24, 12, 48, 36, 6]];

/** One line saying what each block is for. */
export const BLOCK_HINTS: Record<string, string> = {
  Heading: "Un titre de section",
  Text: "Un paragraphe de texte",
  Image: "Une photo ou une illustration",
  Faq: "Questions et réponses dépliables",
  Spacer: "De l’air entre deux blocs",
  ContactForm: "Vos visiteurs vous écrivent",
  ContactInfo: "Téléphone, e-mail et adresse",
  Map: "Une carte pour venir à la boutique",
  Hours: "Vos horaires d’ouverture",
  Hero: "La grande bannière en haut de page",
  DailyOffers: "Les promotions du moment",
  FeaturedProducts: "Une sélection de produits",
  ProductShowcase: "Un produit mis en avant",
  ImageMosaic: "Plusieurs images assemblées",
  BrandsShowcase: "Les marques que vous vendez",
  CategorySlider: "Vos catégories à faire défiler",
  Container: "Regroupe des blocs ensemble",
  Grid: "Place des blocs en colonnes",
  Button: "Un bouton qui mène quelque part",
  Input: "Un champ à remplir",
};

export function BlockThumb({ name, className }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 96 60" className={`pb-art ${className ?? ""}`} aria-hidden="true">
      {(ART[name] ?? FALLBACK).map(([kind, x, y, width, height, rx], i) => (
        <rect key={i} className={`pb-art-${kind}`} x={x} y={y} width={width} height={height} rx={rx} />
      ))}
    </svg>
  );
}
