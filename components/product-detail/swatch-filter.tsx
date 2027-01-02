"use client";

import { useEffect, useMemo, useState } from "react";
import { PiMagnifyingGlassBold as Search, PiMinusBold as Minus, PiPlusBold as Plus, PiShoppingCartSimpleDuotone as Cart } from "react-icons/pi";
import { cartToast } from "@/components/shared/cart-toast";

import { OptimizedImage } from "@/components/shared/optimized-image";
import { apiFetch, getImageUrl } from "@/lib/api";
import { acceptsBackorders, isBlockedStatus, isOnOrderStatus, isUnavailableStatus, stockStatusLabel } from "@/lib/stock-status";
import { useCartStore } from "@/lib/stores/cart-store";
import { cn } from "@/lib/utils";

import "./swatch-filter.css";

type SwatchTerm = { id: string; name: string; slug: string; swatchColor: string | null; swatchImage: string | null };
type SwatchAttribute = { id: string; name: string; terms: SwatchTerm[] };
type SwatchProduct = {
  id: string;
  title: string;
  slug: string;
  image: string | null;
  ref: string | null;
  qty: string | null;
  stockStatus: string | null;
  allowBackorders?: string | null;
  price: string;
  taxRate: number | null;
  termIds: string[];
};
type SwatchFilterData =
  | { enabled: false }
  | { enabled: true; group: SwatchAttribute | null; color: SwatchAttribute | null; products: SwatchProduct[] };

/** Stock of a product as a whole number, or null when the shop does not track it. */
function stockOf(product: SwatchProduct): number | null {
  if (isBlockedStatus(product.stockStatus)) return 0;
  if (isOnOrderStatus(product.stockStatus) || acceptsBackorders(product.allowBackorders) || product.qty == null) return null;
  const n = parseInt(String(product.qty).replace(/[^0-9-]/g, ""), 10);
  return Number.isFinite(n) ? Math.max(0, n) : null;
}

