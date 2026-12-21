"use client";

import { useEffect, useMemo, useState } from "react";
import { BlockStack, Combobox, Icon, InlineStack, Listbox, Tag, Text } from "@shopify/polaris";
import { SearchIcon } from "@shopify/polaris-icons";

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

  return (
    <BlockStack gap="200">
      <Combobox
        allowMultiple
        activator={
          <Combobox.TextField
            prefix={<Icon source={SearchIcon} />}
            label={label}
            value={query}
            onChange={setQuery}
            placeholder={placeholder ?? "Rechercher…"}
            helpText={helpText}
            error={error}
            autoComplete="off"
          />
        }
      >
        <Listbox onSelect={toggle}>
          {busy && choices.length === 0 ? <Listbox.Loading accessibilityLabel="Chargement des résultats" /> : null}
          {choices.map((option) => (
            <Listbox.Option key={option.id} value={option.id} selected={selectedIds.includes(option.id)} accessibilityLabel={option.label}>
              <Listbox.TextOption selected={selectedIds.includes(option.id)}>
                {option.label}
                {option.hint ? ` · ${option.hint}` : ""}
              </Listbox.TextOption>
            </Listbox.Option>
          ))}
          {!busy && choices.length === 0 ? (
            <Listbox.Option value="__none" disabled>
              <Listbox.TextOption>Aucun résultat</Listbox.TextOption>
            </Listbox.Option>
          ) : null}
        </Listbox>
      </Combobox>

      {selectedIds.length > 0 ? (
        <InlineStack gap="200">
          {selectedIds.map((id) => (
            <Tag key={id} onRemove={() => toggle(id)}>
              {nameOf(id)}
            </Tag>
          ))}
        </InlineStack>
      ) : (
        <Text as="p" tone="subdued" variant="bodySm">
          Aucun élément choisi.
        </Text>
      )}
    </BlockStack>
  );
}
