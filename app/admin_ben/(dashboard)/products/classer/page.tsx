"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  InlineStack,
  Link,
  ProgressBar,
  Select,
  Spinner,
  Text,
  TextField,
} from "@shopify/polaris";
import { ArrowDownIcon, ArrowUpIcon, RefreshIcon } from "@shopify/polaris-icons";
import { GripVertical } from "lucide-react";

import { getCategories, type Category } from "@/lib/api/categories";
import { getCategoryOrder, saveCategoryOrder, type CategoryOrderItem } from "@/lib/api/products";
import styles from "./classer.module.css";

/** Category options in tree order, children indented under their parent. */
function categoryOptions(categories: Category[]) {
  const byParent = new Map<string, Category[]>();
  for (const category of categories) {
    const key = category.parentCategoryId ?? "";
    byParent.set(key, [...(byParent.get(key) ?? []), category]);
  }
  const rank = (category: Category) => category.position ?? Number.MAX_SAFE_INTEGER;
  const sort = (list: Category[]) =>
    [...list].sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, "fr", { sensitivity: "base" }));
  const options: { label: string; value: string }[] = [];
  const walk = (parentId: string, depth: number, seen: Set<string>) => {
    for (const category of sort(byParent.get(parentId) ?? [])) {
      if (seen.has(category.id)) continue;
      options.push({
        label: `${depth > 0 ? `${"   ".repeat(depth)}↳ ` : ""}${category.title} (${category._count?.products ?? 0})`,
        value: category.id,
      });
      walk(category.id, depth + 1, new Set([...seen, category.id]));
    }
  };
  walk("", 0, new Set());
  return options;
}

function pathOf(categoryId: string, byId: Map<string, Category>) {
  const parts: string[] = [];
  const seen = new Set<string>();
  let cursor: string | null | undefined = categoryId;
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const category = byId.get(cursor);
    if (!category) break;
    parts.unshift(category.title);
    cursor = category.parentCategoryId;
  }
  return parts.join(" \\ ");
}

