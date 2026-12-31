"use client";

import { useEffect, useState } from "react";
import { LoaderCircle, X } from "lucide-react";

import { getProductForAdmin, getProducts, type ProductListItem } from "@/lib/api/products";

const PAGE_SIZE = 30;

type Props = {
  title: string;
  helpText: string;
  value: string[];
  onChange: (ids: string[]) => void;
  /** Product being edited: never offered in its own list. */
  excludeId?: string | null;
  /** Categories in tree order, to filter the list. */
  categories: Array<{ id: string; title: string; depth: number }>;
};

const label = (item: { title: string; sku?: string }) => (item.sku ? `${item.title} (${item.sku})` : item.title);

/** A whole tab that chooses products: the catalogue on the left, what is chosen on the right. */
export function ProductPicker({ title, helpText, value, onChange, excludeId, categories }: Props) {
  const [names, setNames] = useState<Record<string, string>>({});
  const [categoryId, setCategoryId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<ProductListItem[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timeout = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await getProducts({
          page,
          limit: PAGE_SIZE,
          search: search.trim() || undefined,
          categoryId: categoryId || undefined,
          includeDescendants: Boolean(categoryId),
        });
        if (!active) return;
        setResults(response.data);
        setTotalPages(Math.max(1, response.meta.totalPages));
        setNames((current) => ({ ...current, ...Object.fromEntries(response.data.map((item) => [item.id, label(item)])) }));
      } catch (loadError) {
        if (!active) return;
        setResults([]);
        setError(loadError instanceof Error ? loadError.message : "Impossible de charger les produits.");
      } finally {
        if (active) setLoading(false);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [categoryId, search, page]);

  // Names of the chosen products that no result page has shown.
  useEffect(() => {
    const missing = value.filter((id) => !(id in names));
    if (missing.length === 0) return;
    let active = true;
    void Promise.allSettled(missing.map((id) => getProductForAdmin(id))).then((settled) => {
      if (!active) return;
      setNames((current) => {
        const next = { ...current };
        settled.forEach((entry, index) => {
          next[missing[index]] = entry.status === "fulfilled" ? label(entry.value) : "Produit introuvable";
        });
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, [value, names]);

  const selected = new Set(value);
  const selectable = results.filter((item) => item.id !== excludeId);
  const allShownSelected = selectable.length > 0 && selectable.every((item) => selected.has(item.id));
  const remove = (id: string) => onChange(value.filter((other) => other !== id));

  const toggleShown = () => {
    const ids = selectable.map((item) => item.id);
    onChange(allShownSelected ? value.filter((id) => !ids.includes(id)) : [...value, ...ids.filter((id) => !selected.has(id))]);
  };

  return (
    <div className="pe-grid">
      <section className="pe-card pe-pick">
        <h2>{title}</h2>
        <p className="pm-muted">{helpText}</p>
        {error ? <p className="pm-alert" role="alert">{error}</p> : null}

        <div className="pm-picker-filters">
          <label className="pm-field">
            <span>Catégorie</span>
            <select
              className="pm-input"
              value={categoryId}
              onChange={(event) => {
                setCategoryId(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Toutes les catégories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {`${"— ".repeat(category.depth)}${category.title}`}
                </option>
              ))}
            </select>
          </label>
          <label className="pm-field">
            <span>Rechercher un produit</span>
            <input
              type="search"
              className="pm-input"
              placeholder="Nom ou référence"
              autoComplete="off"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              // Never submit the product form from here.
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
            />
          </label>
        </div>

        <div className="pm-picker">
          <label className="pm-picker-row is-head">
            <input type="checkbox" className="pm-check" checked={allShownSelected} disabled={selectable.length === 0} onChange={toggleShown} />
            Tout sélectionner dans la liste affichée
            {loading ? <LoaderCircle className="pm-spin" aria-label="Chargement" /> : null}
          </label>
          <div className="pm-picker-list">
            {selectable.map((item) => (
              <label key={item.id} className="pm-picker-row">
                <input
                  type="checkbox"
                  className="pm-check"
                  checked={selected.has(item.id)}
                  onChange={(event) => (event.target.checked ? onChange([...value, item.id]) : remove(item.id))}
                />
                <span>
                  {label(item)}
                  {item.status === "DRAFT" ? <em> Brouillon</em> : null}
                </span>
              </label>
            ))}
            {!loading && !error && selectable.length === 0 ? <p className="pm-muted">Aucun produit pour cette recherche.</p> : null}
          </div>
          {totalPages > 1 ? (
            <div className="pm-picker-pages">
              <button type="button" className="pm-btn" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
                Précédent
              </button>
              <span className="pm-muted">
                Page {page} sur {totalPages}
              </span>
              <button type="button" className="pm-btn" disabled={page >= totalPages || loading} onClick={() => setPage(page + 1)}>
                Suivant
              </button>
            </div>
          ) : null}
        </div>
      </section>

      <section className="pe-card pe-chosen" aria-label="Produits choisis">
        <div className="pe-card-head">
          <h2>Choisis</h2>
          <span className={value.length ? "pe-count is-on" : "pe-count"} role="status">{value.length}</span>
        </div>
        {value.length ? (
          <ul>
            {value.map((id) => (
              <li key={id}>
                <span>{names[id] ?? "Chargement…"}</span>
                <button type="button" className="pm-icon-btn" aria-label={`Retirer ${names[id] ?? "ce produit"}`} onClick={() => remove(id)}>
                  <X aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pm-muted">Cochez des produits dans la liste.</p>
        )}
      </section>
    </div>
  );
}
