"use client";

import { useState, type KeyboardEvent } from "react";
import { Check, ExternalLink, LoaderCircle, Plus, Search, Trash2 } from "lucide-react";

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
    <section className="pe-card">
      <div className="pe-card-head">
        <h2>Caractéristiques</h2>
        <a href={ATTRIBUTES_ADMIN_URL} target="_blank" rel="noreferrer" className="pm-btn">
          <ExternalLink aria-hidden="true" />
          Gérer les attributs
        </a>
      </div>
      <p className="pm-muted">Choisissez une caractéristique, puis cliquez sur ses valeurs. Elles s’affichent sur la fiche produit et servent de filtres dans les catégories.</p>

      {!open ? (
        <div className="pe-empty">
          <strong>Aucun attribut n’existe encore</strong>
          <span className="pm-muted">Créez un premier attribut (par exemple Couleur), puis ajoutez ses valeurs.</span>
          {newAttribute}
        </div>
      ) : (
        <div className={styles.layout}>
          <div className={styles.sidebar}>
            <div className={styles.tools} onKeyDown={onSearchKeyDown}>
              <span className={styles.searchBox}>
                <Search aria-hidden="true" />
                <input type="search" className="pm-input" aria-label="Rechercher une caractéristique" placeholder="Rechercher, puis Entrée" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} />
              </span>
              <div className="pm-segments" role="group" aria-label="Caractéristiques affichées">
                <button type="button" aria-pressed={!onlyChosen} onClick={() => setOnlyChosen(false)}>{`Toutes (${attributes.length})`}</button>
                <button type="button" aria-pressed={onlyChosen} onClick={() => setOnlyChosen(true)}>{`Remplies (${chosenTotal})`}</button>
              </div>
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
                      {chosen.length > 0 ? <Check className={styles.done} role="img" aria-label="Remplie" /> : null}
                    </button>
                  </li>
                );
              })}
              {listed.length === 0 ? (
                <li className={styles.noResult}>
                  <p className="pm-muted">{search ? `Aucun résultat pour « ${query.trim()} ».` : "Aucune caractéristique remplie."}</p>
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
    </section>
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
        <p>
          <strong>{attribute.name}</strong>
          <span className="pm-muted">
            {chosen === 0 ? "Aucune valeur choisie" : `${chosen} valeur${chosen > 1 ? "s" : ""} choisie${chosen > 1 ? "s" : ""}`}
          </span>
        </p>
        {chosen > 0 ? (
          <button type="button" className="pm-btn" onClick={onClear}>
            <Trash2 aria-hidden="true" />
            Tout retirer
          </button>
        ) : null}
      </header>

      <div className={styles.body}>
        {terms.length > SEARCH_THRESHOLD ? (
          <span className={`${styles.searchBox} ${styles.search}`}>
            <Search aria-hidden="true" />
            <input type="search" className="pm-input" aria-label={`Rechercher dans ${attribute.name}`} placeholder="Rechercher une valeur" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} />
          </span>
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
                  {selected ? <Check /> : null}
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
          <p className="pm-muted">{`Aucune valeur ne contient « ${query.trim()} ».`}</p>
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
            <Plus />
          </span>
          {buttonLabel}
        </button>
      </span>
    );
  }

  return (
    <div className={stacked ? styles.stacked : styles.newValue} onKeyDown={onKeyDown}>
      <input
        type="text"
        className="pm-input"
        aria-label={inputLabel}
        aria-invalid={Boolean(error)}
        placeholder={placeholder}
        autoComplete="off"
        autoFocus
        value={name}
        disabled={creating}
        onChange={(event) => {
          setName(event.target.value);
          setError(undefined);
        }}
      />
      <span className={styles.actions}>
        <button type="button" className="pm-btn is-primary" onClick={() => void create()} disabled={!typed || creating} aria-busy={creating}>
          {creating ? <LoaderCircle className="pm-spin" aria-hidden="true" /> : null}
          Ajouter
        </button>
        <button type="button" className="pm-btn" onClick={close} disabled={creating}>
          Annuler
        </button>
      </span>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
    </div>
  );
}
