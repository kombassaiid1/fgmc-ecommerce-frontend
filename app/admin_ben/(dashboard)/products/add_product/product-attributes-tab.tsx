"use client";

import { useState, type KeyboardEvent } from "react";
import { BlockStack, Button, ButtonGroup, Icon, InlineStack, Text, TextField } from "@shopify/polaris";
import { CheckIcon, DeleteIcon, ExternalIcon, PlusIcon, SearchIcon } from "@shopify/polaris-icons";

import type { Attribute, AttributeTerm } from "@/lib/api/attributes";
import styles from "./product-attributes-tab.module.css";

type Selection = Record<string, string[]>;

const ATTRIBUTES_ADMIN_URL = "/admin_ben/products/attributs";
/** Above this many choices, a search box appears to narrow them down. */
const SEARCH_THRESHOLD = 12;

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

const PANEL_ID = "attribute-values-panel";

/**
 * « Attributs » tab of the product form: the product's features (Marque, Couleur, Taille…) and their values.
 * The values show on the product page and feed the filters of the category pages.
 *
 * Two columns of fixed height: every attribute on the left, the values of the open one on the right, so
 * filling many features never pushes the controls down the page.
 *
 * `selection` maps an attribute id to its chosen value ids; an attribute with no chosen value has no entry.
 */
