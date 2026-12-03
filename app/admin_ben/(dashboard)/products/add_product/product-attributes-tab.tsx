"use client";

import { useEffect, useMemo, useState } from "react";
import { BlockStack, Button, Combobox, Icon, InlineStack, Listbox, Tag, Text } from "@shopify/polaris";
import { DeleteIcon, ExternalIcon, PlusIcon, SearchIcon } from "@shopify/polaris-icons";

import type { Attribute, AttributeTerm } from "@/lib/api/attributes";
import styles from "./product-attributes-tab.module.css";

type Selection = Record<string, string[]>;

const ATTRIBUTES_ADMIN_URL = "/admin_ben/products/attributs";
/** Value of the « Créer … » line in a value list (never a real value id). */
const CREATE_VALUE = "__create_value__";

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

const valueInputId = (attributeId: string) => `attribute-values-${attributeId}`;

/**
 * « Attributs » tab of the product form: the product's features (Marque, Couleur, Taille…) and their values.
 * The values show on the product page and feed the filters of the category pages.
 *
 * `selection` maps an attribute id to its chosen value ids. An attribute added but still without
 * values keeps an empty list, so its row stays while values are being chosen (empty lists are not saved).
 */
export function ProductAttributesTab({
  attributes,
  selection,
  onChange,
  onCreateValue,
}: {
  /** Every attribute of the shop, in display order, with its values. */
  attributes: Attribute[];
  selection: Selection;
  onChange: (update: (previous: Selection) => Selection) => void;
  /** Creates a new value of an attribute (saved right away) and returns it. */
  onCreateValue: (attributeId: string, name: string) => Promise<AttributeTerm>;
}) {
  const [justAdded, setJustAdded] = useState<string | null>(null);

  const rows = useMemo(
    () => attributes.filter((attribute) => Object.prototype.hasOwnProperty.call(selection, attribute.id)),
    [attributes, selection],
  );
  const available = useMemo(
    () => attributes.filter((attribute) => !Object.prototype.hasOwnProperty.call(selection, attribute.id)),
    [attributes, selection],
  );

  // A feature just added: open its value list so the next step is right there.
  useEffect(() => {
    if (!justAdded) return;
    const frame = window.requestAnimationFrame(() => document.getElementById(valueInputId(justAdded))?.focus());
    const timer = window.setTimeout(() => setJustAdded(null), 1500);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [justAdded]);

  const addAttribute = (attributeId: string) => {
    onChange((previous) => ({ ...previous, [attributeId]: previous[attributeId] ?? [] }));
    setJustAdded(attributeId);
  };

  const removeAttribute = (attributeId: string) => {
    onChange((previous) => {
      const next = { ...previous };
      delete next[attributeId];
      return next;
    });
  };

  const toggleValue = (attributeId: string, termId: string) => {
    onChange((previous) => {
      const current = previous[attributeId] ?? [];
      return {
        ...previous,
        [attributeId]: current.includes(termId) ? current.filter((id) => id !== termId) : [...current, termId],
      };
    });
  };

  const valueCount = rows.reduce((total, attribute) => total + (selection[attribute.id]?.length ?? 0), 0);

  return (
    <BlockStack gap="400">
      <InlineStack align="space-between" blockAlign="start" gap="300" wrap>
        <BlockStack gap="100">
          <Text as="h2" variant="headingMd">
            Caractéristiques
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            Elles s&apos;affichent sur la fiche produit et servent de filtres sur les pages catégorie.
          </Text>
        </BlockStack>
        <Button url={ATTRIBUTES_ADMIN_URL} target="_blank" icon={ExternalIcon}>
          Gérer les attributs
        </Button>
      </InlineStack>

      {attributes.length === 0 ? (
        <div className={styles.empty}>
          <BlockStack gap="200" inlineAlign="center">
            <Text as="p" fontWeight="semibold">
              Aucun attribut n&apos;existe encore
            </Text>
            <Text as="p" tone="subdued">
              Créez d&apos;abord des attributs et leurs valeurs (par exemple Couleur : Rouge, Noir), puis revenez ici.
            </Text>
            <Button url={ATTRIBUTES_ADMIN_URL} target="_blank" icon={ExternalIcon}>
              Créer des attributs
            </Button>
          </BlockStack>
        </div>
      ) : (
        <>
          {rows.length > 0 ? (
            <div className={styles.sheet} aria-label={`Caractéristiques du produit : ${rows.length}, ${valueCount} valeur(s)`} role="group">
              {rows.map((attribute) => (
                <AttributeRow
                  key={attribute.id}
                  attribute={attribute}
                  selectedIds={selection[attribute.id] ?? []}
                  highlighted={attribute.id === justAdded}
                  onToggle={(termId) => toggleValue(attribute.id, termId)}
                  onCreate={async (name) => {
                    const term = await onCreateValue(attribute.id, name);
                    onChange((previous) => {
                      const current = previous[attribute.id] ?? [];
                      return current.includes(term.id) ? previous : { ...previous, [attribute.id]: [...current, term.id] };
                    });
                  }}
                  onRemove={() => removeAttribute(attribute.id)}
                />
              ))}
            </div>
          ) : (
            <div className={styles.empty}>
              <BlockStack gap="100" inlineAlign="center">
                <Text as="p" fontWeight="semibold">
                  Ce produit n&apos;a pas encore de caractéristiques
                </Text>
                <Text as="p" tone="subdued">
                  Ajoutez-en une ci-dessous, puis choisissez ses valeurs.
                </Text>
              </BlockStack>
            </div>
          )}

          {available.length > 0 ? (
            <div className={styles.add}>
              <AttributeAdder attributes={available} onAdd={addAttribute} />
            </div>
          ) : (
            <Text as="p" variant="bodySm" tone="subdued">
              Tous les attributs de la boutique sont utilisés sur ce produit.
            </Text>
          )}
        </>
      )}
    </BlockStack>
  );
}

function AttributeRow({
  attribute,
  selectedIds,
  highlighted,
  onToggle,
  onCreate,
  onRemove,
}: {
  attribute: Attribute;
  selectedIds: string[];
  highlighted: boolean;
  onToggle: (termId: string) => void;
  onCreate: (name: string) => Promise<void>;
  onRemove: () => void;
}) {
  const terms = attribute.terms ?? [];
  const termsById = new Map(terms.map((term) => [term.id, term]));
  const chosen = selectedIds.map((id) => termsById.get(id)).filter((term): term is NonNullable<typeof term> => Boolean(term));

  return (
    <div className={`${styles.row} ${highlighted ? styles.added : ""}`}>
      <div className={styles.name}>
        <Text as="h3" variant="headingSm">
          {attribute.name}
        </Text>
        <Text as="span" variant="bodySm" tone="subdued">
          {`${chosen.length} sur ${terms.length} valeur${terms.length > 1 ? "s" : ""}`}
        </Text>
      </div>

      <div className={styles.values}>
        {chosen.length > 0 ? (
          <div className={styles.tags}>
            {chosen.map((term) => (
              <Tag key={term.id} onRemove={() => onToggle(term.id)} accessibilityLabel={`Retirer ${term.name}`}>
                {term.name}
              </Tag>
            ))}
          </div>
        ) : (
          <Text as="p" variant="bodySm" tone="caution">
            Choisissez au moins une valeur, sinon cette caractéristique ne sera pas enregistrée.
          </Text>
        )}
        <div className={styles.picker}>
          <ValuePicker attribute={attribute} selectedIds={selectedIds} onToggle={onToggle} onCreate={onCreate} />
        </div>
      </div>

      <div className={styles.remove}>
        <Button
          variant="tertiary"
          tone="critical"
          icon={DeleteIcon}
          accessibilityLabel={`Retirer la caractéristique ${attribute.name}`}
          onClick={onRemove}
        />
      </div>
    </div>
  );
}

/** Search the attribute's values; each click adds or removes one, and the list stays open. */
function ValuePicker({
  attribute,
  selectedIds,
  onToggle,
  onCreate,
}: {
  attribute: Attribute;
  selectedIds: string[];
  onToggle: (termId: string) => void;
  onCreate: (name: string) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const terms = attribute.terms ?? [];
  const typed = query.trim().replace(/\s+/g, " ");
  const search = normalize(query);
  const visible = search ? terms.filter((term) => normalize(term.name).includes(search)) : terms;
  // Offer to create the typed value when no value has exactly that name.
  const canCreate = typed.length > 0 && !terms.some((term) => normalize(term.name) === search);

  const select = async (value: string) => {
    if (value !== CREATE_VALUE) {
      onToggle(value);
      return;
    }
    if (!canCreate || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      await onCreate(typed);
      setQuery("");
    } catch (error) {
      setCreateError(error instanceof Error && error.message ? error.message : "La valeur n'a pas pu être créée. Réessayez.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
    <Combobox
      allowMultiple
      preferredPosition="below"
      activator={
        <Combobox.TextField
          id={valueInputId(attribute.id)}
          label={`Valeurs de ${attribute.name}`}
          labelHidden
          prefix={<Icon source={PlusIcon} />}
          placeholder={terms.length > 8 ? "Rechercher ou ajouter une valeur" : "Ajouter une valeur"}
          autoComplete="off"
          value={query}
          onChange={(next) => {
            setQuery(next);
            setCreateError(null);
          }}
          disabled={creating}
        />
      }
    >
      {visible.length > 0 || canCreate ? (
        <Listbox onSelect={(value) => void select(value)} accessibilityLabel={`Valeurs de ${attribute.name}`}>
          {canCreate ? (
            <Listbox.Action value={CREATE_VALUE} icon={PlusIcon} disabled={creating}>
              {creating ? `Création de « ${typed} »…` : `Créer « ${typed} » dans ${attribute.name}`}
            </Listbox.Action>
          ) : null}
          {visible.map((term) => {
            const selected = selectedIds.includes(term.id);
            return (
              <Listbox.Option key={term.id} value={term.id} selected={selected} accessibilityLabel={term.name}>
                <Listbox.TextOption selected={selected}>{term.name}</Listbox.TextOption>
              </Listbox.Option>
            );
          })}
        </Listbox>
      ) : (
        <div style={{ padding: "var(--p-space-300) var(--p-space-400)" }}>
          <Text as="p" tone="subdued">
            {terms.length === 0
              ? "Cet attribut n'a encore aucune valeur. Tapez-en une pour la créer."
              : `Aucune valeur ne contient « ${typed} ».`}
          </Text>
        </div>
      )}
    </Combobox>
    {createError ? (
      <Text as="p" variant="bodySm" tone="critical">
        {createError}
      </Text>
    ) : null}
    </>
  );
}

/** Search box listing the attributes not used yet on this product. */
function AttributeAdder({ attributes, onAdd }: { attributes: Attribute[]; onAdd: (attributeId: string) => void }) {
  const [query, setQuery] = useState("");
  const search = normalize(query);
  const visible = search ? attributes.filter((attribute) => normalize(attribute.name).includes(search)) : attributes;

  return (
    <Combobox
      preferredPosition="below"
      activator={
        <Combobox.TextField
          label="Ajouter une caractéristique"
          prefix={<Icon source={SearchIcon} />}
          placeholder="Marque, couleur, taille…"
          autoComplete="off"
          value={query}
          onChange={setQuery}
        />
      }
    >
      {visible.length > 0 ? (
        <Listbox
          accessibilityLabel="Attributs disponibles"
          onSelect={(id) => {
            setQuery("");
            onAdd(id);
          }}
        >
          {visible.map((attribute) => {
            const count = attribute.terms?.length ?? 0;
            return (
              <Listbox.Option key={attribute.id} value={attribute.id} disabled={count === 0} accessibilityLabel={attribute.name}>
                <Listbox.TextOption disabled={count === 0}>
                  <InlineStack align="space-between" gap="300" wrap={false}>
                    <span>{attribute.name}</span>
                    <Text as="span" variant="bodySm" tone="subdued">
                      {count === 0 ? "aucune valeur" : `${count} valeur${count > 1 ? "s" : ""}`}
                    </Text>
                  </InlineStack>
                </Listbox.TextOption>
              </Listbox.Option>
            );
          })}
        </Listbox>
      ) : (
        <div style={{ padding: "var(--p-space-300) var(--p-space-400)" }}>
          <Text as="p" tone="subdued">
            {`Aucun attribut ne contient « ${query.trim()} ».`}
          </Text>
        </div>
      )}
    </Combobox>
  );
}
