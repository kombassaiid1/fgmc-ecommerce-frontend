"use client";

import type { Dispatch, SetStateAction } from "react";
import { Image as ImageIcon, Layers, Pencil, Star, Trash2 } from "lucide-react";

import { getImageUrl } from "@/lib/api";
import { STOCK_STATUS_OPTIONS } from "@/lib/stock-status";

export type DraftVariantOption = {
  attributeId: string;
  attributeName: string;
  termId: string;
  termName: string;
};

export type DraftVariant = {
  id: string;
  sku: string;
  impactPrice: string;
  price: string;
  qty: string;
  stockStatus: string;
  image: string;
  isActive: boolean;
  options: DraftVariantOption[];
};

type AttributeChoice = {
  attribute: { id: string; name: string; terms?: Array<{ id: string; name: string }> };
  /** The values that match the search. */
  terms: Array<{ id: string; name: string }>;
};

const euros = (value: string) => {
  const parsed = Number(value || "0");
  return (Number.isFinite(parsed) ? parsed : 0).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
};

const nameOf = (variant: DraftVariant) => variant.options.map((option) => `${option.attributeName} : ${option.termName}`).join(", ");

/** « Combinaisons » : the models on the left, the values they are made from on the right. */
export function CombinationsTab({
  variants,
  onVariants,
  selectedIds,
  onSelectedIds,
  expandedIds,
  onExpandedIds,
  defaultId,
  onDefaultId,
  basePrice,
  fallbackImage,
  hasAttributes,
  choices,
  selectedTerms,
  onSelectedTerms,
  search,
  onSearch,
  onGenerate,
}: {
  variants: DraftVariant[];
  onVariants: Dispatch<SetStateAction<DraftVariant[]>>;
  selectedIds: Set<string>;
  onSelectedIds: Dispatch<SetStateAction<Set<string>>>;
  expandedIds: Set<string>;
  onExpandedIds: Dispatch<SetStateAction<Set<string>>>;
  defaultId: string | null;
  onDefaultId: Dispatch<SetStateAction<string | null>>;
  /** Price without tax of the product: each combination adds its impact to it. */
  basePrice: number;
  fallbackImage: string;
  hasAttributes: boolean;
  choices: AttributeChoice[];
  selectedTerms: Record<string, string[]>;
  onSelectedTerms: Dispatch<SetStateAction<Record<string, string[]>>>;
  search: string;
  onSearch: (value: string) => void;
  onGenerate: () => void;
}) {
  const update = (id: string, change: Partial<DraftVariant>) =>
    onVariants((current) => current.map((variant) => (variant.id === id ? { ...variant, ...change } : variant)));

  const toggled = (current: Set<string>, id: string) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  };

  const remove = (ids: Set<string>) => {
    const without = (current: Set<string>) => new Set([...current].filter((id) => !ids.has(id)));
    onVariants((current) => current.filter((variant) => !ids.has(variant.id)));
    onSelectedIds(without);
    onExpandedIds(without);
    onDefaultId((current) => (current && ids.has(current) ? null : current));
  };

  const setActive = (isActive: boolean) =>
    onVariants((current) => current.map((variant) => (selectedIds.has(variant.id) ? { ...variant, isActive } : variant)));

  const allSelected = variants.length > 0 && selectedIds.size === variants.length;
  const counts = Object.values(selectedTerms).map((ids) => ids.length).filter(Boolean);
  const total = counts.length ? counts.reduce((product, count) => product * count, 1) : 0;

  const generate = () => {
    if (variants.length && !window.confirm(`Remplacer les ${variants.length} combinaisons actuelles ? Leurs SKU, prix et quantités seront perdus.`)) return;
    onGenerate();
  };

  return (
    <div className="pe-grid">
      <div className="pe-column">
        <section className="pe-card">
          <div className="pe-card-head">
            <h2>{variants.length ? `${variants.length} combinaison${variants.length > 1 ? "s" : ""}` : "Combinaisons"}</h2>
            {variants.length ? (
              <button type="button" className="pm-link" onClick={() => window.confirm(`Supprimer les ${variants.length} combinaisons ?`) && remove(new Set(variants.map((variant) => variant.id)))}>
                Tout supprimer
              </button>
            ) : null}
          </div>

          {variants.length === 0 ? (
            <div className="pe-empty">
              <Layers aria-hidden="true" />
              <strong>Aucune combinaison</strong>
              <span className="pm-muted">Cochez des valeurs (taille, couleur…) puis cliquez sur « Générer ».</span>
            </div>
          ) : (
            <>
              <div className="pe-bulk">
                <label>
                  <input type="checkbox" className="pm-check" checked={allSelected} onChange={() => onSelectedIds(allSelected ? new Set() : new Set(variants.map((variant) => variant.id)))} />
                  {selectedIds.size ? `${selectedIds.size} sélectionnée${selectedIds.size > 1 ? "s" : ""}` : "Tout sélectionner"}
                </label>
                {selectedIds.size ? (
                  <>
                    <button type="button" className="pm-btn" onClick={() => setActive(true)}>Activer</button>
                    <button type="button" className="pm-btn" onClick={() => setActive(false)}>Désactiver</button>
                    <button type="button" className="pm-btn is-danger" onClick={() => remove(selectedIds)}>Supprimer</button>
                  </>
                ) : null}
              </div>

              <ul className="pe-variants">
                {variants.map((variant) => {
                  const name = nameOf(variant);
                  const image = variant.image || fallbackImage;
                  const open = expandedIds.has(variant.id);
                  const isDefault = defaultId === variant.id;
                  return (
                    <li key={variant.id} className={variant.isActive ? undefined : "is-off"}>
                      <div className="pe-variant">
                        <input type="checkbox" className="pm-check" aria-label={`Sélectionner ${name}`} checked={selectedIds.has(variant.id)} onChange={() => onSelectedIds((current) => toggled(current, variant.id))} />
                        <span className="pe-thumb">
                          {image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={getImageUrl(image)} alt="" />
                          ) : (
                            <ImageIcon aria-hidden="true" />
                          )}
                        </span>
                        <span className="pe-variant-name">
                          {variant.options.map((option) => (
                            <span key={option.termId}>
                              <small>{option.attributeName}</small> {option.termName}
                            </span>
                          ))}
                          {variant.isActive ? null : <em>Désactivée</em>}
                        </span>
                        <div className="pe-variant-fields">
                          <label>
                            <span>Impact HT (€)</span>
                            <input
                              type="text"
                              className="pm-input"
                              inputMode="decimal"
                              autoComplete="off"
                              value={variant.impactPrice}
                              onChange={(event) => {
                                const impact = Number(event.target.value || "0");
                                update(variant.id, { impactPrice: event.target.value, price: (basePrice + (Number.isFinite(impact) ? impact : 0)).toFixed(2) });
                              }}
                            />
                          </label>
                          <p>
                            <span>Prix final HT</span>
                            <output>{euros(variant.price)}</output>
                          </p>
                          <label>
                            <span>Quantité</span>
                            <input type="text" className="pm-input" inputMode="numeric" autoComplete="off" value={variant.qty} onChange={(event) => update(variant.id, { qty: event.target.value })} />
                          </label>
                        </div>
                        <div className="pe-variant-actions">
                          <button type="button" className="pm-icon-btn" aria-pressed={isDefault} aria-label={isDefault ? `${name} est la combinaison par défaut` : `Choisir ${name} par défaut`} title="Par défaut" onClick={() => onDefaultId(variant.id)}>
                            <Star aria-hidden="true" fill={isDefault ? "currentColor" : "none"} />
                          </button>
                          <button type="button" className="pm-icon-btn" aria-expanded={open} aria-label={`Modifier ${name}`} title="SKU, statut…" onClick={() => onExpandedIds((current) => toggled(current, variant.id))}>
                            <Pencil aria-hidden="true" />
                          </button>
                          <button type="button" className="pm-icon-btn" aria-label={`Supprimer ${name}`} title="Supprimer" onClick={() => remove(new Set([variant.id]))}>
                            <Trash2 aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {open ? (
                        <div className="pe-variant-more">
                          <label className="pm-field">
                            <span>SKU</span>
                            <input type="text" className="pm-input" autoComplete="off" value={variant.sku} onChange={(event) => update(variant.id, { sku: event.target.value })} />
                          </label>
                          <label className="pm-field">
                            <span>Statut du stock</span>
                            <select className="pm-input" value={variant.stockStatus} onChange={(event) => update(variant.id, { stockStatus: event.target.value })}>
                              {STOCK_STATUS_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>{option.label}</option>
                              ))}
                            </select>
                          </label>
                          <button type="button" role="switch" aria-checked={variant.isActive} className="pm-switch" onClick={() => update(variant.id, { isActive: !variant.isActive })}>
                            <span aria-hidden="true" />
                            {variant.isActive ? "Active" : "Désactivée"}
                          </button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      </div>

      <div className="pe-column">
        <section className="pe-card pe-generator">
          <h2>Créer les combinaisons</h2>
          {!hasAttributes ? (
            <p className="pm-muted">Aucun attribut. Créez-en dans Produits › Attributs.</p>
          ) : (
            <>
              <button type="button" className="pe-generate" disabled={!total} onClick={generate}>
                {total ? (
                  <>
                    Générer
                    <span>{`${total} combinaison${total > 1 ? "s" : ""}`}</span>
                  </>
                ) : (
                  "Choisissez des valeurs"
                )}
              </button>
              <input type="search" className="pm-input" aria-label="Rechercher un attribut ou une valeur" placeholder="Rechercher un attribut ou une valeur" autoComplete="off" value={search} onChange={(event) => onSearch(event.target.value)} />
              <div className="pe-attributes">
                {choices.length === 0 ? <p className="pm-muted">Rien ne correspond à cette recherche.</p> : null}
                {choices.map(({ attribute, terms }) => {
                  const chosen = selectedTerms[attribute.id] ?? [];
                  return (
                    <details key={attribute.id} open={search.trim() ? true : undefined}>
                      <summary>
                        <span>{attribute.name}</span>
                        <span className={chosen.length ? "pe-count is-on" : "pe-count"}>{chosen.length}/{attribute.terms?.length ?? 0}</span>
                      </summary>
                      <div className="pe-terms">
                        {terms.map((term) => (
                          <label key={term.id}>
                            <input
                              type="checkbox"
                              checked={chosen.includes(term.id)}
                              onChange={(event) =>
                                onSelectedTerms((current) => {
                                  const next = new Set(current[attribute.id] ?? []);
                                  if (event.target.checked) next.add(term.id);
                                  else next.delete(term.id);
                                  return { ...current, [attribute.id]: [...next] };
                                })
                              }
                            />
                            <span>{term.name}</span>
                          </label>
                        ))}
                      </div>
                    </details>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
