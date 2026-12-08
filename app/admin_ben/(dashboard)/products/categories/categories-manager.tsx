"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Avatar,
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  Checkbox,
  Divider,
  IndexTable,
  InlineStack,
  Icon,
  Modal,
  Select,
  Text,
  TextField,
  Tooltip,
  UnstyledButton,
  useIndexResourceState,
} from "@shopify/polaris";
import {
  CategoriesIcon,
  ChevronRightIcon,
  DeleteIcon,
  EditIcon,
  PlusCircleIcon,
  ProductAddIcon,
} from "@shopify/polaris-icons";

import {
  createCategory,
  deleteCategory,
  deleteSelectedCategories,
  getCategories,
  updateCategory,
  type Category,
} from "@/lib/api/categories";
import { getAttributes, type Attribute } from "@/lib/api/attributes";
import { MediaPickerDialog } from "@/components/admin/media-picker-dialog";

type CategoryFormState = {
  id?: string;
  title: string;
  slug: string;
  description: string;
  image: string;
  parentCategoryId: string;
  showSubcategories: boolean;
  showStock: boolean;
  showSwatchFilter: boolean;
  swatchGroupAttributeId: string;
  swatchColorAttributeId: string;
};

const EMPTY_FORM: CategoryFormState = {
  title: "",
  slug: "",
  description: "",
  image: "",
  parentCategoryId: "",
  showSubcategories: false,
  showStock: false,
  showSwatchFilter: false,
  swatchGroupAttributeId: "",
  swatchColorAttributeId: "",
};

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function sortByTitle(items: Category[]) {
  return [...items].sort((a, b) => {
    const left = a.position ?? Number.MAX_SAFE_INTEGER;
    const right = b.position ?? Number.MAX_SAFE_INTEGER;
    return left - right || a.title.localeCompare(b.title);
  });
}

function buildChildrenMap(items: Category[]) {
  const map = new Map<string, Category[]>();
  for (const item of items) {
    if (!item.parentCategoryId) {
      continue;
    }
    const current = map.get(item.parentCategoryId) ?? [];
    current.push(item);
    map.set(item.parentCategoryId, current);
  }
  map.forEach((group, key) => {
    map.set(key, sortByTitle(group));
  });
  return map;
}

function collectDescendantIds(
  rootId: string,
  childrenByParent: Map<string, Category[]>
) {
  const descendants = new Set<string>();
  const stack = [...(childrenByParent.get(rootId) ?? [])];

  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || descendants.has(node.id)) {
      continue;
    }
    descendants.add(node.id);
    const children = childrenByParent.get(node.id) ?? [];
    for (const child of children) {
      stack.push(child);
    }
  }

  return descendants;
}

export const CATEGORIES_BASE_PATH = "/admin_ben/products/categories";