export function ProductAttributesTab({
  attributes,
  selection,
  onChange,
  onCreateValue,
  onCreateAttribute,
}: {
  /** Every attribute of the shop, in display order, with its values. */
  attributes: Attribute[];
  selection: Selection;
  onChange: (update: (previous: Selection) => Selection) => void;
  /** Creates a new value of an attribute (saved right away) and returns it. */
  onCreateValue: (attributeId: string, name: string) => Promise<AttributeTerm>;
  /** Creates a new attribute (saved right away) and returns it. */
  onCreateAttribute: (name: string) => Promise<Attribute>;
}) {
  const [query, setQuery] = useState("");
  const [onlyChosen, setOnlyChosen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const countOf = (attributeId: string) => selection[attributeId]?.length ?? 0;
  const chosenTotal = attributes.filter((attribute) => countOf(attribute.id) > 0).length;
  const search = normalize(query);
  const listed = attributes.filter(
    (attribute) =>
      (!onlyChosen || countOf(attribute.id) > 0) && (!search || normalize(attribute.name).includes(search)),
  );
  // Until one is clicked: the first feature already filled in, else the first attribute.
  const open =
    attributes.find((attribute) => attribute.id === openId) ??
    attributes.find((attribute) => countOf(attribute.id) > 0) ??
    attributes[0];

  const setValues = (attributeId: string, update: (current: string[]) => string[]) => {
    setOpenId(attributeId); // Stay on this attribute even when its last value is removed.
    onChange((previous) => {
      const next = { ...previous };
      const values = update(previous[attributeId] ?? []);
      if (values.length > 0) next[attributeId] = values;
      else delete next[attributeId];
      return next;
    });
  };

  const onSearchKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault(); // Never submit the product form from here.
    if (!listed[0]) return;
    setOpenId(listed[0].id);
    setQuery("");
    window.requestAnimationFrame(() => {
      document.querySelector(`[aria-controls="${PANEL_ID}"][aria-current="true"]`)?.scrollIntoView({ block: "nearest" });
      document.getElementById(PANEL_ID)?.querySelector<HTMLElement>("button[aria-pressed]")?.focus({ preventScroll: true });
    });
  };

  const attributeNames = attributes.map((attribute) => attribute.name);
  const createAttribute = async (name: string) => {
    const attribute = await onCreateAttribute(name);
    // Show it at once, whatever was searched or filtered.
    setQuery("");
    setOnlyChosen(false);
    setOpenId(attribute.id);
    window.requestAnimationFrame(() =>
      document.querySelector(`[aria-controls="${PANEL_ID}"][aria-current="true"]`)?.scrollIntoView({ block: "nearest" }),
    );
  };
  const newAttribute = (
    <InlineCreate
      buttonLabel="Nouvel attribut"
      inputLabel="Nom du nouvel attribut"
      placeholder="Nom de l'attribut"
      duplicateMessage="Cet attribut existe déjà : cherchez-le dans la liste."
      existing={attributeNames}
      suggestion={query}
      onCreate={createAttribute}
      stacked
    />
  );

  return (
    <BlockStack gap="400">
      <InlineStack align="space-between" blockAlign="start" gap="300" wrap>
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">
            Caractéristiques
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            Choisissez une caractéristique à gauche, puis cliquez sur ses valeurs. Elles s&apos;affichent sur la fiche
            produit et servent de filtres sur les pages catégorie.
          </Text>
        </BlockStack>
        <Button url={ATTRIBUTES_ADMIN_URL} target="_blank" icon={ExternalIcon}>
          Gérer les attributs
        </Button>
      </InlineStack>

      {!open ? (
        <div className={styles.empty}>
          <BlockStack gap="200" inlineAlign="center">
            <Text as="p" fontWeight="semibold">
              Aucun attribut n&apos;existe encore
            </Text>
            <Text as="p" tone="subdued">
              Créez un premier attribut (par exemple Couleur), puis ajoutez ses valeurs.
            </Text>
            {newAttribute}
          </BlockStack>
        </div>
      ) : (
        <div className={styles.layout}>
          <div className={styles.sidebar}>
            <div className={styles.tools} onKeyDown={onSearchKeyDown}>
              <TextField
                label="Rechercher une caractéristique"
                labelHidden
                prefix={<Icon source={SearchIcon} />}
                placeholder="Rechercher, puis Entrée"
                autoComplete="off"
                value={query}
                onChange={setQuery}
                clearButton
                onClearButtonClick={() => setQuery("")}
              />
              <ButtonGroup variant="segmented" fullWidth>
                <Button pressed={!onlyChosen} onClick={() => setOnlyChosen(false)}>
                  {`Toutes (${attributes.length})`}
                </Button>
                <Button pressed={onlyChosen} onClick={() => setOnlyChosen(true)}>
                  {`Remplies (${chosenTotal})`}
                </Button>
              </ButtonGroup>
            </div>

            <ul className={styles.list}>
              {listed.map((attribute) => {
                const chosen = (attribute.terms ?? []).filter((term) => selection[attribute.id]?.includes(term.id));
                return (
                  <li key={attribute.id}>
                    <button
                      type="button"
                      className={styles.item}
                      aria-current={attribute.id === open.id}
                      aria-controls={PANEL_ID}
                      onClick={() => setOpenId(attribute.id)}
                    >
                      <span className={styles.itemText}>
                        <span className={styles.itemName}>{attribute.name}</span>
                        {chosen.length > 0 ? (
                          <span className={styles.itemValues}>{chosen.map((term) => term.name).join(", ")}</span>
                        ) : null}
                      </span>
                      {chosen.length > 0 ? (
                        <span className={styles.done}>
                          <Icon source={CheckIcon} accessibilityLabel="Remplie" />
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
              {listed.length === 0 ? (
                <li className={styles.noResult}>
                  <Text as="p" variant="bodySm" tone="subdued">
                    {search ? `Aucun résultat pour « ${query.trim()} ».` : "Aucune caractéristique remplie."}
                  </Text>
                </li>
              ) : null}
            </ul>

            <div className={styles.footer}>{newAttribute}</div>
          </div>

          <ValuesPanel
            key={open.id}
            attribute={open}
            selectedIds={selection[open.id] ?? []}
            onToggle={(termId) =>
              setValues(open.id, (current) =>
                current.includes(termId) ? current.filter((id) => id !== termId) : [...current, termId],
              )
            }
            onCreate={async (name) => {
              const term = await onCreateValue(open.id, name);
              setValues(open.id, (current) => (current.includes(term.id) ? current : [...current, term.id]));
            }}
            onClear={() => setValues(open.id, () => [])}
          />
        </div>
      )}
    </BlockStack>
  );
}

function ValuesPanel({
  attribute,
  selectedIds,
  onToggle,
  onCreate,
  onClear,
}: {
  attribute: Attribute;
  selectedIds: string[];
  onToggle: (termId: string) => void;
  onCreate: (name: string) => Promise<void>;
  onClear: () => void;
}) {
  const [query, setQuery] = useState("");
  const terms = attribute.terms ?? [];
  const chosen = terms.filter((term) => selectedIds.includes(term.id)).length;
  const search = normalize(query);
  const visible = search ? terms.filter((term) => normalize(term.name).includes(search)) : terms;

  return (
    <section id={PANEL_ID} className={styles.panel} aria-label={attribute.name}>
      <header className={styles.header}>
        <InlineStack gap="200" blockAlign="center">
          <Text as="h3" variant="headingSm">
            {attribute.name}
          </Text>
          <Text as="span" variant="bodySm" tone="subdued">
            {chosen === 0
              ? "Aucune valeur choisie"
              : `${chosen} valeur${chosen > 1 ? "s" : ""} choisie${chosen > 1 ? "s" : ""}`}
          </Text>
        </InlineStack>
        {chosen > 0 ? (
          <Button variant="tertiary" tone="critical" icon={DeleteIcon} onClick={onClear}>
            Tout retirer
          </Button>
        ) : null}
      </header>

      <div className={styles.body}>
        {terms.length > SEARCH_THRESHOLD ? (
          <div className={styles.search}>
            <TextField
              label={`Rechercher dans ${attribute.name}`}
              labelHidden
              prefix={<Icon source={SearchIcon} />}
              placeholder="Rechercher une valeur"
              autoComplete="off"
              value={query}
              onChange={setQuery}
              clearButton
              onClearButtonClick={() => setQuery("")}
            />
          </div>
        ) : null}

        <div className={styles.chips} role="group" aria-label={`Valeurs de ${attribute.name}`}>
          {visible.map((term) => {
            const selected = selectedIds.includes(term.id);
            return (
              <button
                key={term.id}
                type="button"
                className={styles.chip}
                aria-pressed={selected}
                onClick={() => onToggle(term.id)}
              >
                <span className={styles.check} aria-hidden="true">
                  {selected ? <Icon source={CheckIcon} /> : null}
                </span>
                {term.swatchImage || term.swatchColor ? (
                  <span
                    className={styles.swatch}
                    aria-hidden="true"
                    style={{
                      backgroundColor: term.swatchColor ?? undefined,
                      backgroundImage: term.swatchImage ? `url(${JSON.stringify(term.swatchImage)})` : undefined,
                    }}
                  />
                ) : null}
                {term.name}
              </button>
            );
          })}
          <InlineCreate
            buttonLabel="Nouvelle valeur"
            inputLabel={`Nouvelle valeur de ${attribute.name}`}
            placeholder="Nom de la valeur"
            duplicateMessage="Cette valeur existe déjà : cliquez dessus dans la liste."
            existing={terms.map((term) => term.name)}
            onCreate={onCreate}
          />
        </div>

        {search && visible.length === 0 ? (
          <Text as="p" variant="bodySm" tone="subdued">
            {`Aucune valeur ne contient « ${query.trim()} ».`}
          </Text>
        ) : null}

      </div>
    </section>
  );
}

/** A « Nouvelle … » button that turns into a small input, without leaving the product. */
function InlineCreate({
  buttonLabel,
  inputLabel,
  placeholder,
  duplicateMessage,
  existing,
  suggestion = "",
  stacked = false,
  onCreate,
}: {
  buttonLabel: string;
  inputLabel: string;
  placeholder: string;
  duplicateMessage: string;
  /** Names already taken. */
  existing: string[];
  /** Pre-fills the input, typically with what was just searched. */
  suggestion?: string;
  /** Buttons under the input, for narrow columns. */
  stacked?: boolean;
  onCreate: (name: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const typed = name.trim().replace(/\s+/g, " ");

  const close = () => {
    setOpen(false);
    setName("");
    setError(undefined);
  };

  const create = async () => {
    if (!typed || creating) return;
    if (existing.some((taken) => normalize(taken) === normalize(typed))) {
      setError(duplicateMessage);
      return;
    }
    setCreating(true);
    setError(undefined);
    try {
      await onCreate(typed);
      close();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "La création a échoué. Réessayez.");
    } finally {
      setCreating(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault(); // Never submit the product form from here.
      void create();
    } else if (event.key === "Escape") {
      close();
    }
  };

  if (!open) {
    return (
      <span data-new-value>
        <button
          type="button"
          className={`${styles.chip} ${styles.create}`}
          onClick={() => {
            setName(suggestion.trim());
            setOpen(true);
          }}
        >
          <span className={styles.check} aria-hidden="true">
            <Icon source={PlusIcon} />
          </span>
          {buttonLabel}
        </button>
      </span>
    );
  }

  const actions = (
    <InlineStack gap="100" wrap={false}>
      <Button onClick={() => void create()} loading={creating} disabled={!typed}>
        Ajouter
      </Button>
      <Button variant="tertiary" onClick={close} disabled={creating}>
        Annuler
      </Button>
    </InlineStack>
  );

  return (
    <div className={stacked ? styles.stacked : styles.newValue} onKeyDown={onKeyDown}>
      <TextField
        label={inputLabel}
        labelHidden
        placeholder={placeholder}
        autoComplete="off"
        autoFocus
        value={name}
        onChange={(next) => {
          setName(next);
          setError(undefined);
        }}
        error={error}
        disabled={creating}
        connectedRight={stacked ? undefined : actions}
      />
      {stacked ? actions : null}
    </div>
  );
}
