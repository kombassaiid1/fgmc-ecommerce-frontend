"use client";

import { useState } from "react";
import { Badge, BlockStack, Button, Icon, InlineStack, SkeletonBodyText, Text, TextField } from "@shopify/polaris";
import { ChevronDownIcon, ChevronRightIcon, SearchIcon, StarFilledIcon, StarIcon, XIcon } from "@shopify/polaris-icons";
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
    <BlockStack gap="150">
      <InlineStack align="space-between" blockAlign="center">
        <Text as="h3" variant="bodyMd" fontWeight="medium">Catégories</Text>
        <Text as="span" variant="bodySm" tone="subdued">{chosen.length} sélectionnée{chosen.length > 1 ? "s" : ""}</Text>
      </InlineStack>

      <div className={styles.box}>
        <div className={styles.section}>
          {chosen.length === 0 ? (
            <Text as="p" variant="bodySm" tone="subdued">Cochez au moins une catégorie ci-dessous.</Text>
          ) : (
            <BlockStack gap="150">
              <Text as="p" variant="bodySm" tone="subdued">L’étoile désigne la catégorie principale, utilisée dans l’adresse du produit.</Text>
              <ul className={styles.chosen}>
                {chosen.map((category) => {
                  const main = category.id === mainId;
                  const path = parentsOf(category);
                  return (
                    <li key={category.id} className={styles.chosenItem} data-main={main}>
                      <Button
                        variant="tertiary"
                        icon={main ? StarFilledIcon : StarIcon}
                        pressed={main}
                        accessibilityLabel={main ? `${category.title} est la catégorie principale` : `Définir ${category.title} comme catégorie principale`}
                        onClick={() => onMain(category.id)}
                      />
                      <span className={styles.name}>
                        <span className={styles.chosenName}>{category.title}</span>
                        {path ? <span className={styles.path}>{path}</span> : null}
                      </span>
                      {main ? <Badge tone="info">Principale</Badge> : null}
                      <Button variant="tertiary" icon={XIcon} accessibilityLabel={`Retirer ${category.title}`} onClick={() => onToggle(category.id, false)} />
                    </li>
                  );
                })}
              </ul>
            </BlockStack>
          )}
        </div>

        <div className={styles.section}>
          <BlockStack gap="150">
            <TextField
              label="Rechercher une catégorie"
              labelHidden
              placeholder="Rechercher une catégorie"
              prefix={<Icon source={SearchIcon} />}
              value={search}
              onChange={setSearch}
              clearButton
              onClearButtonClick={() => setSearch("")}
              autoComplete="off"
            />
            <InlineStack gap="300">
              <Button variant="plain" disabled={Boolean(term)} onClick={() => onExpandedChange(new Set(categoriesById.keys()))}>Tout déplier</Button>
              <Button variant="plain" disabled={Boolean(term) || expandedIds.size === 0} onClick={() => onExpandedChange(new Set())}>Tout réduire</Button>
            </InlineStack>
          </BlockStack>
        </div>

        {loading ? (
          <div className={styles.section}><SkeletonBodyText lines={6} /></div>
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
                      <Icon source={open ? ChevronDownIcon : ChevronRightIcon} />
                    </button>
                  ) : (
                    <span className={styles.spacer} />
                  )}
                  <label className={styles.label}>
                    <input type="checkbox" checked={checked} onChange={(event) => onToggle(category.id, event.target.checked)} />
                    <span><Highlighted text={category.title} term={term} /></span>
                  </label>
                  {category.id === mainId ? <Icon source={StarFilledIcon} tone="info" accessibilityLabel="Catégorie principale" /> : null}
                  {below ? <Badge tone="info">{`${below} cochée${below > 1 ? "s" : ""}`}</Badge> : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </BlockStack>
  );
}
