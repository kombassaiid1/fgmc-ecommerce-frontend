"use client";

import { useMemo, useState } from "react";
import { Combobox, Icon, Listbox, Text } from "@shopify/polaris";
import { SearchIcon } from "@shopify/polaris-icons";

import type { Category } from "@/lib/api/categories";

type TreeOption = {
  id: string;
  title: string;
  depth: number;
  /** Parents' names, top first (empty for a main category). */
  parents: string[];
  hasChildren: boolean;
};

const MAX_RESULTS = 200;

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** Every category in tree order (each followed by its sub-categories), in the shop's order. */
function flattenTree(categories: Category[]): TreeOption[] {
  const byParent = new Map<string, Category[]>();
  const ids = new Set(categories.map((category) => category.id));
  for (const category of categories) {
    // A parent that no longer exists: show the category at the top level rather than lose it.
    const key = category.parentCategoryId && ids.has(category.parentCategoryId) ? category.parentCategoryId : "";
    byParent.set(key, [...(byParent.get(key) ?? []), category]);
  }
  const rank = (category: Category) => category.position ?? Number.MAX_SAFE_INTEGER;
  const result: TreeOption[] = [];
  const walk = (parentKey: string, parents: string[], seen: Set<string>) => {
    const children = [...(byParent.get(parentKey) ?? [])].sort(
      (a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, "fr", { sensitivity: "base" }),
    );
    for (const child of children) {
      if (seen.has(child.id)) continue;
      result.push({
        id: child.id,
        title: child.title,
        depth: parents.length,
        parents,
        hasChildren: (byParent.get(child.id)?.length ?? 0) > 0,
      });
      walk(child.id, [...parents, child.title], new Set(seen).add(child.id));
    }
  };
  walk("", [], new Set());
  return result;
}

/**
 * Category filter of the product list: type to search, the categories are listed as a tree
 * (sub-categories indented under their parent), and search results show where each one sits.
 */
export function CategoryFilterCombobox({
  categories,
  value,
  onChange,
  disabled,
}: {
  categories: Category[];
  value: string;
  onChange: (categoryId: string) => void;
  disabled?: boolean;
}) {
  const tree = useMemo(() => flattenTree(categories), [categories]);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);

  const selected = tree.find((option) => option.id === value);
  const selectedLabel = selected ? [...selected.parents, selected.title].join(" › ") : "";

  const search = normalize(query);
  const results = useMemo(() => {
    if (!search) return tree;
    const terms = search.split(/\s+/);
    return tree.filter((option) => {
      const haystack = normalize([...option.parents, option.title].join(" "));
      return normalize(option.title).includes(search) || terms.every((term) => haystack.includes(term));
    });
  }, [tree, search]);
  const shown = results.slice(0, MAX_RESULTS);

  const select = (id: string) => {
    if (id === "__info__") return;
    onChange(id);
    setQuery("");
    setEditing(false);
  };

  return (
    <Combobox
      preferredPosition="below"
      height="420px"
      activator={
        <Combobox.TextField
          label="Filtrer par catégorie"
          labelHidden
          prefix={<Icon source={SearchIcon} />}
          placeholder="Filtrer par catégories"
          autoComplete="off"
          disabled={disabled}
          value={editing ? query : selectedLabel}
          onFocus={() => setEditing(true)}
          onBlur={() => {
            setEditing(false);
            setQuery("");
          }}
          onChange={(next) => {
            setEditing(true);
            setQuery(next);
          }}
          clearButton={Boolean(value) && !editing}
          onClearButtonClick={() => select("")}
        />
      }
    >
      <Listbox onSelect={select} accessibilityLabel="Catégories">
        {!search ? (
          <Listbox.Option value="" selected={!value} accessibilityLabel="Toutes les catégories">
            <Listbox.TextOption selected={!value}>Toutes les catégories</Listbox.TextOption>
          </Listbox.Option>
        ) : null}
        {shown.map((option) => {
          const isSelected = option.id === value;
          return (
            <Listbox.Option
              key={option.id}
              value={option.id}
              selected={isSelected}
              accessibilityLabel={[...option.parents, option.title].join(" › ")}
            >
              <Listbox.TextOption selected={isSelected}>
                {/* Tree view: indented under the parent. Search view: flat, with the path underneath. */}
                <div style={{ paddingLeft: search ? 0 : option.depth * 16 }}>
                  <Text as="span" fontWeight={option.depth === 0 || option.hasChildren ? "semibold" : "regular"}>
                    {!search && option.depth > 0 ? "↳ " : ""}
                    {option.title}
                  </Text>
                  {search && option.parents.length > 0 ? (
                    <Text as="p" variant="bodySm" tone="subdued">
                      {option.parents.join(" › ")}
                    </Text>
                  ) : null}
                </div>
              </Listbox.TextOption>
            </Listbox.Option>
          );
        })}
        {search && results.length === 0 ? (
          <Listbox.Action value="__info__" disabled>
            Aucune catégorie trouvée
          </Listbox.Action>
        ) : null}
        {results.length > MAX_RESULTS ? (
          <Listbox.Action value="__info__" disabled>
            {`${results.length - MAX_RESULTS} autres : précisez la recherche`}
          </Listbox.Action>
        ) : null}
      </Listbox>
    </Combobox>
  );
}
