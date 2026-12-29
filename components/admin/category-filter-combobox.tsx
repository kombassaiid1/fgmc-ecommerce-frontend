"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { ChevronDown, X } from "lucide-react";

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
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/** Every category in tree order (each followed by its sub-categories), in the shop's order. */
export function flattenTree(categories: Category[]): TreeOption[] {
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
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();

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
  // "Toutes les catégories" comes first, except while searching.
  const options: Array<TreeOption | null> = search ? shown : [null, ...shown];

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, listId]);

  const close = () => {
    setOpen(false);
    setQuery("");
    setActive(0);
  };

  const select = (id: string) => {
    onChange(id);
    close();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => Math.max(0, Math.min(options.length - 1, current + step)));
    } else if (event.key === "Enter" && open && active < options.length) {
      event.preventDefault();
      select(options[active]?.id ?? "");
    } else if (event.key === "Escape") {
      close();
    }
  };

  return (
    <div className="pm-combo">
      <input
        type="text"
        role="combobox"
        className="pm-input"
        aria-label="Filtrer par catégorie"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options.length ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="Toutes les catégories"
        disabled={disabled}
        value={open ? query : selectedLabel}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={close}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          setOpen(true);
          setActive(0);
          setQuery(event.target.value);
        }}
      />
      {value && !open ? (
        <button
          type="button"
          className="pm-combo-end"
          aria-label="Effacer la catégorie"
          disabled={disabled}
          onClick={() => select("")}
        >
          <X aria-hidden="true" />
        </button>
      ) : (
        <ChevronDown className="pm-combo-end" aria-hidden="true" />
      )}
      {open ? (
        // Keeps the focus in the input while the list is clicked or scrolled.
        <ul id={listId} role="listbox" aria-label="Catégories" className="pm-combo-list" onMouseDown={(event) => event.preventDefault()}>
          {options.map((option, index) => (
            <li
              key={option?.id ?? "all"}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={(option?.id ?? "") === value}
              className={index === active ? "is-active" : undefined}
              style={{ paddingLeft: 12 + (search ? 0 : (option?.depth ?? 0) * 16) }}
              onMouseEnter={() => setActive(index)}
              onClick={() => select(option?.id ?? "")}
            >
              <span className={option && (option.depth === 0 || option.hasChildren) ? "is-parent" : undefined}>
                {option?.title ?? "Toutes les catégories"}
              </span>
              {search && option?.parents.length ? <small>{option.parents.join(" › ")}</small> : null}
            </li>
          ))}
          {search && results.length === 0 ? <li className="pm-combo-info">Aucune catégorie trouvée</li> : null}
          {results.length > MAX_RESULTS ? (
            <li className="pm-combo-info">{`${results.length - MAX_RESULTS} autres : précisez la recherche`}</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
