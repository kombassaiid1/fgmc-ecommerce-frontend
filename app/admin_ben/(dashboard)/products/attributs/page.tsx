"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import {
  Banner,
  BlockStack,
  Button,
  Card,
  Icon,
  InlineStack,
  Modal,
  Select,
  SkeletonBodyText,
  Text,
  TextField,
} from "@shopify/polaris";
import {
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  DeleteIcon,
  DragHandleIcon,
  EditIcon,
  PlusIcon,
  SearchIcon,
  SortAscendingIcon,
} from "@shopify/polaris-icons";

import {
  createAttribute,
  createTerm,
  deleteAttribute,
  deleteTerm,
  getAttributes,
  getTerms,
  reorderAttributes,
  updateAttribute,
  updateTerm,
  type Attribute,
  type AttributeTerm,
} from "@/lib/api/attributes";
import { MediaPickerDialog } from "@/components/admin/media-picker-dialog";
import styles from "./attributs.module.css";

type AttributeFormState = {
  id?: string;
  name: string;
  slug: string;
  description: string;
};

type TermFormState = {
  id?: string;
  name: string;
  slug: string;
  description: string;
  attributeId: string;
  swatchColor: string;
  swatchImage: string;
};

const EMPTY_ATTRIBUTE_FORM: AttributeFormState = {
  name: "",
  slug: "",
  description: "",
};

const EMPTY_TERM_FORM: TermFormState = {
  name: "",
  slug: "",
  description: "",
  attributeId: "",
  swatchColor: "",
  swatchImage: "",
};

