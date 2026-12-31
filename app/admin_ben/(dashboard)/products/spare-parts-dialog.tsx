"use client";

import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";

import { getProductForAdmin, getProducts, type ProductListItem } from "@/lib/api/products";
import { Modal } from "./modal";

const PAGE_SIZE = 30;

/**
 * Chooses a list of products. Without `initialIds` it starts from the spare parts of `productId`.
 * `productId` itself is never offered.
 */
export function SparePartsDialog({
  title,
  productId,
  initialIds,
  saveLabel = "Enregistrer",
  categories,
  onClose,
  onSave,
}: {
  title: string;
  productId?: string | null;
  initialIds?: string[];
  saveLabel?: string;
  /** Categories in tree order. */
  categories: Array<{ id: string; title: string; depth: number }>;
  onClose: () => void;
  /** Resolves once saved; throws to keep the dialog open. */
  onSave: (ids: string[]) => Promise<void> | void;
}) {
  // The list the dialog opened with: it is edited here and handed back on save.
  const [startIds] = useState(initialIds);
  const [value, setValue] = useState<string[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [categoryId, setCategoryId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<ProductListItem[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const label = (item: { title: string; sku?: string }) => (item.sku ? `${item.title} (${item.sku})` : item.title);

  // The current list, then the name of each product in it.
  useEffect(() => {
    let active = true;
    const current = startIds
      ? Promise.resolve(startIds)
      : getProductForAdmin(productId ?? "").then((details) => details.sparePartIds ?? []);
    current
      .then(async (ids) => {
        if (!active) return;
        setValue(ids);
        const settled = await Promise.allSettled(ids.map((id) => getProductForAdmin(id)));
        if (!active) return;
        setNames((known) => ({
          ...known,
          ...Object.fromEntries(
            settled.map((entry, index) => [
              ids[index],
              entry.status === "fulfilled" ? label(entry.value) : "Produit introuvable",
            ]),
          ),
        }));
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Impossible de charger les produits choisis.");
      });
    return () => {
      active = false;
    };
  }, [productId, startIds]);

  useEffect(() => {
    let active = true;
    const timeout = setTimeout(async () => {
      setLoading(true);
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

  const selected = new Set(value ?? []);
  const selectable = results.filter((item) => item.id !== productId);
  const allShownSelected = selectable.length > 0 && selectable.every((item) => selected.has(item.id));

  const toggle = (id: string) =>
    setValue((current) =>
      current === null ? current : current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );

  const toggleShown = () => {
    const ids = selectable.map((item) => item.id);
    setValue((current) =>
      current === null
        ? current
        : allShownSelected
          ? current.filter((id) => !ids.includes(id))
          : Array.from(new Set([...current, ...ids])),
    );
  };

  const save = async () => {
    if (value === null) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(value);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "L'enregistrement a échoué.");
      setSaving(false);
    }
  };

  return (
    <Modal
      wide
      busy={saving}
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="pm-btn" disabled={saving} onClick={onClose}>
            Annuler
          </button>
          <button type="button" className="pm-btn is-primary" disabled={saving || value === null} onClick={() => void save()}>
            {saving ? <Loader2 className="pm-spin" aria-hidden="true" /> : null}
            {saveLabel}
          </button>
        </>
      }
    >
      {error ? (
        <p className="pm-alert" role="alert">
          {error}
        </p>
      ) : null}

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
          />
        </label>
      </div>

      <div className="pm-picker">
        <label className="pm-picker-row is-head">
          <input
            type="checkbox"
            className="pm-check"
            checked={allShownSelected}
            disabled={value === null || selectable.length === 0}
            onChange={toggleShown}
          />
          Tout sélectionner dans la liste affichée
          {loading ? <Loader2 className="pm-spin" aria-label="Chargement" /> : null}
        </label>
        <div className="pm-picker-list">
          {selectable.map((item) => (
            <label key={item.id} className="pm-picker-row">
              <input
                type="checkbox"
                className="pm-check"
                checked={selected.has(item.id)}
                disabled={value === null}
                onChange={() => toggle(item.id)}
              />
              <span>
                {label(item)}
                {item.status === "DRAFT" ? <em> Brouillon</em> : null}
              </span>
            </label>
          ))}
          {!loading && selectable.length === 0 ? <p className="pm-muted">Aucun produit pour cette recherche.</p> : null}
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

      <p className="pm-picker-count">
        {value === null
          ? "Chargement de la sélection…"
          : `${value.length} produit${value.length > 1 ? "s" : ""} sélectionné${value.length > 1 ? "s" : ""}`}
      </p>
      {value?.length ? (
        <ul className="pm-chips">
          {value.map((id) => (
            <li key={id}>
              {names[id] ?? "Chargement…"}
              <button type="button" aria-label={`Retirer ${names[id] ?? "ce produit"}`} onClick={() => toggle(id)}>
                <X aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Modal>
  );
}