function money(value: string) {
  const number = Number(value);
  return Number.isFinite(number)
    ? `${number.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
    : "—";
}

export default function ClassProductsPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [original, setOriginal] = useState<CategoryOrderItem[]>([]);
  const [rows, setRows] = useState<CategoryOrderItem[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingRows, setLoadingRows] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [positionDrafts, setPositionDrafts] = useState<Record<string, string>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; after: boolean } | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    let active = true;
    getCategories()
      .then((data) => {
        if (active) setCategories(data);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Impossible de charger les categories.");
      })
      .finally(() => {
        if (active) setLoadingCategories(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const byId = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const options = useMemo(
    () => [{ label: "Choisir une categorie", value: "" }, ...categoryOptions(categories)],
    [categories],
  );

  // The order as it will be saved: the row's place in the list is its position.
  const orderChanged = rows.some((row, index) => row.id !== original[index]?.id);
  // Saving also tidies positions that have gaps or were never set, even when the order was not changed.
  const needsSave = orderChanged || rows.some((row, index) => row.position !== index);
  const movedIds = useMemo(() => {
    const originalIndex = new Map(original.map((row, index) => [row.id, index]));
    return new Set(rows.filter((row, index) => originalIndex.get(row.id) !== index).map((row) => row.id));
  }, [original, rows]);

  const load = async (id: string) => {
    if (!id) {
      setOriginal([]);
      setRows([]);
      return;
    }
    setLoadingRows(true);
    setError(null);
    try {
      const data = await getCategoryOrder(id);
      setOriginal(data.items);
      // Saved order first; products never ranked follow, in the order the server gave them.
      setRows(data.items);
      setPositionDrafts({});
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Impossible de charger les produits.");
      setOriginal([]);
      setRows([]);
    } finally {
      setLoadingRows(false);
    }
  };

  const chooseCategory = (id: string) => {
    if (orderChanged && !window.confirm("Les changements d'ordre non enregistres seront perdus. Continuer ?")) return;
    setCategoryId(id);
    setNotice(null);
    setFilter("");
    void load(id);
  };

  const move = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= rows.length || toIndex >= rows.length) return;
    setRows((current) => {
      const next = [...current];
      const [item] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, item);
      return next;
    });
  };

  const commitPosition = (row: CategoryOrderItem, index: number) => {
    const draft = positionDrafts[row.id];
    if (draft === undefined) return;
    setPositionDrafts((current) => {
      const { [row.id]: _removed, ...rest } = current;
      void _removed;
      return rest;
    });
    const text = draft.trim();
    if (!/^\d+$/.test(text)) return;
    move(index, Math.min(Number(text), rows.length - 1));
  };

  const onDrop = (targetId: string, after: boolean) => {
    if (!dragId || dragId === targetId) return;
    const from = rows.findIndex((row) => row.id === dragId);
    const targetIndex = rows.findIndex((row) => row.id === targetId);
    if (from < 0 || targetIndex < 0) return;
    // Index the dragged row ends up at once it is taken out of the list.
    let to = targetIndex + (after ? 1 : 0);
    if (from < to) to -= 1;
    move(from, to);
  };

  const save = async () => {
    if (!categoryId || saving || !needsSave) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await saveCategoryOrder(categoryId, rows.map((row) => row.id));
      setNotice(`Ordre enregistre pour ${rows.length} produit${rows.length > 1 ? "s" : ""}.`);
      await load(categoryId);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "L'ordre n'a pas pu etre enregistre.");
    } finally {
      setSaving(false);
    }
  };

  const syncFromPrestaShop = async () => {
    if (!categoryId || syncing) return;
    if (orderChanged && !window.confirm("Les changements d'ordre non enregistres seront remplaces par ceux de PrestaShop. Continuer ?")) return;
    setSyncing(true);
    setError(null);
    setNotice(null);
    setSyncProgress({ done: 0, total: 0 });
    let offset = 0;
    let updated = 0;
    try {
      for (;;) {
        const response = await fetch("/frontend-api/admin/prestashop-integration/products/sync-positions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ offset, limit: 100, categoryId }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Synchronisation impossible.");
        offset += data.processed;
        updated += data.updated;
        setSyncProgress({ done: offset, total: data.total });
        if (!data.hasMore || data.processed === 0) break;
      }
      setNotice(`Positions PrestaShop synchronisees : ${updated} produit(s) mis a jour sur ${offset}.`);
      await load(categoryId);
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : "Synchronisation impossible.");
    } finally {
      setSyncing(false);
    }
  };

  const search = filter.trim().toLocaleLowerCase("fr");
  const busy = saving || syncing || loadingRows;

  return (
    <BlockStack gap="400">
      <Card>
        <BlockStack gap="300">
          <BlockStack gap="100">
            <Text as="h2" variant="headingLg">
              Classer les produits
            </Text>
            <Text as="p" tone="subdued">
              Choisissez une categorie, puis glissez les produits (ou utilisez les fleches, ou tapez une position) pour definir leur ordre d&apos;affichage.
            </Text>
          </BlockStack>
          <InlineStack gap="300" blockAlign="end" align="space-between">
            <Box minWidth="320px" width="50%">
              <Select
                label="Selectionnez une categorie"
                options={options}
                value={categoryId}
                onChange={chooseCategory}
                disabled={loadingCategories || busy}
              />
            </Box>
            <InlineStack gap="200">
              <Button icon={RefreshIcon} onClick={syncFromPrestaShop} disabled={!categoryId || busy} loading={syncing}>
                Synchroniser depuis PrestaShop
              </Button>
              <Button onClick={() => void load(categoryId)} disabled={!categoryId || busy || !orderChanged}>
                Annuler les changements
              </Button>
              <Button variant="primary" onClick={save} disabled={!categoryId || busy || !needsSave} loading={saving}>
                Enregistrer l&apos;ordre
              </Button>
            </InlineStack>
          </InlineStack>
          {categoryId ? (
            <InlineStack gap="300" blockAlign="center">
              <Text as="span" tone="subdued">
                {pathOf(categoryId, byId)}
              </Text>
              <Badge tone="info">{`${rows.length} produit${rows.length > 1 ? "s" : ""}`}</Badge>
              {orderChanged ? <Badge tone="attention">Modifications non enregistrees</Badge> : null}
            </InlineStack>
          ) : null}
          {syncing && syncProgress.total > 0 ? (
            <ProgressBar progress={Math.round((syncProgress.done / syncProgress.total) * 100)} size="small" />
          ) : null}
        </BlockStack>
      </Card>

      {error ? <Banner tone="critical" title={error} /> : null}
      {notice ? <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} /> : null}

      {categoryId ? (
        <Card padding="400">
          <BlockStack gap="300">
            <Box maxWidth="360px">
              <TextField
                label="Filtrer la liste"
                labelHidden
                placeholder="Filtrer par nom ou reference"
                value={filter}
                onChange={setFilter}
                autoComplete="off"
                clearButton
                onClearButtonClick={() => setFilter("")}
              />
            </Box>
            {loadingRows ? (
              <Box padding="600">
                <InlineStack align="center">
                  <Spinner accessibilityLabel="Chargement des produits" size="large" />
                </InlineStack>
              </Box>
            ) : rows.length === 0 ? (
              <Box padding="500">
                <Text as="p" tone="subdued">
                  Cette categorie ne contient aucun produit.
                </Text>
              </Box>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th aria-label="Deplacer" />
                      <th>Position</th>
                      <th>Image</th>
                      <th>Nom</th>
                      <th>Reference</th>
                      <th>Prix (HT)</th>
                      <th>Statut</th>
                      <th>Deplacer</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => {
                      const hidden =
                        search.length > 0 &&
                        !row.title.toLocaleLowerCase("fr").includes(search) &&
                        !row.reference.toLocaleLowerCase("fr").includes(search);
                      if (hidden) return null;
                      const dropClass =
                        dropTarget?.id === row.id ? (dropTarget.after ? styles.dropAfter : styles.dropBefore) : "";
                      return (
                        <tr
                          key={row.id}
                          className={[styles.row, dragId === row.id ? styles.dragging : "", movedIds.has(row.id) ? styles.moved : "", dropClass].join(" ")}
                          onDragOver={(event) => {
                            if (!dragId) return;
                            event.preventDefault();
                            const box = event.currentTarget.getBoundingClientRect();
                            setDropTarget({ id: row.id, after: event.clientY > box.top + box.height / 2 });
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            if (dropTarget) onDrop(row.id, dropTarget.after);
                            setDragId(null);
                            setDropTarget(null);
                          }}
                        >
                          <td>
                            <span
                              className={styles.handle}
                              draggable={!busy}
                              role="img"
                              aria-label={`Glisser ${row.title}`}
                              onDragStart={(event) => {
                                event.dataTransfer.effectAllowed = "move";
                                event.dataTransfer.setData("text/plain", row.id);
                                setDragId(row.id);
                              }}
                              onDragEnd={() => {
                                setDragId(null);
                                setDropTarget(null);
                              }}
                            >
                              <GripVertical size={18} aria-hidden="true" />
                            </span>
                          </td>
                          <td>
                            <div
                              className={styles.position}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") (event.target as HTMLInputElement).blur();
                              }}
                            >
                              <TextField
                                label={`Position de ${row.title}`}
                                labelHidden
                                size="slim"
                                type="number"
                                min={0}
                                autoComplete="off"
                                value={positionDrafts[row.id] ?? String(index)}
                                onChange={(value) => setPositionDrafts((current) => ({ ...current, [row.id]: value }))}
                                onBlur={() => commitPosition(row, index)}
                                disabled={busy}
                              />
                            </div>
                          </td>
                          <td>
                            {row.image ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img className={styles.thumb} src={row.image} alt="" loading="lazy" />
                            ) : (
                              <span className={styles.thumb} />
                            )}
                          </td>
                          <td>
                            <div className={styles.title} title={row.title}>
                              <Link url={`/admin_ben/products/add_product?id=${row.id}`} removeUnderline>
                                {row.title}
                              </Link>
                            </div>
                          </td>
                          <td>{row.reference || "—"}</td>
                          <td>{money(row.price)}</td>
                          <td>
                            <Badge tone={row.status === "PUBLIC" ? "success" : undefined}>
                              {row.status === "PUBLIC" ? "En ligne" : "Hors ligne"}
                            </Badge>
                          </td>
                          <td>
                            <InlineStack gap="100" wrap={false}>
                              <Button
                                icon={ArrowUpIcon}
                                accessibilityLabel={`Monter ${row.title}`}
                                disabled={busy || index === 0}
                                onClick={() => move(index, index - 1)}
                              />
                              <Button
                                icon={ArrowDownIcon}
                                accessibilityLabel={`Descendre ${row.title}`}
                                disabled={busy || index === rows.length - 1}
                                onClick={() => move(index, index + 1)}
                              />
                            </InlineStack>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </BlockStack>
        </Card>
      ) : null}
    </BlockStack>
  );
}
