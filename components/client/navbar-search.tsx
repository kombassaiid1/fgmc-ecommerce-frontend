/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  PiArrowRightBold as ArrowRight,
  PiArrowUpLeftBold as ArrowUpLeft,
  PiCameraBold as Camera,
  PiCheckBold as Check,
  PiClockCounterClockwiseBold as Clock,
  PiMagnifyingGlassBold as SearchIcon,
  PiPackageDuotone as Package,
  PiShoppingCartSimpleBold as Cart,
  PiSpinnerGapBold as Spinner,
  PiXBold as X,
} from "react-icons/pi";
import { cartToast } from "@/components/shared/cart-toast";

import {
  buildProductHref,
  formatEur,
  isSoldOut,
  parsePrice,
  pickProductCategory,
  rateToFraction,
  type ProductCardProduct,
} from "@/components/product-card";
import { getImageUrl } from "@/lib/api";
import { searchProductsByPhoto, suggestProducts } from "@/lib/api/products";
import { resolveSpecificPrice } from "@/lib/specific-pricing";
import { cartItemKey, useCartStore } from "@/lib/stores/cart-store";
import { cn } from "@/lib/utils";

/* Couleurs de la boutique, réunies ici : le reste du composant ne cite que ces variables. */
const TOKENS = {
  "--ink": "#0f1f45",
  "--muted": "#56678a",
  "--faint": "#8a97b3",
  "--line": "#e3e9f4",
  "--surface": "#f5f7fc",
  "--brand": "#153675",
  "--sale": "#c71b29",
} as CSSProperties;

const RECENT_KEY = "fgmc:recent-searches";
/** Largeur maximale du panneau, et largeur à partir de laquelle il passe sur deux colonnes. */
const PANEL_MAX = 880;
const TWO_COLUMNS = 700;

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--brand)";
const MOTION = "transition-colors duration-200 motion-reduce:transition-none";
const HEADING = "text-xs font-semibold uppercase tracking-[0.16em] text-(--muted)";

const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Les titres de catégorie tout en majuscules sont adoucis. */
const soften = (text: string) => (text === text.toUpperCase() ? text.charAt(0) + text.slice(1).toLowerCase() : text);

function readRecent(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}

function writeRecent(list: string[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // Stockage refusé (navigation privée) : la recherche fonctionne sans historique.
  }
}

/** Met en évidence, dans un titre, les mots saisis. */
function Highlight({ text, term }: { text: string; term: string }) {
  const words = term.split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return text;
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text.split(pattern).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="bg-transparent font-semibold text-(--sale)">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

/** Une photo de téléphone est réduite avant l'envoi : plus rapide, et suffisant pour comparer. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? file), "image/jpeg", 0.88));
  } catch {
    // Format que le navigateur ne sait pas lire : le serveur essaiera.
    return file;
  }
}

/** Lignes grises pendant l'attente des produits. */
function Skeleton() {
  return (
    <ul aria-label="Recherche en cours" className="animate-pulse px-5 motion-reduce:animate-none">
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className="flex items-center gap-4 py-3">
          <span className="size-16 shrink-0 rounded-xl bg-(--surface)" />
          <span className="flex-1 space-y-2">
            <span className="block h-3 w-4/5 rounded bg-(--line)" />
            <span className="block h-3 w-1/3 rounded bg-(--surface)" />
          </span>
          <span className="h-4 w-16 rounded bg-(--line)" />
        </li>
      ))}
    </ul>
  );
}

type Panel = { left: number; width: number; maxHeight: number };

