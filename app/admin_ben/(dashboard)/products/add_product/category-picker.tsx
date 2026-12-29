"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Star, X } from "lucide-react";
import type { Category } from "@/lib/api/categories";
import styles from "./category-picker.module.css";

type CategoryPickerProps = {
  categoriesById: Map<string, Category>;
  /** Sorted sub-categories by parent id; the top level is under "__root__". */
  childrenByCategory: Map<string, Category[]>;
  selectedIds: string[];
  mainId: string | null;
  onToggle: (categoryId: string, selected: boolean) => void;
  onMain: (categoryId: string) => void;
  expandedIds: Set<string>;
  onExpandedChange: (next: Set<string>) => void;
  loading: boolean;
};

/** Search without case or accents: "a repasser" finds "À REPASSER". */
const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function Highlighted({ text, term }: { text: string; term: string }) {
  const start = term ? plain(text).indexOf(term) : -1;
  // Positions only line up when removing the accents did not change the length.
  if (start < 0 || plain(text).length !== text.length) return <>{text}</>;
  return (
    <>
      {text.slice(0, start)}
      <mark className={styles.match}>{text.slice(start, start + term.length)}</mark>
      {text.slice(start + term.length)}
    </>
  );
}

export function CategoryPicker({ categoriesById, childrenByCategory, selectedIds, mainId, onToggle, onMain, expandedIds, onExpandedChange, loading }: CategoryPickerProps) {
  const [search, setSearch] = useState("");
  const term = plain(search.trim());
  const selected = new Set(selectedIds);
  const childrenOf = (id: string) => childrenByCategory.get(id) ?? [];

  const parentsOf = (category: Category) => {
    const titles: string[] = [];
    const seen = new Set([category.id]);
    let parent = category.parentCategoryId ? categoriesById.get(category.parentCategoryId) : undefined;
    while (parent && !seen.has(parent.id)) {
      seen.add(parent.id);
      titles.unshift(parent.title);
      parent = parent.parentCategoryId ? categoriesById.get(parent.parentCategoryId) : undefined;
    }
    return titles.join(" › ");
  };

  const matches = (category: Category): boolean =>
    !term || plain(category.title).includes(term) || plain(category.slug).includes(term) || childrenOf(category.id).some(matches);
  const selectedBelow = (id: string): number =>
    childrenOf(id).reduce((total, child) => total + (selected.has(child.id) ? 1 : 0) + selectedBelow(child.id), 0);

  const rows: { category: Category; depth: number; open: boolean; parent: boolean }[] = [];
  const walk = (key: string, depth: number) => {
    for (const category of childrenOf(key).filter(matches)) {
      const parent = childrenOf(category.id).length > 0;
      const open = parent && (Boolean(term) || expandedIds.has(category.id));
      rows.push({ category, depth, open, parent });
      if (open) walk(category.id, depth + 1);
    }
  };
  walk("__root__", 0);

  const toggleOpen = (id: string) => {
    const next = new Set(expandedIds);
    if (!next.delete(id)) next.add(id);
    onExpandedChange(next);
  };

  const chosen = selectedIds.flatMap((id) => categoriesById.get(id) ?? []);

  return (
    <div className={styles.picker}>
      <div className={styles.head}>
        <strong>Catégories</strong>
        <span className={styles.count}>{chosen.length} sélectionnée{chosen.length > 1 ? "s" : ""}</span>
      </div>

      <div className={styles.box}>
        <div className={styles.section}>
          {chosen.length === 0 ? (
            <p className={styles.help}>Cochez au moins une catégorie ci-dessous.</p>
          ) : (
            <>
              <p className={styles.help}>L’étoile désigne la catégorie principale, utilisée dans l’adresse du produit.</p>
              <ul className={styles.chosen}>
                {chosen.map((category) => {
                  const main = category.id === mainId;
                  const path = parentsOf(category);
                  return (
                    <li key={category.id} className={styles.chosenItem} data-main={main}>
                      <button
                        type="button"
                        className="pm-icon-btn"
                        aria-pressed={main}
                        aria-label={main ? `${category.title} est la catégorie principale` : `Définir ${category.title} comme catégorie principale`}
                        onClick={() => onMain(category.id)}
                      >
                        <Star aria-hidden="true" fill={main ? "currentColor" : "none"} />
                      </button>
                      <span className={styles.name}>
                        <span className={styles.chosenName}>{category.title}</span>
                        {path ? <span className={styles.path}>{path}</span> : null}
                      </span>
                      {main ? <span className={styles.badge}>Principale</span> : null}
                      <button type="button" className="pm-icon-btn" aria-label={`Retirer ${category.title}`} onClick={() => onToggle(category.id, false)}>
                        <X aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        <div className={styles.section}>
          <input
            type="search"
            className="pm-input"
            aria-label="Rechercher une catégorie"
            placeholder="Rechercher une catégorie"
            autoComplete="off"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className={styles.tools}>
            <button type="button" className="pm-link" disabled={Boolean(term)} onClick={() => onExpandedChange(new Set(categoriesById.keys()))}>Tout déplier</button>
            <button type="button" className="pm-link" disabled={Boolean(term) || expandedIds.size === 0} onClick={() => onExpandedChange(new Set())}>Tout réduire</button>
          </div>
        </div>

        {loading ? (
          <p className={styles.empty}>Chargement des catégories…</p>
        ) : rows.length === 0 ? (
          <p className={styles.empty}>{term ? `Aucune catégorie pour « ${search.trim()} ».` : "Aucune catégorie."}</p>
        ) : (
          <ul className={styles.tree}>
            {rows.map(({ category, depth, open, parent }) => {
              const checked = selected.has(category.id);
              const below = parent && !open ? selectedBelow(category.id) : 0;
              return (
                <li key={category.id} className={styles.row} data-checked={checked} style={{ paddingLeft: depth * 24 }}>
                  {parent ? (
                    <button
                      type="button"
                      className={styles.toggle}
                      aria-expanded={open}
                      aria-label={`${open ? "Réduire" : "Déplier"} ${category.title}`}
                      disabled={Boolean(term)}
                      onClick={() => toggleOpen(category.id)}
                    >
                      {open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
                    </button>
                  ) : (
                    <span className={styles.spacer} />
                  )}
                  <label className={styles.label}>
                    <input type="checkbox" checked={checked} onChange={(event) => onToggle(category.id, event.target.checked)} />
                    <span><Highlighted text={category.title} term={term} /></span>
                  </label>
                  {category.id === mainId ? <Star className={styles.star} role="img" aria-label="Catégorie principale" fill="currentColor" /> : null}
                  {below ? <span className={styles.badge}>{`${below} cochée${below > 1 ? "s" : ""}`}</span> : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
