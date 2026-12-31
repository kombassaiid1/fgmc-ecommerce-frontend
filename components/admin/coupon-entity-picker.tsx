"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Check, Loader2, Search, X } from "lucide-react";

export type PickerOption = { id: string; label: string; hint?: string };

type Props = {
  label: string;
  placeholder?: string;
  helpText?: string;
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  /** A list known in advance (categories, brands): filtered here as the person types. */
  options?: PickerOption[];
  /** A long list (the catalogue): asked to the server as the person types. */
  search?: (query: string) => Promise<PickerOption[]>;
  /** The name of an id that is neither in `options` nor in an earlier search result. */
  labelOf?: (id: string) => string | undefined;
  loading?: boolean;
  error?: string;
};

/** How many choices are drawn at once: a long list is narrowed by typing, not scrolled. */
const MAX_VISIBLE = 50;
const SEARCH_DELAY_MS = 300;

/**
 * Chooses several items among many: type to find, click to add, remove with the tag's cross.
 * Used for the products, categories and brands a coupon covers or leaves out.
 */
export function CouponEntityPicker({ label, placeholder, helpText, selectedIds, onChange, options, search, labelOf, loading, error }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  /** The choice the arrow keys are on. */
  const [active, setActive] = useState(0);
  const id = useId();
  /** The latest search answer and the words it answered, so "still searching" is known without a flag to set. */
  const [result, setResult] = useState<{ query: string; options: PickerOption[] } | null>(null);
  /** Names of every search result seen, so a tag keeps its name once the results under it have changed. */
  const [seen, setSeen] = useState<Record<string, string>>({});
  const listed = useMemo(() => new Map((options ?? []).map((option) => [option.id, option.label])), [options]);

  const wanted = query.trim();
  const searching = Boolean(search) && result?.query !== wanted;

  useEffect(() => {
    if (!search) return;
    let cancelled = false;
    // Typing waits a moment so that each key does not make a request; the first, empty search is immediate.
    const timer = setTimeout(() => {
      search(wanted)
        .then((results) => {
          if (cancelled) return;
          setSeen((previous) => ({ ...previous, ...Object.fromEntries(results.map((option) => [option.id, option.label])) }));
          setResult({ query: wanted, options: results });
        })
        .catch(() => {
          if (!cancelled) setResult({ query: wanted, options: [] });
        });
    }, wanted ? SEARCH_DELAY_MS : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [wanted, search]);

  const choices = useMemo(() => {
    if (search) return (result?.options ?? []).slice(0, MAX_VISIBLE);
    const text = query.trim().toLowerCase();
    const all = options ?? [];
    return (text ? all.filter((option) => option.label.toLowerCase().includes(text)) : all).slice(0, MAX_VISIBLE);
  }, [result, options, query, search]);

  const nameOf = (id: string) => listed.get(id) ?? seen[id] ?? labelOf?.(id) ?? `#${id.slice(-6)}`;
  const toggle = (id: string) => onChange(selectedIds.includes(id) ? selectedIds.filter((value) => value !== id) : [...selectedIds, id]);
  const busy = loading || searching;

  const current = Math.min(active, choices.length - 1);
  const move = (to: number) => {
    setActive(to);
    document.getElementById(`${id}-${to}`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div
      className="br-field cf-picker"
      // Leaving the whole control closes the list; moving inside it does not.
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className="cf-picker-box">
        <span className="cf-picker-input">
          <Search aria-hidden="true" />
          <input
            id={id}
            className="pm-input"
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-list`}
            aria-activedescendant={open && current >= 0 ? `${id}-${current}` : undefined}
            autoComplete="off"
            placeholder={placeholder ?? "Rechercher…"}
            value={query}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") return setOpen(false);
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                setOpen(true);
                if (choices.length) move((current + (event.key === "ArrowDown" ? 1 : choices.length - 1)) % choices.length);
              }
              if (event.key === "Enter" && open && choices[current]) {
                event.preventDefault();
                toggle(choices[current].id);
              }
            }}
          />
          {busy ? <Loader2 className="pm-spin" aria-label="Chargement" /> : null}
        </span>
        {open ? (
          <ul id={`${id}-list`} role="listbox" aria-multiselectable="true" aria-label={label}>
            {choices.map((option, index) => (
              <li
                key={option.id}
                id={`${id}-${index}`}
                role="option"
                aria-selected={selectedIds.includes(option.id)}
                data-active={index === current || undefined}
                // The field keeps the focus, so the list stays open while several are chosen.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => toggle(option.id)}
              >
                <span>
                  {option.label}
                  {option.hint ? <small>{option.hint}</small> : null}
                </span>
                {selectedIds.includes(option.id) ? <Check aria-hidden="true" /> : null}
              </li>
            ))}
            {!busy && choices.length === 0 ? <li className="is-none">Aucun résultat</li> : null}
          </ul>
        ) : null}
      </div>
      {error ? (
        <small className="br-error" role="alert">
          {error}
        </small>
      ) : helpText ? (
        <small>{helpText}</small>
      ) : null}
      {selectedIds.length > 0 ? (
        <div className="cf-tags">
          {selectedIds.map((value) => (
            <span key={value}>
              {nameOf(value)}
              <button type="button" aria-label={`Retirer ${nameOf(value)}`} onClick={() => toggle(value)}>
                <X aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