/** `onNavigate`: called when the visitor leaves for a result. */
export function NavbarSearch({ className, onNavigate }: { className?: string; onNavigate?: () => void }) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Tab n'accepte qu'une complétion à la fois : ensuite il quitte le champ comme d'habitude.
  const accepted = useRef(false);
  const [value, setValue] = useState("");
  const [debounced, setDebounced] = useState("");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Aperçu de la photo recherchée ; null = recherche par texte. */
  const [photo, setPhoto] = useState<string | null>(null);
  const byPhoto = useMutation({ mutationFn: async (file: File) => searchProductsByPhoto(await shrink(file)) });
  const term = value.trim();
  const open = panel !== null;

  /** Le panneau peut être plus large que le champ : il est centré dessus sans sortir de l'écran. */
  const measure = (): Panel => {
    const rect = rootRef.current!.getBoundingClientRect();
    const viewport = document.documentElement.clientWidth;
    const width = Math.min(PANEL_MAX, viewport - 24);
    const left = Math.min(Math.max(rect.left + rect.width / 2 - width / 2, 12), viewport - 12 - width);
    const maxHeight = Math.max(320, Math.min(640, window.innerHeight - rect.bottom - 24));
    return { left: left - rect.left, width, maxHeight };
  };

  const openPanel = () => {
    if (!open) setRecent(readRecent());
    setPanel(measure());
  };
  const close = () => setPanel(null);

  // Libère l'aperçu remplacé ou abandonné.
  useEffect(() => {
    if (!photo) return;
    return () => URL.revokeObjectURL(photo);
  }, [photo]);

  const searchPhoto = (file: File) => {
    setValue("");
    setPhoto(URL.createObjectURL(file));
    openPanel();
    byPhoto.mutate(file);
  };

  // Une requête après une courte pause, et non à chaque lettre.
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => setPanel(measure());
    const onOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setPanel(null);
    };
    window.addEventListener("resize", onResize);
    document.addEventListener("pointerdown", onOutside);
    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("pointerdown", onOutside);
    };
  }, [open]);

  const query = useQuery({
    queryKey: ["navbar-search-products", debounced],
    queryFn: ({ signal }) => suggestProducts(debounced, signal),
    enabled: debounced.length > 0,
    // Garde la liste affichée pendant la saisie au lieu de la vider à chaque requête.
    placeholderData: (previous) => previous,
  });

  const ready = term.length > 0 && debounced.length > 0 && query.data !== undefined;
  const products = (ready ? query.data!.data : []) as unknown as ProductCardProduct[];
  const total = ready ? query.data!.meta.total : 0;
  const categories = ready ? (query.data!.categories ?? []) : [];
  const completions = ready ? (query.data!.completions ?? []) : [];
  const loading = term.length > 0 && (query.isFetching || term !== debounced);
  // Seulement quand la réponse correspond bien à la saisie en cours.
  const correction = ready && !loading ? (query.data!.correction ?? null) : null;
  const searched = correction ?? term;
  const resultsHref = `/?${new URLSearchParams({ search: searched })}`;
  const wide = (panel?.width ?? 0) >= TWO_COLUMNS;

  // Texte grisé après la saisie : la première proposition qui la prolonge exactement.
  const completion = open && value ? completions.find((c) => c.length > value.length && fold(c).startsWith(fold(value))) : undefined;
  const ghost = completion?.slice(value.length) ?? "";

  const remember = (text: string) => {
    const next = [text, ...readRecent().filter((item) => fold(item) !== fold(text))].slice(0, 5);
    writeRecent(next);
    setRecent(next);
  };

  /** Après un clic sur un résultat : on garde la recherche en mémoire et on referme. */
  const leave = () => {
    if (term) remember(searched);
    setValue("");
    setPhoto(null);
    close();
    onNavigate?.();
  };

  const accept = (text: string) => {
    setPhoto(null);
    setValue(text);
    inputRef.current?.focus();
  };

  const submit = () => {
    if (!term) {
      inputRef.current?.focus();
      return;
    }
    router.push(resultsHref);
    leave();
    inputRef.current?.blur();
  };

  /** Flèches haut et bas : passe d'un élément du panneau au suivant. */
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      inputRef.current?.focus();
      close();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    if (!open) return openPanel();
    const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>("[data-nav]") ?? []);
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? index + 1 : index - 1;
    if (next < 0) inputRef.current?.focus();
    else items[Math.min(next, items.length - 1)].focus();
  };

  const showRecent = !photo && !term && recent.length > 0;
  const visible = open && (photo !== null || showRecent || (term.length > 0 && (ready || loading || query.isError)));

  const suggestions = (
    <>
      {completions.length ? (
        <section>
          <h2 className={cn(HEADING, "px-5 pb-2 pt-4")}>Suggestions</h2>
          <ul className={wide ? "px-2" : "flex flex-wrap gap-2 px-5"}>
            {completions.map((text) => (
              <li key={text}>
                <button
                  type="button"
                  data-nav
                  onClick={() => accept(text)}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 text-left text-base",
                    MOTION,
                    FOCUS,
                    wide ? "w-full rounded-lg px-3 hover:bg-white focus-visible:bg-white" : "rounded-full border border-(--line) bg-(--surface) px-4 text-sm",
                  )}>
                  {wide ? <SearchIcon className="size-4 shrink-0 text-(--faint)" aria-hidden="true" /> : null}
                  <span className="min-w-0 flex-1 truncate">
                    {fold(text).startsWith(fold(term)) ? (
                      <>
                        <span className="text-(--muted)">{text.slice(0, term.length)}</span>
                        <span className="font-semibold">{text.slice(term.length)}</span>
                      </>
                    ) : (
                      text
                    )}
                  </span>
                  {wide ? <ArrowUpLeft className="size-4 shrink-0 text-(--faint)" aria-hidden="true" /> : null}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {categories.length ? (
        <section>
          <h2 className={cn(HEADING, "px-5 pb-2 pt-4")}>Rayons</h2>
          <ul className="px-2">
            {categories.map((category) => (
              <li key={category.slug}>
                <Link
                  data-nav
                  href={`/${category.slug}?${new URLSearchParams({ q: searched })}`}
                  onClick={leave}
                  className={cn("group flex min-h-12 items-center gap-3 rounded-lg px-3 py-1.5", MOTION, FOCUS, wide ? "hover:bg-white focus-visible:bg-white" : "hover:bg-(--surface)")}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{soften(category.title)}</span>
                    {category.parent ? <span className="block truncate text-xs text-(--muted)">{soften(category.parent)}</span> : null}
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-(--faint) group-hover:text-(--sale)" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );

  const results = (
    <section aria-busy={loading}>
      <h2 className={cn(HEADING, "px-5 pb-1 pt-4")}>Produits</h2>
      {query.isError && !loading ? (
        <p className="px-5 py-10 text-center text-sm text-(--sale)" role="alert">
          La recherche est indisponible. Réessayez dans un instant.
        </p>
      ) : !ready ? (
        <Skeleton />
      ) : products.length === 0 ? (
        <div className="px-5 py-10 text-center" role="status">
          <p className="text-base font-medium">Aucun résultat pour « {term} »</p>
          <p className="mt-1 text-sm text-(--muted)">Essayez une marque, un modèle ou une référence.</p>
        </div>
      ) : (
        <ul className="px-2 pb-2">
          {products.map((product) => (
            <SuggestionRow key={product.id} product={product} term={correction ?? debounced} compact={!wide} onNavigate={leave} />
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div
      ref={rootRef}
      style={TOKENS}
      className={cn("relative w-full min-w-0 text-(--ink)", open && "z-[10001]", className)}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
      }}>
      {visible ? <div aria-hidden="true" onPointerDown={close} className="fixed inset-0 bg-(--ink)/45 duration-200 animate-in fade-in-0 motion-reduce:animate-none" /> : null}

      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className={cn(
          "relative flex h-14 items-center gap-1 rounded-full border bg-white pl-5 pr-1.5 shadow-sm transition-shadow duration-200 motion-reduce:transition-none",
          open ? "border-(--brand) shadow-lg ring-4 ring-(--brand)/15" : "border-(--line) hover:shadow-md",
        )}>
        <SearchIcon className="size-5 shrink-0 text-(--brand)" aria-hidden="true" />
        <div className="relative h-full min-w-0 flex-1">
          {ghost ? (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre px-2 text-base">
              <span className="invisible">{value}</span>
              <span className="text-(--faint)">{ghost}</span>
            </div>
          ) : null}
          <input
            ref={inputRef}
            type="search"
            value={value}
            onChange={(event) => {
              accepted.current = false;
              setPhoto(null);
              setValue(event.target.value);
              openPanel();
            }}
            onFocus={openPanel}
            onClick={openPanel}
            onKeyDown={(event) => {
              const atEnd = event.currentTarget.selectionStart === value.length;
              const tab = event.key === "Tab" && !event.shiftKey && !accepted.current;
              if (ghost && (tab || (event.key === "ArrowRight" && atEnd))) {
                event.preventDefault();
                accepted.current = true;
                setValue(value + ghost);
              }
            }}
            placeholder="Machine, marque, référence…"
            aria-label="Rechercher un produit"
            autoComplete="off"
            enterKeyHint="search"
            className="relative h-full w-full bg-transparent px-2 text-base outline-none placeholder:text-(--muted) [&::-webkit-search-cancel-button]:hidden"
          />
        </div>
        {loading ? <Spinner className="size-4 shrink-0 animate-spin text-(--muted) motion-reduce:animate-none" aria-hidden="true" /> : null}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Vidé pour que la même photo puisse être choisie à nouveau.
            event.target.value = "";
            if (file) searchPhoto(file);
          }}
        />
        <button
          type="button"
          aria-label="Rechercher par photo"
          title="Rechercher par photo"
          onClick={() => fileRef.current?.click()}
          className={cn("grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-(--brand) hover:bg-(--surface)", MOTION, FOCUS)}>
          <Camera className="size-5" aria-hidden="true" />
        </button>
        {value ? (
          <button
            type="button"
            aria-label="Effacer la recherche"
            onClick={() => {
              setValue("");
              inputRef.current?.focus();
            }}
            className={cn("grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-(--muted) hover:bg-(--surface) hover:text-(--ink)", MOTION, FOCUS)}>
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : null}
        <button
          type="submit"
          aria-label="Lancer la recherche"
          className={cn("grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-(--brand) text-white hover:bg-(--ink) active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand)", MOTION)}>
          <ArrowRight className="size-5" aria-hidden="true" />
        </button>
      </form>

      {visible && panel ? (
        <div
          ref={panelRef}
          style={panel}
          className="absolute top-full mt-3 flex flex-col overflow-hidden rounded-3xl border border-(--line) bg-white shadow-2xl duration-200 ease-out animate-in fade-in-0 slide-in-from-top-2 motion-reduce:animate-none">
          {photo ? (
            <>
              <div className="flex items-center gap-3 border-b border-(--line) px-5 py-3">
                <img src={photo} alt="Votre photo" className="size-14 shrink-0 rounded-xl border border-(--line) object-cover" />
                <div className="min-w-0 flex-1">
                  <h2 className={HEADING}>Produits ressemblants</h2>
                  <p className="text-sm text-(--muted)">{byPhoto.isPending ? "Analyse de votre photo…" : "Du plus ressemblant au moins ressemblant"}</p>
                </div>
                <button
                  type="button"
                  aria-label="Fermer la recherche par photo"
                  onClick={() => {
                    setPhoto(null);
                    inputRef.current?.focus();
                  }}
                  className={cn("grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-(--muted) hover:bg-(--surface) hover:text-(--ink)", MOTION, FOCUS)}>
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2" aria-busy={byPhoto.isPending}>
                {byPhoto.isPending ? (
                  <Skeleton />
                ) : byPhoto.isError ? (
                  <p className="px-5 py-10 text-center text-sm text-(--sale)" role="alert">
                    {byPhoto.error.message}
                  </p>
                ) : byPhoto.data?.data.length ? (
                  <ul className="px-2">
                    {(byPhoto.data.data as unknown as ProductCardProduct[]).map((product) => (
                      <SuggestionRow key={product.id} product={product} term="" compact={!wide} onNavigate={leave} />
                    ))}
                  </ul>
                ) : (
                  <p className="px-5 py-10 text-center text-sm text-(--muted)" role="status">
                    Aucun produit ressemblant pour le moment.
                  </p>
                )}
              </div>
            </>
          ) : showRecent ? (
            <section className="overflow-y-auto p-2">
              <div className="flex items-center justify-between px-3">
                <h2 className={HEADING}>Recherches récentes</h2>
                <button
                  type="button"
                  onClick={() => {
                    writeRecent([]);
                    setRecent([]);
                    inputRef.current?.focus();
                  }}
                  className={cn("min-h-11 cursor-pointer rounded-lg px-2 text-sm text-(--muted) hover:text-(--sale)", MOTION, FOCUS)}>
                  Effacer
                </button>
              </div>
              <ul>
                {recent.map((text) => (
                  <li key={text}>
                    <button type="button" data-nav onClick={() => accept(text)} className={cn("flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left hover:bg-(--surface)", MOTION, FOCUS)}>
                      <Clock className="size-4 shrink-0 text-(--faint)" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{text}</span>
                      <ArrowUpLeft className="size-4 shrink-0 text-(--faint)" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <>
              {correction ? (
                <p className="flex flex-wrap items-center gap-x-2 border-b border-(--line) px-5 py-1 text-sm" role="status">
                  <span className="text-(--muted)">Résultats pour</span>
                  <button
                    type="button"
                    data-nav
                    onClick={() => accept(correction)}
                    className={cn("min-h-11 cursor-pointer rounded-lg px-1 text-base font-semibold text-(--sale) underline underline-offset-4", FOCUS)}>
                    {correction}
                  </button>
                  <span className="text-(--muted)">au lieu de « {term} »</span>
                </p>
              ) : null}
              {wide && (completions.length > 0 || categories.length > 0) ? (
                <div className="grid min-h-0 flex-1 grid-cols-[17rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
                  <div className="overflow-y-auto overscroll-contain border-r border-(--line) bg-(--surface) pb-3">{suggestions}</div>
                  <div className="overflow-y-auto overscroll-contain">{results}</div>
                </div>
              ) : (
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                  {suggestions}
                  {results}
                </div>
              )}

              {total > 0 ? (
                // La couture : le même point que les étiquettes de la boutique.
                <div className="flex items-center gap-4 border-t border-dashed border-(--faint)/50 p-3">
                  {wide ? (
                    <p className="flex-1 px-2 text-xs text-(--muted)">
                      <kbd className="font-sans font-semibold">↑ ↓</kbd> parcourir · <kbd className="font-sans font-semibold">Entrée</kbd> ouvrir ·{" "}
                      <kbd className="font-sans font-semibold">Tab</kbd> compléter · <kbd className="font-sans font-semibold">Échap</kbd> fermer
                    </p>
                  ) : null}
                  <Link
                    data-nav
                    href={resultsHref}
                    onClick={leave}
                    className={cn(
                      "flex min-h-12 items-center justify-center gap-2 rounded-full bg-(--brand) px-6 text-sm font-semibold text-white hover:bg-(--ink) focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--brand)",
                      MOTION,
                      !wide && "w-full",
                    )}>
                    Voir les {total.toLocaleString("fr-FR")} résultats
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      <p className="sr-only" role="status">
        {ready && !loading ? `${total} résultats` : ""}
      </p>
    </div>
  );
}

function SuggestionRow({
  product,
  term,
  compact,
  onNavigate,
}: {
  product: ProductCardProduct;
  term: string;
  /** Écran étroit : le prix passe sous le titre pour lui laisser la largeur. */
  compact: boolean;
  onNavigate: () => void;
}) {
  const key = cartItemKey(product.id, null);
  const quantity = useCartStore((state) => state.items[key]?.qty ?? 0);
  const addItem = useCartStore((state) => state.addItem);
  const setItemQty = useCartStore((state) => state.setItemQty);

  const category = pickProductCategory(product.categories, product.mainCategoryId);
  const href = buildProductHref(category.slug ?? undefined, product.slug);
  const image = product.images?.[0];
  // Une image absente du stockage laisse place à l'icône, pas à une image cassée.
  const [imageFailed, setImageFailed] = useState(false);
  // Mêmes prix et mêmes règles de stock que la carte produit.
  const vat = rateToFraction(product.taxRelation?.rate);
  const regularTtc = parsePrice(product.price) * (1 + vat);
  const priceTtc = resolveSpecificPrice(product.specificPrices, parsePrice(product.price), vat, Math.max(1, quantity)).saleTtc;
  const discounted = regularTtc > 0 && priceTtc < regularTtc;
  const hasOptions = Boolean(product.combinaisons?.some((c) => c.isActive !== false));
  const soldOut = !hasOptions && isSoldOut(product);
  const brand = product.brand?.title?.trim();

  const price = (
    <>
      {discounted ? <span className="text-xs text-(--muted) line-through">{formatEur(regularTtc)}</span> : null}
      <span className={cn("whitespace-nowrap text-base font-semibold", discounted && "text-(--sale)")}>{formatEur(priceTtc)}</span>
      <span className="text-[0.6875rem] text-(--muted)">TTC</span>
    </>
  );

  const add = () => {
    if (quantity > 0) {
      setItemQty(key, quantity + 1);
      cartToast({ title: "Panier mis à jour", detail: `${product.title} × ${quantity + 1}`, image: product.images?.[0] });
      return;
    }
    addItem(
      {
        productId: product.id,
        productSlug: product.slug,
        title: product.title,
        image: image ?? null,
        categorySlug: category.slug,
        variantId: null,
        price: String(priceTtc / (1 + vat)),
        taxRate: product.taxRelation?.rate ?? null,
      },
      1,
    );
    cartToast({ detail: product.title, image });
  };

  const cartClass = cn(
    "relative grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-(--line) bg-white text-(--brand) hover:border-(--brand) hover:bg-(--brand) hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-(--line) disabled:hover:bg-white disabled:hover:text-(--brand)",
    MOTION,
    FOCUS,
  );

  return (
    <li className={cn("group flex items-center gap-3 rounded-xl pr-3 hover:bg-(--surface) has-[a:focus-visible]:bg-(--surface)", MOTION)}>
      <Link data-nav href={href} onClick={onNavigate} className={cn("flex min-w-0 flex-1 items-center gap-4 rounded-xl py-2.5 pl-3", FOCUS)}>
        <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-(--line) bg-white">
          {image && !imageFailed ? (
            <img
              ref={(node) => {
                if (node?.complete && node.naturalWidth === 0) setImageFailed(true);
              }}
              onError={() => setImageFailed(true)}
              src={getImageUrl(image)}
              alt=""
              width={64}
              height={64}
              loading="lazy"
              className="size-full object-contain p-1 transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          ) : (
            <Package className="size-7 text-(--faint)" aria-hidden="true" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          {brand && fold(brand) !== "sans marque" ? <span className="block truncate text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-(--muted)">{brand}</span> : null}
          <span className="line-clamp-2 text-[0.9375rem] leading-snug">
            <Highlight text={product.title} term={term} />
          </span>
          {compact ? <span className="mt-1 flex flex-wrap items-baseline gap-x-1.5 leading-tight tabular-nums">{price}</span> : null}
          {soldOut ? <span className="block text-xs font-medium text-(--sale)">Indisponible</span> : null}
        </span>
        {compact ? null : <span className="flex shrink-0 flex-col items-end leading-tight tabular-nums">{price}</span>}
      </Link>
      {hasOptions ? (
        <Link href={href} onClick={onNavigate} aria-label={`Choisir les options de ${product.title}`} className={cartClass}>
          <Cart className="size-5" aria-hidden="true" />
        </Link>
      ) : (
        <button
          type="button"
          onClick={add}
          disabled={soldOut}
          aria-label={soldOut ? `${product.title} : indisponible` : `Ajouter ${product.title} au panier${quantity ? ` (${quantity} déjà)` : ""}`}
          className={cartClass}>
          {quantity > 0 ? <Check className="size-5" aria-hidden="true" /> : <Cart className="size-5" aria-hidden="true" />}
          {quantity > 0 ? (
            <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-(--sale) text-[0.6875rem] font-semibold text-white" aria-hidden="true">
              {quantity}
            </span>
          ) : null}
        </button>
      )}
    </li>
  );
}