function parsePrice(value: string): number {
  const n = parseFloat(String(value).replace(/[^0-9.,-]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

type Props = {
  /** Category of the page: the picker is on when this category, or one above it, switched it on. */
  categorySlug: string;
  /** The product being viewed: it is marked in the list. */
  currentProductId: string;
};

/**
 * The « nuancier » picker of a product page, turned on per category in the admin:
 * 1. pick a swatch group (a chart) and/or a colour family, 2. pick the colours (products) and their quantities.
 */
export function SwatchFilter({ categorySlug, currentProductId }: Props) {
  const [data, setData] = useState<SwatchFilterData | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [colorId, setColorId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const addItem = useCartStore((s) => s.addItem);

  useEffect(() => {
    let active = true;
    apiFetch<SwatchFilterData>(`/categories/swatch-filter?slug=${encodeURIComponent(categorySlug)}`)
      .then((result) => { if (active) setData(result); })
      .catch(() => { if (active) setData({ enabled: false }); });
    return () => { active = false; };
  }, [categorySlug]);

  const products = useMemo(() => (data?.enabled ? data.products : []), [data]);
  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return products.filter((product) => {
      if (groupId && !product.termIds.includes(groupId)) return false;
      if (colorId && !product.termIds.includes(colorId)) return false;
      if (needle && !`${product.title} ${product.ref ?? ""}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [products, groupId, colorId, search]);

  if (!data?.enabled || products.length === 0) return null;
  const { group, color } = data;

  const maxOf = (product: SwatchProduct) => stockOf(product) ?? 9999;
  const setQty = (product: SwatchProduct, next: number) =>
    setQuantities((prev) => ({ ...prev, [product.id]: Math.min(Math.max(0, Math.floor(next) || 0), maxOf(product)) }));

  const picked = products.filter((product) => (quantities[product.id] ?? 0) > 0);
  const pickedCount = picked.reduce((sum, product) => sum + (quantities[product.id] ?? 0), 0);
  const addPicked = () => {
    for (const product of picked) {
      addItem(
        {
          productId: product.id,
          productSlug: product.slug,
          title: product.title,
          image: product.image,
          categorySlug,
          variantId: null,
          variantLabel: null,
          price: String(parsePrice(product.price)),
          taxRate: product.taxRate,
        },
        quantities[product.id],
      );
    }
    cartToast({ detail: `${pickedCount} article${pickedCount > 1 ? "s" : ""}, ${picked.length} couleur${picked.length > 1 ? "s" : ""}`, image: picked[0]?.image });
    setQuantities({});
  };

  return (
    <section className="sw" aria-label="Choisir une couleur">
      <div className="sw-step sw-chart">
        <h2 className="sw-h">1. Sélectionnez un nuancier</h2>
        <p className="sw-sub">Choisissez si vous souhaitez rechercher votre couleur par {group ? group.name.toLowerCase() : "nuancier"} ou par {color ? color.name.toLowerCase() : "coloris"}</p>
        <div className={cn("sw-cols", group && color && "has-two")}>
          {group ? (
            <div className="sw-col">
              <h3 className="sw-col-h">Rechercher par {group.name.toLowerCase()}</h3>
              <ul className="sw-tiles">
                {group.terms.map((term) => (
                  <li key={term.id}>
                    <button type="button" className="sw-tile" aria-pressed={groupId === term.id} onClick={() => setGroupId((id) => (id === term.id ? null : term.id))}>
                      <span className={cn("sw-tile-img", !term.swatchImage && "is-dot")}>
                        {term.swatchImage ? (
                          <OptimizedImage src={getImageUrl(term.swatchImage)} alt="" fill sizes="80px" className="object-cover" />
                        ) : (
                          <span className="sw-tile-fallback" style={term.swatchColor ? { background: term.swatchColor } : undefined} />
                        )}
                      </span>
                      <span className="sw-tile-name">{term.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {color ? (
            <div className="sw-col">
              <h3 className="sw-col-h">Rechercher par {color.name.toLowerCase()}</h3>
              <ul className="sw-dots">
                {color.terms.map((term) => (
                  <li key={term.id}>
                    <button type="button" className="sw-dot" aria-pressed={colorId === term.id} onClick={() => setColorId((id) => (id === term.id ? null : term.id))}>
                      <span className="sw-dot-c" style={{ background: term.swatchColor ?? "#e2e6ee" }} />
                      <span className="sw-dot-name">{term.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>

      <div className="sw-step">
        <form className="sw-search" role="search" onSubmit={(event) => event.preventDefault()}>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Coloris" aria-label="Rechercher une couleur par nom ou référence" />
          <span aria-hidden="true"><Search className="size-4" /></span>
        </form>
        <h2 className="sw-h">2. Choisissez votre couleur</h2>
        <p className="sw-sub">Le stock affiché est le stock unitaire disponible</p>
        {(groupId || colorId) ? (
          <button type="button" className="sw-reset" onClick={() => { setGroupId(null); setColorId(null); }}>Effacer les filtres</button>
        ) : null}
        <p className="sw-count" role="status" aria-live="polite">{visible.length} couleur{visible.length > 1 ? "s" : ""}</p>

        {visible.length === 0 ? (
          <p className="sw-empty">Aucune couleur ne correspond à votre sélection.</p>
        ) : (
          <ul className="sw-grid">
            {visible.map((product) => {
              const stock = stockOf(product);
              const out = stock != null ? stock <= 0 : !acceptsBackorders(product.allowBackorders) && isUnavailableStatus(product.stockStatus);
              const qty = quantities[product.id] ?? 0;
              return (
                <li key={product.id} className={cn("sw-card", product.id === currentProductId && "is-current")}>
                  <div className="sw-card-img">
                    {product.image ? <OptimizedImage src={getImageUrl(product.image)} alt={product.title} fill sizes="160px" className="object-contain" /> : null}
                  </div>
                  <p className="sw-card-title">{product.title}</p>
                  <p className="sw-card-meta">
                    <span>Réf : {product.ref ?? "-"}</span>
                    <span className={out ? "is-out" : "is-in"}>
                      {out
                        ? isUnavailableStatus(product.stockStatus) ? stockStatusLabel(product.stockStatus) : "Rupture de stock"
                        : isOnOrderStatus(product.stockStatus) ? stockStatusLabel(product.stockStatus) : acceptsBackorders(product.allowBackorders) ? "Disponible sur commande" : stock == null ? "En stock" : `Quantité en stock : ${stock}`}
                    </span>
                  </p>
                  <div className="sw-qty" role="group" aria-label={`Quantité ${product.title}`}>
                    <span>Quantité :</span>
                    <button type="button" onClick={() => setQty(product, qty - 1)} disabled={out || qty <= 0} aria-label="Diminuer la quantité"><Minus className="size-3" aria-hidden="true" /></button>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={stock ?? undefined}
                      value={qty}
                      disabled={out}
                      onChange={(event) => setQty(product, Number(event.target.value))}
                      aria-label="Quantité"
                    />
                    <button type="button" onClick={() => setQty(product, qty + 1)} disabled={out || qty >= maxOf(product)} aria-label="Augmenter la quantité"><Plus className="size-3" aria-hidden="true" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="sw-bar">
          <button type="button" className="sw-add" disabled={pickedCount === 0} onClick={addPicked}>
            <Cart className="size-5" aria-hidden="true" />
            {pickedCount > 0 ? `Ajouter ${pickedCount} article${pickedCount > 1 ? "s" : ""} au panier` : "Choisissez des quantités"}
          </button>
        </div>
      </div>
    </section>
  );
}