/** « e11d1d » or « #E11D1D » becomes « #e11d1d »; anything else (a CSS colour name, rgb(...)) is kept as typed. */
function normalizeColorCode(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const hex = v.replace(/^#/, "");
  if (/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return `#${hex.toLowerCase()}`;
  return v;
}

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

export default function AdminProductAttributesPage() {
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [terms, setTerms] = useState<AttributeTerm[]>([]);

  const [loading, setLoading] = useState(true);
  const [savingAttribute, setSavingAttribute] = useState(false);
  const [savingTerm, setSavingTerm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [selectedAttributeId, setSelectedAttributeId] = useState<string>("");
  const [orderStatus, setOrderStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [newTermName, setNewTermName] = useState("");
  const [addingTerm, setAddingTerm] = useState(false);
  /** Order saves run one after the other, so the last move always wins. */
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const latestSave = useRef(0);

  const [isAttributeModalOpen, setIsAttributeModalOpen] = useState(false);
  const [isTermModalOpen, setIsTermModalOpen] = useState(false);
  const [attributeModalTitle, setAttributeModalTitle] = useState("Nouvel attribut");
  const [termModalTitle, setTermModalTitle] = useState("Nouvelle valeur");

  const [attributeFormState, setAttributeFormState] = useState<AttributeFormState>(EMPTY_ATTRIBUTE_FORM);
  const [attributeSlugWasEdited, setAttributeSlugWasEdited] = useState(false);

  const [termFormState, setTermFormState] = useState<TermFormState>(EMPTY_TERM_FORM);
  const [isTermMediaOpen, setIsTermMediaOpen] = useState(false);
  const [termSlugWasEdited, setTermSlugWasEdited] = useState(false);

  const loadData = async () => {
    try {
      const [attributesResponse, termsData] = await Promise.all([
        getAttributes({ includeTerms: false, limit: 500 }),
        getTerms(),
      ]);
      setAttributes(attributesResponse.data);
      setTerms(termsData);
    } catch (loadError) {
      setError(messageOf(loadError, "Impossible de charger les attributs et leurs valeurs."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const selectedAttribute = attributes.find((item) => item.id === selectedAttributeId) ?? attributes[0] ?? null;

  const termsByAttribute = useMemo(() => {
    const map = new Map<string, AttributeTerm[]>();
    for (const term of [...terms].sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true }))) {
      map.set(term.attributeId, [...(map.get(term.attributeId) ?? []), term]);
    }
    return map;
  }, [terms]);
  const selectedTerms = selectedAttribute ? (termsByAttribute.get(selectedAttribute.id) ?? []) : [];

  const query = search.trim().toLowerCase();
  const listed = query
    ? attributes.filter((item) => item.name.toLowerCase().includes(query) || item.slug.toLowerCase().includes(query))
    : attributes;
  // Moving rows of a filtered list would be ambiguous.
  const canMove = !query;

  const attributeOptions = attributes.map((item) => ({ label: item.name, value: item.id }));

  const saveOrder = (next: Attribute[]) => {
    setAttributes(next);
    setOrderStatus("saving");
    setError(null);
    const save = ++latestSave.current;
    saveQueue.current = saveQueue.current.then(async () => {
      try {
        await reorderAttributes(next.map((item) => item.id));
        if (save === latestSave.current) setOrderStatus("saved");
      } catch (saveError) {
        setOrderStatus("idle");
        setError(messageOf(saveError, "L'ordre n'a pas pu être enregistré."));
        await loadData();
      }
    });
  };

  const moveAttribute = (id: string, to: number) => {
    const from = attributes.findIndex((item) => item.id === id);
    if (from < 0 || to < 0 || to >= attributes.length || from === to) return;
    const next = [...attributes];
    next.splice(to, 0, ...next.splice(from, 1));
    saveOrder(next);
  };

  const sortAlphabetically = () => {
    if (!window.confirm("Trier tous les attributs de A à Z ? L'ordre actuel sera remplacé.")) return;
    saveOrder([...attributes].sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true })));
  };

  const onDrop = (event: DragEvent, targetId: string) => {
    event.preventDefault();
    if (draggedId) moveAttribute(draggedId, attributes.findIndex((item) => item.id === targetId));
    setDraggedId(null);
  };

  const addTerm = async () => {
    const name = newTermName.trim().replace(/\s+/g, " ");
    if (!name || !selectedAttribute || addingTerm) return;
    if (selectedTerms.some((term) => term.name.toLowerCase() === name.toLowerCase())) {
      setError(`La valeur « ${name} » existe déjà dans ${selectedAttribute.name}.`);
      return;
    }
    setAddingTerm(true);
    setError(null);
    try {
      await createTerm({
        name,
        slug: slugify(name) || `valeur-${Date.now()}`,
        description: "-",
        attributeId: selectedAttribute.id,
      });
      setNewTermName("");
      await loadData();
    } catch (saveError) {
      setError(messageOf(saveError, "La valeur n'a pas pu être créée."));
    } finally {
      setAddingTerm(false);
    }
  };

  const onNewTermKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    void addTerm();
  };

  const resetAttributeForm = () => {
    setAttributeFormState(EMPTY_ATTRIBUTE_FORM);
    setAttributeSlugWasEdited(false);
  };

  const resetTermForm = () => {
    setTermFormState((prev) => ({ ...EMPTY_TERM_FORM, attributeId: prev.attributeId }));
    setTermSlugWasEdited(false);
  };

  const openCreateAttributeModal = () => {
    resetAttributeForm();
    setAttributeModalTitle("Nouvel attribut");
    setIsAttributeModalOpen(true);
  };

  const openEditAttributeModal = (item: Attribute) => {
    setAttributeFormState({
      id: item.id,
      name: item.name,
      slug: item.slug,
      description: item.description,
    });
    setAttributeSlugWasEdited(true);
    setAttributeModalTitle("Modifier l'attribut");
    setIsAttributeModalOpen(true);
  };

  const openEditTermModal = (item: AttributeTerm) => {
    setTermFormState({
      id: item.id,
      name: item.name,
      slug: item.slug,
      description: item.description,
      attributeId: item.attributeId,
      swatchColor: item.swatchColor ?? "",
      swatchImage: item.swatchImage ?? "",
    });
    setTermSlugWasEdited(true);
    setTermModalTitle("Modifier la valeur");
    setIsTermModalOpen(true);
  };

  const closeAttributeModal = () => {
    setIsAttributeModalOpen(false);
    resetAttributeForm();
  };

  const closeTermModal = () => {
    setIsTermModalOpen(false);
    resetTermForm();
  };

  const onAttributeNameChange = (value: string) => {
    setAttributeFormState((prev) => {
      const next = { ...prev, name: value };
      if (!attributeSlugWasEdited) {
        next.slug = slugify(value);
      }
      return next;
    });
  };

  const onTermNameChange = (value: string) => {
    setTermFormState((prev) => {
      const next = { ...prev, name: value };
      if (!termSlugWasEdited) {
        next.slug = slugify(value);
      }
      return next;
    });
  };

  const onSaveAttribute = async () => {
    if (!attributeFormState.name.trim() || !attributeFormState.slug.trim()) {
      setError("Le nom et l'identifiant de l'attribut sont obligatoires.");
      return;
    }

    setSavingAttribute(true);
    setError(null);

    const payload = {
      name: attributeFormState.name.trim(),
      slug: attributeFormState.slug.trim(),
      description: attributeFormState.description.trim() || "-",
    };

    try {
      if (attributeFormState.id) {
        await updateAttribute(attributeFormState.id, payload);
      } else {
        const created = await createAttribute(payload);
        setSelectedAttributeId(created.id);
        setSearch("");
      }
      closeAttributeModal();
      await loadData();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Impossible d'enregistrer l'attribut."
      );
    } finally {
      setSavingAttribute(false);
    }
  };

  const onSaveTerm = async () => {
    if (!termFormState.attributeId) {
      setError("Choisissez un attribut pour cette valeur.");
      return;
    }

    if (!termFormState.name.trim() || !termFormState.slug.trim()) {
      setError("Le nom et l'identifiant de la valeur sont obligatoires.");
      return;
    }

    setSavingTerm(true);
    setError(null);

    const payload = {
      name: termFormState.name.trim(),
      slug: termFormState.slug.trim(),
      description: termFormState.description.trim() || "-",
      attributeId: termFormState.attributeId,
      swatchColor: normalizeColorCode(termFormState.swatchColor),
      swatchImage: termFormState.swatchImage.trim() || null,
    };

    try {
      if (termFormState.id) {
        await updateTerm(termFormState.id, payload);
      } else {
        await createTerm(payload);
      }
      closeTermModal();
      await loadData();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Impossible d'enregistrer la valeur."
      );
    } finally {
      setSavingTerm(false);
    }
  };

  const onDeleteAttribute = async (item: Attribute) => {
    const confirmed = window.confirm(
      `Supprimer l'attribut "${item.name}" ? Ses valeurs seront aussi supprimées.`
    );
    if (!confirmed) {
      return;
    }

    setError(null);
    try {
      await deleteAttribute(item.id);
      await loadData();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Impossible de supprimer l'attribut."
      );
    }
  };

  const onDeleteTerm = async (item: AttributeTerm) => {
    const confirmed = window.confirm(
      `Supprimer la valeur "${item.name}" ? Cette action est irréversible.`
    );
    if (!confirmed) {
      return;
    }

    setError(null);
    try {
      await deleteTerm(item.id);
      await loadData();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Impossible de supprimer la valeur."
      );
    }
  };

  return (
    <BlockStack gap="400">
      <InlineStack align="space-between" blockAlign="start" gap="300">
        <BlockStack gap="100">
          <Text as="h2" variant="headingLg">
            Attributs
          </Text>
          <Text as="p" tone="subdued">
            Glissez les attributs pour choisir leur ordre : il est repris sur la fiche produit, les filtres et le
            formulaire produit.
          </Text>
        </BlockStack>
        <Button variant="primary" icon={PlusIcon} onClick={openCreateAttributeModal}>
          Nouvel attribut
        </Button>
      </InlineStack>

      {error ? <Banner tone="critical" title={error} onDismiss={() => setError(null)} /> : null}

      <Card padding="0">
        {loading ? (
          <div className={styles.padded}>
            <SkeletonBodyText lines={8} />
          </div>
        ) : !selectedAttribute ? (
          <div className={styles.empty}>
            <BlockStack gap="200" inlineAlign="center">
              <Text as="p" fontWeight="semibold">
                Aucun attribut pour l&apos;instant
              </Text>
              <Text as="p" tone="subdued">
                Un attribut regroupe des valeurs, par exemple Couleur : Rouge, Noir.
              </Text>
              <Button onClick={openCreateAttributeModal}>Créer le premier attribut</Button>
            </BlockStack>
          </div>
        ) : (
          <div className={styles.layout}>
            <div className={styles.column}>
              <div className={styles.tools}>
                <TextField
                  label="Rechercher un attribut"
                  labelHidden
                  prefix={<Icon source={SearchIcon} />}
                  placeholder={`Rechercher parmi ${attributes.length} attributs`}
                  autoComplete="off"
                  value={search}
                  onChange={setSearch}
                  clearButton
                  onClearButtonClick={() => setSearch("")}
                />
                <InlineStack align="space-between" blockAlign="center" gap="200">
                  <span role="status">
                    <Text as="span" variant="bodySm" tone="subdued">
                      {!canMove
                        ? "Effacez la recherche pour changer l'ordre."
                        : orderStatus === "saving"
                          ? "Enregistrement de l'ordre…"
                          : orderStatus === "saved"
                            ? "Ordre enregistré"
                            : "L'ordre s'enregistre tout seul."}
                    </Text>
                  </span>
                  <Button variant="tertiary" icon={SortAscendingIcon} onClick={sortAlphabetically} disabled={!canMove}>
                    Trier A → Z
                  </Button>
                </InlineStack>
              </div>

              <ol className={styles.list}>
                {listed.map((item) => {
                  const index = attributes.indexOf(item);
                  const count = termsByAttribute.get(item.id)?.length ?? 0;
                  return (
                    <li
                      key={item.id}
                      className={`${styles.row} ${item.id === selectedAttribute.id ? styles.selected : ""} ${
                        item.id === draggedId ? styles.dragged : ""
                      }`}
                      draggable={canMove}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", item.id); // Firefox needs data to start a drag.
                        setDraggedId(item.id);
                      }}
                      onDragOver={(event) => {
                        if (draggedId) event.preventDefault();
                      }}
                      onDrop={(event) => onDrop(event, item.id)}
                      onDragEnd={() => setDraggedId(null)}
                    >
                      {canMove ? (
                        <span className={styles.handle} aria-hidden="true">
                          <Icon source={DragHandleIcon} />
                        </span>
                      ) : null}
                      <span className={styles.rank}>{index + 1}</span>
                      <button
                        type="button"
                        className={styles.name}
                        aria-current={item.id === selectedAttribute.id}
                        onClick={() => {
                          setSelectedAttributeId(item.id);
                          setNewTermName("");
                        }}
                      >
                        <span className={styles.nameText}>{item.name}</span>
                        <span className={styles.count}>{`${count} valeur${count > 1 ? "s" : ""}`}</span>
                      </button>
                      {canMove ? (
                        <span className={styles.moves}>
                          <Button
                            variant="tertiary"
                            icon={ArrowUpIcon}
                            accessibilityLabel={`Placer ${item.name} en premier`}
                            disabled={index === 0}
                            onClick={() => moveAttribute(item.id, 0)}
                          />
                          <Button
                            variant="tertiary"
                            icon={ChevronUpIcon}
                            accessibilityLabel={`Monter ${item.name}`}
                            disabled={index === 0}
                            onClick={() => moveAttribute(item.id, index - 1)}
                          />
                          <Button
                            variant="tertiary"
                            icon={ChevronDownIcon}
                            accessibilityLabel={`Descendre ${item.name}`}
                            disabled={index === attributes.length - 1}
                            onClick={() => moveAttribute(item.id, index + 1)}
                          />
                        </span>
                      ) : null}
                    </li>
                  );
                })}
                {listed.length === 0 ? (
                  <li className={styles.padded}>
                    <Text as="p" tone="subdued">{`Aucun attribut ne correspond à « ${search.trim()} ».`}</Text>
                  </li>
                ) : null}
              </ol>
            </div>

            <section className={styles.column} aria-label={`Valeurs de ${selectedAttribute.name}`}>
              <header className={styles.header}>
                <BlockStack gap="050">
                  <Text as="h3" variant="headingMd">
                    {selectedAttribute.name}
                  </Text>
                  <Text as="span" variant="bodySm" tone="subdued">
                    {`${selectedTerms.length} valeur${selectedTerms.length > 1 ? "s" : ""}`}
                  </Text>
                </BlockStack>
                <InlineStack gap="200">
                  <Button icon={EditIcon} onClick={() => openEditAttributeModal(selectedAttribute)}>
                    Modifier
                  </Button>
                  <Button icon={DeleteIcon} tone="critical" onClick={() => onDeleteAttribute(selectedAttribute)}>
                    Supprimer
                  </Button>
                </InlineStack>
              </header>

              <div className={styles.addTerm} onKeyDown={onNewTermKeyDown}>
                <TextField
                  label={`Ajouter une valeur à ${selectedAttribute.name}`}
                  labelHidden
                  placeholder="Nouvelle valeur, puis Entrée"
                  autoComplete="off"
                  value={newTermName}
                  onChange={setNewTermName}
                  connectedRight={
                    <Button onClick={() => void addTerm()} loading={addingTerm} disabled={!newTermName.trim()}>
                      Ajouter
                    </Button>
                  }
                />
              </div>

              <ul className={styles.terms}>
                {selectedTerms.map((term) => (
                  <li key={term.id} className={styles.term}>
                    {/* Only real swatches: an empty circle would look like a radio button. */}
                    {term.swatchColor || term.swatchImage ? (
                      <span
                        className={styles.swatch}
                        aria-hidden="true"
                        style={{
                          backgroundColor: term.swatchColor ?? undefined,
                          backgroundImage: term.swatchImage ? `url(${JSON.stringify(term.swatchImage)})` : undefined,
                        }}
                      />
                    ) : null}
                    <span className={styles.termName}>{term.name}</span>
                    <Button
                      variant="tertiary"
                      icon={EditIcon}
                      accessibilityLabel={`Modifier ${term.name}`}
                      onClick={() => openEditTermModal(term)}
                    />
                    <Button
                      variant="tertiary"
                      tone="critical"
                      icon={DeleteIcon}
                      accessibilityLabel={`Supprimer ${term.name}`}
                      onClick={() => onDeleteTerm(term)}
                    />
                  </li>
                ))}
                {selectedTerms.length === 0 ? (
                  <li className={styles.padded}>
                    <Text as="p" tone="subdued">
                      Aucune valeur pour l&apos;instant. Tapez-en une ci-dessus.
                    </Text>
                  </li>
                ) : null}
              </ul>
            </section>
          </div>
        )}
      </Card>

      <Modal
        open={isAttributeModalOpen}
        onClose={closeAttributeModal}
        title={attributeModalTitle}
        primaryAction={{
          content: savingAttribute ? "Enregistrement..." : "Enregistrer",
          onAction: onSaveAttribute,
          loading: savingAttribute,
        }}
        secondaryActions={[
          {
            content: "Annuler",
            onAction: closeAttributeModal,
          },
        ]}
      >
        <Modal.Section>
          <BlockStack gap="300">
            <TextField
              label="Nom"
              value={attributeFormState.name}
              onChange={onAttributeNameChange}
              autoComplete="off"
            />
            <TextField
              label="Identifiant (URL)"
              value={attributeFormState.slug}
              onChange={(value) => {
                setAttributeSlugWasEdited(true);
                setAttributeFormState((prev) => ({ ...prev, slug: slugify(value) }));
              }}
              autoComplete="off"
            />
            <TextField
              label="Description"
              value={attributeFormState.description}
              onChange={(value) =>
                setAttributeFormState((prev) => ({ ...prev, description: value }))
              }
              multiline={3}
              autoComplete="off"
            />
          </BlockStack>
        </Modal.Section>
      </Modal>

      <Modal
        open={isTermModalOpen}
        onClose={closeTermModal}
        title={termModalTitle}
        primaryAction={{
          content: savingTerm ? "Enregistrement..." : "Enregistrer",
          onAction: onSaveTerm,
          loading: savingTerm,
        }}
        secondaryActions={[
          {
            content: "Annuler",
            onAction: closeTermModal,
          },
        ]}
      >
        <Modal.Section>
          <BlockStack gap="300">
            <Select
              label="Attribut"
              options={attributeOptions}
              value={termFormState.attributeId}
              onChange={(value) =>
                setTermFormState((prev) => ({ ...prev, attributeId: value }))
              }
            />
            <TextField
              label="Nom"
              value={termFormState.name}
              onChange={onTermNameChange}
              autoComplete="off"
            />
            <TextField
              label="Identifiant (URL)"
              value={termFormState.slug}
              onChange={(value) => {
                setTermSlugWasEdited(true);
                setTermFormState((prev) => ({ ...prev, slug: slugify(value) }));
              }}
              autoComplete="off"
            />
            <TextField
              label="Description"
              value={termFormState.description}
              onChange={(value) =>
                setTermFormState((prev) => ({ ...prev, description: value }))
              }
              multiline={3}
              autoComplete="off"
            />
            <BlockStack gap="200">
              <Text as="p" variant="bodyMd" fontWeight="semibold">Nuancier (facultatif)</Text>
              <Text as="p" variant="bodySm" tone="subdued">
                Utilisé par le filtre nuancier des pages produit : un code couleur et/ou une image.
              </Text>
              <InlineStack gap="300" blockAlign="end" wrap={false}>
                <input
                  type="color"
                  aria-label="Choisir la couleur"
                  value={/^#[0-9a-f]{6}$/i.test(termFormState.swatchColor) ? termFormState.swatchColor : "#ffffff"}
                  onChange={(event) => setTermFormState((prev) => ({ ...prev, swatchColor: event.target.value }))}
                  style={{ width: 44, height: 36, padding: 0, border: "1px solid #c9cccf", borderRadius: 8, cursor: "pointer" }}
                />
                <div style={{ flex: 1 }}>
                  <TextField
                    label="Code couleur"
                    placeholder="#1e40af"
                    helpText="Code hexadécimal (#1e40af) ou nom CSS (blue). Laissez vide pour aucune couleur."
                    value={termFormState.swatchColor}
                    onChange={(value) => setTermFormState((prev) => ({ ...prev, swatchColor: value }))}
                    autoComplete="off"
                  />
                </div>
              </InlineStack>
              <InlineStack gap="300" blockAlign="center">
                {termFormState.swatchImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={termFormState.swatchImage}
                    alt=""
                    style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 6, border: "1px solid #c9cccf" }}
                  />
                ) : null}
                <Button onClick={() => setIsTermMediaOpen(true)}>
                  {termFormState.swatchImage ? "Changer l'image" : "Choisir une image"}
                </Button>
                {termFormState.swatchImage ? (
                  <Button tone="critical" onClick={() => setTermFormState((prev) => ({ ...prev, swatchImage: "" }))}>
                    Retirer
                  </Button>
                ) : null}
              </InlineStack>
            </BlockStack>
          </BlockStack>
        </Modal.Section>
      </Modal>
      <MediaPickerDialog
        open={isTermMediaOpen}
        selectedUrl={termFormState.swatchImage || null}
        onClose={() => setIsTermMediaOpen(false)}
        onSelect={(item) => {
          setTermFormState((prev) => ({ ...prev, swatchImage: item.url }));
          setIsTermMediaOpen(false);
        }}
      />
    </BlockStack>
  );
}