export default function CategoriesManager({ parentId }: { parentId?: string }) {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ ids: string[] } | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [syncingPositions, setSyncingPositions] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const mutationBusy = saving || bulkDeleting || deletingId !== null;

  const [search, setSearch] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isMediaPickerOpen, setIsMediaPickerOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState("Nouvelle categorie");
  const [formState, setFormState] = useState<CategoryFormState>(EMPTY_FORM);
  const [slugWasEdited, setSlugWasEdited] = useState(false);

  const applyCategories = (data: Category[]) => {
    setCategories(data);
  };

  const loadCategories = async () => {
    try {
      applyCategories(await getCategories());
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Impossible de charger les categories."
      );
    } finally {
      setLoading(false);
    }
  };

  // Attributes offered by the « nuancier » setting of the category form.
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  useEffect(() => {
    let active = true;
    getAttributes({ limit: 100 })
      .then((page) => { if (active) setAttributes(page.data); })
      .catch(() => { /* the picker setting just lists no attribute */ });
    return () => { active = false; };
  }, []);
  const attributeOptions = useMemo(
    () => [{ label: "Aucun", value: "" }, ...attributes.map((attribute) => ({ label: attribute.name, value: attribute.id }))],
    [attributes],
  );

  useEffect(() => {
    let active = true;
    getCategories()
      .then((data) => { if (active) applyCategories(data); })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Impossible de charger les categories.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const allCategoriesSorted = useMemo(() => sortByTitle(categories), [categories]);

  const mainCategories = useMemo(
    () => allCategoriesSorted.filter((item) => !item.parentCategoryId),
    [allCategoriesSorted]
  );

  const subcategories = useMemo(
    () => allCategoriesSorted.filter((item) => Boolean(item.parentCategoryId)),
    [allCategoriesSorted]
  );

  const byId = useMemo(
    () => new Map(categories.map((item) => [item.id, item])),
    [categories]
  );

  const childrenByParent = useMemo(() => buildChildrenMap(categories), [categories]);

  const searchTerm = search.trim().toLowerCase();

  const parentOptions = useMemo(() => {
    const blockedIds = formState.id
      ? collectDescendantIds(formState.id, childrenByParent)
      : new Set<string>();

    if (formState.id) {
      blockedIds.add(formState.id);
    }

    const selectableParents = allCategoriesSorted
      .filter((item) => !blockedIds.has(item.id))
      .map((item) => {
        let depth = 0;
        let cursor = item.parentCategoryId;
        const visited = new Set<string>();

        while (cursor && !visited.has(cursor)) {
          visited.add(cursor);
          depth += 1;
          cursor = byId.get(cursor)?.parentCategoryId ?? null;
        }

        const prefix = depth > 0 ? `${"  ".repeat(depth)}- ` : "";
        return { label: `${prefix}${item.title}`, value: item.id };
      });

    return [
      { label: "Aucune (categorie racine)", value: "" },
      ...selectableParents,
    ];
  }, [allCategoriesSorted, byId, childrenByParent, formState.id]);

  const currentCategory = parentId ? byId.get(parentId) ?? null : null;

  const treeRows = useMemo(() => {
    const source = parentId
      ? childrenByParent.get(parentId) ?? []
      : mainCategories;
    return source
      .filter((item) =>
        searchTerm.length === 0 ||
        item.title.toLowerCase().includes(searchTerm) ||
        item.slug.toLowerCase().includes(searchTerm) ||
        (item.description ?? "").toLowerCase().includes(searchTerm))
      .map((item) => ({ item }));
  }, [childrenByParent, mainCategories, parentId, searchTerm]);

  const {
    selectedResources,
    allResourcesSelected,
    handleSelectionChange,
    clearSelection,
  } = useIndexResourceState(treeRows, {
    resourceIDResolver: (row) => row.item.id,
  });

  const selectedCategoryIds = categories
    .filter((category) => selectedResources.includes(category.id))
    .map((category) => category.id);
  const deleteCount = deleteTarget?.ids.length ?? 0;
  const hasUnselectedChildren = deleteTarget !== null && categories.some((category) =>
    category.parentCategoryId && deleteTarget.ids.includes(category.parentCategoryId)
      && !deleteTarget.ids.includes(category.id));

  const resetForm = () => {
    setFormState(EMPTY_FORM);
    setSlugWasEdited(false);
  };

  const openCreateMainModal = () => {
    resetForm();
    setModalTitle(parentId ? "Nouvelle sous-categorie" : "Nouvelle categorie");
    setIsModalOpen(true);
  };

  const openCreateSubModal = (targetParentId?: string) => {
    resetForm();
    setFormState((prev) => ({
      ...prev,
      parentCategoryId: targetParentId ?? parentId ?? allCategoriesSorted[0]?.id ?? "",
    }));
    setModalTitle("Nouvelle sous-categorie");
    setIsModalOpen(true);
  };

  const openEditModal = (item: Category) => {
    setFormState({
      id: item.id,
      title: item.title,
      slug: item.slug,
      description: item.description ?? "",
      image: item.image ?? "",
      parentCategoryId: item.parentCategoryId ?? "",
      showSubcategories: Boolean(item.showSubcategories),
      showStock: Boolean(item.showStock),
      showSwatchFilter: Boolean(item.showSwatchFilter),
      swatchGroupAttributeId: item.swatchGroupAttributeId ?? "",
      swatchColorAttributeId: item.swatchColorAttributeId ?? "",
    });
    setSlugWasEdited(true);
    setModalTitle("Modifier la categorie");
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setIsMediaPickerOpen(false);
    resetForm();
  };

  const onTitleChange = (value: string) => {
    setFormState((prev) => {
      const next = { ...prev, title: value };
      if (!slugWasEdited) {
        next.slug = slugify(value);
      }
      return next;
    });
  };

  const onSlugChange = (value: string) => {
    setSlugWasEdited(true);
    setFormState((prev) => ({ ...prev, slug: slugify(value) }));
  };

  const onSyncPositions = async () => {
    if (mutationBusy || syncingPositions) return;
    setSyncingPositions(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/frontend-api/admin/prestashop-integration/categories/sync-positions", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Synchronisation impossible.");
      setNotice(`Positions PrestaShop synchronisees : ${data.updated} mise(s) a jour, ${data.unchanged} inchangee(s), ${data.notInStore} absente(s) de la boutique.`);
      await loadCategories();
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : "Synchronisation impossible.");
    } finally {
      setSyncingPositions(false);
    }
  };

  const onSave = async () => {
    if (mutationBusy) return;
    if (!formState.title.trim() || !formState.slug.trim()) {
      setError("Le titre et le slug sont obligatoires.");
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);

    const payload = {
      title: formState.title.trim(),
      slug: formState.slug.trim(),
      description: formState.description.trim() || null,
      image: formState.image.trim() || null,
      parentCategoryId: formState.parentCategoryId || null,
      showSubcategories: formState.showSubcategories,
      showStock: formState.showStock,
      showSwatchFilter: formState.showSwatchFilter,
      swatchGroupAttributeId: formState.showSwatchFilter ? formState.swatchGroupAttributeId || null : null,
      swatchColorAttributeId: formState.showSwatchFilter ? formState.swatchColorAttributeId || null : null,
    };

    try {
      if (formState.id) {
        await updateCategory(formState.id, payload);
      } else {
        await createCategory(payload);
      }
      closeModal();
      setLoading(true);
      await loadCategories();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Impossible d'enregistrer la categorie."
      );
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (item: Category) => {
    if (mutationBusy || loading) return;
    const itemType = item.parentCategoryId ? "sous-categorie" : "categorie";
    const confirmed = window.confirm(
      `Supprimer la ${itemType} "${item.title}" ? Cette action est irreversible.`
    );
    if (!confirmed) {
      return;
    }

    setError(null);
    setNotice(null);
    setDeletingId(item.id);
    try {
      await deleteCategory(item.id);
      setLoading(true);
      await loadCategories();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Impossible de supprimer la categorie."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const onBulkDelete = async () => {
    if (!deleteTarget || deleteCount === 0 || mutationBusy || loading) return;
    const target = deleteTarget;
    setBulkDeleting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await deleteSelectedCategories(target.ids);
      const deletedIds = new Set(target.ids);
      setCategories((current) => current
        .filter((category) => !deletedIds.has(category.id))
        .map((category) => category.parentCategoryId && deletedIds.has(category.parentCategoryId)
          ? { ...category, parentCategoryId: null, parentCategory: null }
          : category));
      setSearch("");
      clearSelection();
      setDeleteTarget(null);
      setNotice(`${result.count} catégorie${result.count > 1 ? "s" : ""} supprimée${result.count > 1 ? "s" : ""}.`);
      setLoading(true);
      await loadCategories();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Impossible de supprimer les catégories.",
      );
      setDeleteTarget(null);
    } finally {
      setBulkDeleting(false);
    }
  };

  return (
    <BlockStack gap="500">
      <Card>
        <BlockStack gap="300">
          <InlineStack align="space-between" blockAlign="start" gap="300">
            <BlockStack gap="100">
              {parentId ? (
                <InlineStack>
                  <Button variant="plain" onClick={() => router.push(CATEGORIES_BASE_PATH)}>
                    Retour aux categories
                  </Button>
                </InlineStack>
              ) : null}
              <Text as="h2" variant="headingLg">
                {parentId
                  ? `Sous-categories de ${currentCategory?.title ?? "..."}`
                  : "Gestion des categories"}
              </Text>
              <Text as="p" tone="subdued">
                {parentId
                  ? "Liste des sous-categories de cette categorie."
                  : "Cliquez sur une categorie pour voir ses sous-categories."}
              </Text>
            </BlockStack>
            <InlineStack gap="200">
              <Button onClick={onSyncPositions} loading={syncingPositions} disabled={loading || mutationBusy}>
                Synchroniser les positions
              </Button>
              <Button
                tone="critical"
                icon={DeleteIcon}
                onClick={() => { if (selectedCategoryIds.length > 0) setDeleteTarget({ ids: [...selectedCategoryIds] }); }}
                disabled={loading || mutationBusy || selectedCategoryIds.length === 0}
                loading={bulkDeleting}
              >
                Supprimer la sélection
              </Button>
              {parentId ? (
                <Button onClick={() => openCreateSubModal(parentId)} variant="primary" disabled={mutationBusy || loading || !currentCategory}>
                  Ajouter sous-categorie
                </Button>
              ) : (
                <>
                  <Button onClick={openCreateMainModal} variant="primary" disabled={mutationBusy || loading}>
                    Ajouter categorie
                  </Button>
                  <Button onClick={() => openCreateSubModal()} disabled={mutationBusy || loading}>
                    Ajouter sous-categorie
                  </Button>
                </>
              )}
            </InlineStack>
          </InlineStack>

          <InlineStack gap="200">
            <Badge tone="info">{`Total: ${String(categories.length)}`}</Badge>
            <Badge tone="success">{`Categories: ${String(mainCategories.length)}`}</Badge>
            <Badge tone="attention">{`Sous-categories: ${String(subcategories.length)}`}</Badge>
          </InlineStack>
        </BlockStack>
      </Card>

      {error ? <Banner tone="critical" title={error} /> : null}
      {notice ? <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} /> : null}

      <Card>
        <BlockStack gap="300">
          <InlineStack gap="300" blockAlign="end" align="space-between">
            <Box minWidth="280px" width="45%">
              <TextField
                label="Recherche"
                placeholder="Titre, slug, description..."
                value={search}
                onChange={setSearch}
                autoComplete="off"
              />
            </Box>

          </InlineStack>

          <Divider />

          <IndexTable
            selectable
            loading={loading}
            resourceName={{ singular: "categorie", plural: "categories" }}
            itemCount={treeRows.length}
            selectedItemsCount={
              allResourcesSelected ? "All" : selectedResources.length
            }
            onSelectionChange={handleSelectionChange}
            emptyState={
              <Box padding="400">
                <Text as="p" tone="subdued">
                  {parentId && !loading && !currentCategory
                    ? "Categorie introuvable."
                    : parentId
                      ? "Cette categorie n'a aucune sous-categorie."
                      : "Aucun resultat avec les filtres actuels."}
                </Text>
              </Box>
            }
            headings={[
              { title: "Nom" },
              { title: "Position" },
              { title: "Produits" },
              { title: "Sous-categories" },
              { title: "Actions", alignment: "end" },
            ]}
          >
            {treeRows.map((row, index) => {
                const { item } = row;
                const hasChildren = (item._count?.subcategories ?? 0) > 0;

                return (
                  <IndexTable.Row
                    id={item.id}
                    key={item.id}
                    position={index}
                    selected={selectedResources.includes(item.id)}
                    onClick={() => router.push(`${CATEGORIES_BASE_PATH}/${item.id}`)}
                  >
                    <IndexTable.Cell>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <Avatar
                          size="xs"
                          name={item.title}
                          initials={item.title.slice(0, 2).toUpperCase()}
                          source={item.image ?? undefined}
                          accessibilityLabel={`Avatar ${item.title}`}
                        />
                        <Icon source={CategoriesIcon} tone="subdued" />
                        <Text as="span" fontWeight="semibold">
                          {item.title}
                        </Text>
                        {hasChildren ? <Icon source={ChevronRightIcon} tone="subdued" /> : null}
                        {item.showSubcategories ? <Badge tone="info">Affiche les sous-catégories</Badge> : null}
                        {item.showStock ? <Badge tone="success">Affiche le stock</Badge> : null}
                      </div>
                    </IndexTable.Cell>
                    <IndexTable.Cell>{item.position ?? "-"}</IndexTable.Cell>
                    <IndexTable.Cell>{item._count?.products ?? 0}</IndexTable.Cell>
                    <IndexTable.Cell>{item._count?.subcategories ?? 0}</IndexTable.Cell>
                    <IndexTable.Cell>
                      {/* The row opens the sub-categories: clicks on the action buttons must not reach it. */}
                      <div
                        onClick={(event) => event.stopPropagation()}
                        onKeyDown={(event) => event.stopPropagation()}
                        role="presentation"
                      >
                      <InlineStack gap="100" align="end" blockAlign="center">
                        <Tooltip content="Ajouter un produit">
                          <Button
                            icon={ProductAddIcon}
                            accessibilityLabel={`Ajouter un produit dans ${item.title}`}
                            disabled={mutationBusy || loading}
                            url={`/admin_ben/products/add_product?categoryId=${encodeURIComponent(item.id)}`}
                          />
                        </Tooltip>
                        <Tooltip content="Ajouter une sous-categorie">
                          <Button
                            icon={PlusCircleIcon}
                            accessibilityLabel="Ajouter une sous-categorie"
                            disabled={mutationBusy || loading}
                            onClick={() => openCreateSubModal(item.id)}
                          />
                        </Tooltip>
                        <Tooltip content="Modifier">
                          <Button
                            icon={EditIcon}
                            accessibilityLabel="Modifier"
                            disabled={mutationBusy || loading}
                            onClick={() => openEditModal(item)}
                          />
                        </Tooltip>
                        <Tooltip content="Supprimer">
                          <Button
                            icon={DeleteIcon}
                            tone="critical"
                            accessibilityLabel="Supprimer"
                            disabled={mutationBusy || loading}
                            onClick={() => onDelete(item)}
                          />
                        </Tooltip>
                      </InlineStack>
                      </div>
                    </IndexTable.Cell>
                  </IndexTable.Row>
                );
            })}
          </IndexTable>
        </BlockStack>
      </Card>

      <Modal
        open={deleteTarget !== null}
        title={`Supprimer ${deleteCount} catégorie${deleteCount > 1 ? "s" : ""} sélectionnée${deleteCount > 1 ? "s" : ""} ?`}
        onClose={() => { if (!bulkDeleting) setDeleteTarget(null); }}
        primaryAction={{
          content: "Supprimer la sélection",
          destructive: true,
          loading: bulkDeleting,
          onAction: onBulkDelete,
        }}
        secondaryActions={[{
          content: "Annuler",
          disabled: bulkDeleting,
          onAction: () => setDeleteTarget(null),
        }]}
      >
        <Modal.Section>
          <BlockStack gap="300">
            <Text as="p">
              Seules les catégories sélectionnées seront supprimées définitivement. Les catégories non sélectionnées seront conservées. Cette action est irréversible.
            </Text>
            {hasUnselectedChildren ? <Text as="p">Les sous-catégories non sélectionnées dont le parent est supprimé deviendront des catégories racines.</Text> : null}
            <Text as="p">
              Les produits seront conservés. Seuls leurs liens vers les catégories supprimées et leurs catégories principales concernées seront retirés.
            </Text>
          </BlockStack>
        </Modal.Section>
      </Modal>

      <Modal
        open={isModalOpen}
        onClose={closeModal}
        title={modalTitle}
        primaryAction={{
          content: saving ? "Enregistrement..." : "Enregistrer",
          onAction: onSave,
          loading: saving,
        }}
        secondaryActions={[
          {
            content: "Annuler",
            onAction: closeModal,
          },
        ]}
      >
        <Modal.Section>
          <BlockStack gap="300">
            <TextField
              label="Titre"
              value={formState.title}
              onChange={onTitleChange}
              autoComplete="off"
            />
            <TextField
              label="Slug"
              value={formState.slug}
              onChange={onSlugChange}
              autoComplete="off"
            />
            <TextField
              label="Description"
              value={formState.description}
              onChange={(value) =>
                setFormState((prev) => ({ ...prev, description: value }))
              }
              multiline={3}
              autoComplete="off"
            />
            <BlockStack gap="200">
              <Text as="p" variant="bodyMd" fontWeight="medium">
                Image de la categorie
              </Text>
              <UnstyledButton
                onClick={() => setIsMediaPickerOpen(true)}
                accessibilityLabel="Choisir une image depuis la mediatheque"
              >
                <div
                  style={{
                    width: "180px",
                    height: "110px",
                    borderRadius: "10px",
                    border: "1px dashed #aeb4b9",
                    overflow: "hidden",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "#f6f6f7",
                    cursor: "pointer",
                  }}
                >
                  {formState.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={formState.image}
                      alt="Apercu categorie"
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                      }}
                    />
                  ) : (
                    <Text as="p" tone="subdued">
                      Cliquer pour choisir
                    </Text>
                  )}
                </div>
              </UnstyledButton>
              {formState.image ? (
                <InlineStack>
                  <Button
                    tone="critical"
                    size="slim"
                    onClick={() => setFormState((prev) => ({ ...prev, image: "" }))}
                  >
                    Retirer l&apos;image
                  </Button>
                </InlineStack>
              ) : null}
            </BlockStack>
            <Select
              label="Categorie parent"
              options={parentOptions}
              value={formState.parentCategoryId}
              onChange={(value) =>
                setFormState((prev) => ({ ...prev, parentCategoryId: value }))
              }
            />
            <Checkbox
              label="Afficher les sous-catégories au lieu des produits"
              helpText="Sur la boutique, la page de cette catégorie montre ses sous-catégories. Ses sous-catégories font de même, jusqu'au dernier niveau, qui montre les produits."
              checked={formState.showSubcategories}
              onChange={(checked) => setFormState((prev) => ({ ...prev, showSubcategories: checked }))}
            />
            <Checkbox
              label="Afficher la quantité en stock sur les produits"
              helpText="Sur la boutique, chaque produit de cette catégorie et de ses sous-catégories indique « Quantité en stock : 3 » ou « Plus de stock disponible »."
              checked={formState.showStock}
              onChange={(checked) => setFormState((prev) => ({ ...prev, showStock: checked }))}
            />
            <Checkbox
              label="Afficher le filtre nuancier sur les pages produit"
              helpText="Sur la page d'un produit de cette catégorie et de ses sous-catégories, le client choisit un nuancier (par exemple une barrette) ou un coloris, puis la couleur voulue parmi les produits de la catégorie."
              checked={formState.showSwatchFilter}
              onChange={(checked) => setFormState((prev) => ({ ...prev, showSwatchFilter: checked }))}
            />
            {formState.showSwatchFilter ? (
              <BlockStack gap="300">
                <Select
                  label="Attribut « par nuancier » (ex. Barrette)"
                  helpText="Ses valeurs s'affichent avec leur image. L'image se règle sur chaque valeur de l'attribut."
                  options={attributeOptions}
                  value={formState.swatchGroupAttributeId}
                  onChange={(value) => setFormState((prev) => ({ ...prev, swatchGroupAttributeId: value }))}
                />
                <Select
                  label="Attribut « par coloris » (ex. Coloris)"
                  helpText="Ses valeurs s'affichent en pastilles de couleur. La couleur se règle sur chaque valeur de l'attribut."
                  options={attributeOptions}
                  value={formState.swatchColorAttributeId}
                  onChange={(value) => setFormState((prev) => ({ ...prev, swatchColorAttributeId: value }))}
                />
              </BlockStack>
            ) : null}
          </BlockStack>
        </Modal.Section>
      </Modal>

      <MediaPickerDialog
        open={isMediaPickerOpen}
        selectedUrl={formState.image || null}
        onClose={() => setIsMediaPickerOpen(false)}
        onSelect={(item) => {
          setFormState((prev) => ({ ...prev, image: item.url }));
          setIsMediaPickerOpen(false);
        }}
      />
    </BlockStack>
  );
}
