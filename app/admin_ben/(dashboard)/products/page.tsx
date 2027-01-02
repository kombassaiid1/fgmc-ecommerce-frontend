"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import {
  Copy,
  Download,
  Eye,
  ImageIcon,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { getCategories, type Category } from "@/lib/api/categories";
import {
  createProduct,
  deleteProduct,
  exportMondialTissus,
  getProductCreators,
  getProducts,
  getProductForAdmin,
  updateProduct,
  type ProductListItem,
} from "@/lib/api/products";
import { CategoryFilterCombobox, flattenTree } from "@/components/admin/category-filter-combobox";
import { acceptsBackorders, isBlockedStatus, isOnOrderStatus, isUnavailableStatus, stockStatusLabel } from "@/lib/stock-status";
import { pmFonts } from "./fonts";
import { Modal } from "./modal";
import { SparePartsDialog } from "./spare-parts-dialog";
import { TapePager } from "./tape-pager";
import "./products-table.css";

const PAGE_SIZE = 50;

type Filters = {
  name: string;
  reference: string;
  category: string;
  minPrice: string;
  maxPrice: string;
  minQuantity: string;
  maxQuantity: string;
  status: "" | "PUBLIC" | "DRAFT";
};

function stockFor(product: ProductListItem) {
  const variants = product.combinaisons ?? [];
  if (variants.length) {
    return variants.reduce(
      (sum, variant) => sum + (variant.isActive === false ? 0 : Number(variant.qty) || 0),
      0,
    );
  }
  return Number(product.qty) || 0;
}

type StockState = { tone: "ok" | "wait" | "out"; label: string };

/** Same rule as the product page: the quantity decides, the stock status only when there is none. */
function lineState(qty: string | null | undefined, status: string | undefined, backorders: boolean): StockState {
  const label = stockStatusLabel(status);
  if (isBlockedStatus(status)) return { tone: "out", label: label ?? "Rupture de stock" };
  if (isOnOrderStatus(status)) return { tone: "wait", label: label ?? "Sur commande" };
  const quantity = Number.parseInt(String(qty ?? ""), 10);
  if (Number.isFinite(quantity) ? quantity > 0 : !isUnavailableStatus(status)) return { tone: "ok", label: "En stock" };
  if (backorders) return { tone: "wait", label: "Commandable sans stock" };
  return { tone: "out", label: (isUnavailableStatus(status) && label) || "Rupture de stock" };
}

/** What a customer can buy. With combinations, one available combination keeps the product available. */
function stockStateFor(product: ProductListItem): StockState & { detail?: string } {
  const variants = (product.combinaisons ?? []).filter((variant) => variant.isActive !== false);
  // A blocked product blocks all its combinations.
  if (!variants.length || isBlockedStatus(product.stockStatus)) {
    // Combinations that are all switched off leave nothing to buy.
    if (!variants.length && product.combinaisons?.length) return { tone: "out", label: "Rupture de stock" };
    return lineState(product.qty, product.stockStatus, acceptsBackorders(product.allowBackorders));
  }
  const states = variants.map((variant) => lineState(variant.qty, variant.stockStatus || product.stockStatus, acceptsBackorders(product.allowBackorders)));
  const best = states.find((state) => state.tone === "ok") ?? states.find((state) => state.tone === "wait") ?? states[0];
  const out = states.filter((state) => state.tone === "out").length;
  return {
    ...best,
    detail: out > 0 && out < states.length ? `${out} déclinaison${out > 1 ? "s" : ""} sur ${states.length} en rupture` : undefined,
  };
}

function priceWithTax(product: ProductListItem) {
  const price = Number(product.price) || 0;
  const rate = Number(product.taxRelation?.rate) || 0;
  return price * (1 + rate / 100);
}

function money(value: number) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
  }).format(value);
}

/** Unique suffix for the slug and SKU of a duplicated product. */
function copySuffix() {
  return `copie-${Date.now().toString(36)}`;
}

function matchesRange(value: number, min: string, max: string) {
  return (!min || value >= Number(min)) && (!max || value <= Number(max));
}

const STATUS_FILTERS: Array<{ label: string; value: Filters["status"] }> = [
  { label: "Tous", value: "" },
  { label: "En ligne", value: "PUBLIC" },
  { label: "Hors ligne", value: "DRAFT" },
];

/* -------------------------------------------------------------------------- */
/* Filters in the URL                                                         */
/* -------------------------------------------------------------------------- */

// The list's filters and page live in the query string, so a reload (or a shared
// link) shows the same results. Only non-empty values are written.
type ListState = { filters: Filters; categorySearch: string; page: number };

const PARAM = {
  name: "q",
  reference: "ref",
  category: "category",
  minPrice: "minPrice",
  maxPrice: "maxPrice",
  minQuantity: "minQty",
  maxQuantity: "maxQty",
  status: "status",
  categorySearch: "catq",
  page: "page",
} as const;

/** Keeps what a number field can hold (digits, a decimal separator, a minus). */
function cleanNumber(value: string | null) {
  return (value ?? "").replace(/[^\d.,-]/g, "");
}

function parseListState(params: URLSearchParams): ListState {
  const status = params.get(PARAM.status);
  const page = Number.parseInt(params.get(PARAM.page) ?? "", 10);
  return {
    filters: {
      name: params.get(PARAM.name) ?? "",
      reference: params.get(PARAM.reference) ?? "",
      category: params.get(PARAM.category) ?? "",
      minPrice: cleanNumber(params.get(PARAM.minPrice)),
      maxPrice: cleanNumber(params.get(PARAM.maxPrice)),
      minQuantity: cleanNumber(params.get(PARAM.minQuantity)),
      maxQuantity: cleanNumber(params.get(PARAM.maxQuantity)),
      status: status === "PUBLIC" || status === "DRAFT" ? status : "",
    },
    categorySearch: params.get(PARAM.categorySearch) ?? "",
    page: Number.isFinite(page) && page > 1 ? page : 1,
  };
}

function buildQuery({ filters, categorySearch, page }: ListState) {
  const params = new URLSearchParams();
  const set = (key: string, value: string) => {
    if (value.trim()) params.set(key, value);
  };
  set(PARAM.name, filters.name);
  set(PARAM.reference, filters.reference);
  set(PARAM.category, filters.category);
  set(PARAM.minPrice, filters.minPrice);
  set(PARAM.maxPrice, filters.maxPrice);
  set(PARAM.minQuantity, filters.minQuantity);
  set(PARAM.maxQuantity, filters.maxQuantity);
  set(PARAM.status, filters.status);
  set(PARAM.categorySearch, categorySearch);
  if (page > 1) params.set(PARAM.page, String(page));
  return params.toString();
}

function ProductsRoute() {
  const searchParams = useSearchParams();
  const query = searchParams.toString();

  // Every query string the list has written itself. Next.js reports a change to the
  // URL a little after the list makes it, and quick typing can leave a couple in
  // flight, so a query is "ours" if it is any of these.
  const written = useRef(new Set<string>([query]));
  const [epoch, setEpoch] = useState(0);
  const handleQueryWritten = useCallback((next: string) => {
    written.current.add(next);
  }, []);

  // Any other query comes from outside (a menu link back to /admin_ben/products, the
  // browser's back button): restart the list from the new URL.
  useEffect(() => {
    if (written.current.has(query)) return;
    written.current = new Set([query]);
    setEpoch((current) => current + 1);
  }, [query]);

  return (
    <AdminProductsList
      key={epoch}
      initial={parseListState(new URLSearchParams(query))}
      onQueryWritten={handleQueryWritten}
    />
  );
}

export default function AdminProductsListPage() {
  return (
    <Suspense fallback={null}>
      <ProductsRoute />
    </Suspense>
  );
}

function AdminProductsList({
  initial,
  onQueryWritten,
}: {
  initial: ListState;
  onQueryWritten: (query: string) => void;
}) {
  const [items, setItems] = useState<ProductListItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [productsToDelete, setProductsToDelete] = useState<ProductListItem[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(initial.page);
  const [filters, setFilters] = useState<Filters>(initial.filters);
  const [categorySearch, setCategorySearch] = useState(initial.categorySearch);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sparePartsTarget, setSparePartsTarget] = useState<ProductListItem | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const listTop = useRef<HTMLDivElement>(null);
  const nameSearch = useRef<HTMLInputElement>(null);
  // The product whose photo is shown large.
  const [zoomed, setZoomed] = useState<ProductListItem | null>(null);

  // "/" jumps to the name search, unless something is already being typed.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      nameSearch.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const mutationBusy = saving || bulkDeleting || actionBusyId !== null || statusBusyId !== null;
  const [meta, setMeta] = useState({
    total: 0,
    page: 1,
    limit: PAGE_SIZE,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });

  // Who added each product on screen. The list still works if this cannot be read.
  const [creators, setCreators] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!items.length) return;
    let active = true;
    getProductCreators(items.map((item) => item.id))
      .then((found) => {
        if (active) setCreators(found);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [items]);

  useEffect(() => {
    getCategories()
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    let active = true;
    const timeout = setTimeout(async () => {
      setLoading(true);
      setSelectedIds([]);
      setError(null);
      try {
        const response = await getProducts({
          page,
          limit: PAGE_SIZE,
          sort: "added",
          search: filters.name.trim() || undefined,
          reference: filters.reference.trim() || undefined,
          categoryId: filters.category || undefined,
          status: filters.status || undefined,
          });
        if (!active) return;
        // A link or bookmark can point past the last page: show the last one instead.
        const lastPage = Math.max(1, response.meta.totalPages);
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setItems(response.data);
        setMeta(response.meta);
        setSelectedIds([]);
      } catch (loadError) {
        if (!active) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Impossible de charger les produits.",
        );
      } finally {
        if (active) setLoading(false);
      }
    }, 220);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [page, filters.name, filters.reference, filters.category, filters.status, refreshKey]);

  // Keep the URL in step with the filters. replaceState (not router.replace) updates
  // the address without a server round trip or a new history entry, and Next.js
  // still sees it through useSearchParams.
  useEffect(() => {
    const query = buildQuery({ filters, categorySearch, page });
    if (query === window.location.search.replace(/^\?/, "")) return;
    onQueryWritten(query);
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
  }, [filters, categorySearch, page, onQueryWritten]);

  const visibleItems = useMemo(() => {
    const categoryQuery = categorySearch.trim().toLocaleLowerCase("fr");
    return items.filter((product) => {
      const categoriesText = (product.categories ?? [])
        .map((item) => item.category?.title ?? "")
        .join(" ")
        .toLocaleLowerCase("fr");
      return (
        (!categoryQuery || categoriesText.includes(categoryQuery)) &&
        matchesRange(Number(product.price) || 0, filters.minPrice, filters.maxPrice) &&
        matchesRange(stockFor(product), filters.minQuantity, filters.maxQuantity)
      );
    });
  }, [items, filters.minPrice, filters.maxPrice, filters.minQuantity, filters.maxQuantity, categorySearch]);

  const updateFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setSelectedIds([]);
    if (page !== 1 || key === "name" || key === "reference" || key === "category" || key === "status") {
      setLoading(true);
    }
    setPage(1);
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const refreshProducts = () => {
    setLoading(true);
    setSelectedIds([]);
    setRefreshKey((key) => key + 1);
  };

  const changePage = (nextPage: number) => {
    if (nextPage === page) return;
    // The pager sits under 50 rows: bring the top of the new page into view.
    listTop.current?.scrollIntoView({ block: "start" });
    setLoading(true);
    setSelectedIds([]);
    setPage(nextPage);
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((selected) => selected !== id) : [...current, id],
    );
  };

  const allVisibleSelected = visibleItems.length > 0 && visibleItems.every((item) => selectedIds.includes(item.id));
  const someVisibleSelected = visibleItems.some((item) => selectedIds.includes(item.id));

  const toggleAllVisible = () => {
    setSelectedIds((current) =>
      allVisibleSelected
        ? current.filter((id) => !visibleItems.some((item) => item.id === id))
        : Array.from(new Set([...current, ...visibleItems.map((item) => item.id)])),
    );
  };

  const applyBulkAction = async (status: "PUBLIC" | "DRAFT") => {
    if (selectedIds.length === 0 || mutationBusy || loading) return;
    setSaving(true);
    setError(null);
    try {
      await Promise.all(
        selectedIds.map((id) => updateProduct(id, { status })),
      );
      setSelectedIds([]);
      refreshProducts();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "La mise à jour a échoué.");
    } finally {
      setSaving(false);
    }
  };

  // The selected products, or without a selection every product matching the filters.
  const exportForMondialTissus = async () => {
    setError(null);
    // These filters only narrow the page on screen: the server cannot apply them to a full export.
    const pageOnlyFilter = [categorySearch, filters.minPrice, filters.maxPrice, filters.minQuantity, filters.maxQuantity].some((value) => value.trim());
    if (!selectedIds.length && pageOnlyFilter) {
      setError("Les filtres recherche de catégorie, prix et quantité ne s’appliquent qu’à la page affichée. Sélectionnez les produits à exporter, ou effacez ces filtres.");
      return;
    }
    setExporting(true);
    try {
      const file = await exportMondialTissus(
        selectedIds.length
          ? { ids: selectedIds }
          : {
              search: filters.name.trim() || undefined,
              reference: filters.reference.trim() || undefined,
              categoryId: filters.category || undefined,
              status: filters.status || undefined,
            },
      );
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `mondialtissus-products-fr_FR-${new Date().toISOString().slice(0, 10)}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "L'export a échoué.");
    } finally {
      setExporting(false);
    }
  };

  const toggleProductStatus = async (product: ProductListItem) => {
    const status = product.status === "PUBLIC" ? "DRAFT" : "PUBLIC";
    setStatusBusyId(product.id);
    setError(null);
    try {
      await updateProduct(product.id, { status });
      setItems((current) => current.map((item) => item.id === product.id ? { ...item, status } : item));
      refreshProducts();
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "La mise a jour du statut a echoue.");
    } finally {
      setStatusBusyId(null);
    }
  };

  const duplicateProduct = async (id: string) => {
    setActionBusyId(id);
    setError(null);
    try {
      const product = await getProductForAdmin(id);
      const suffix = copySuffix();
      const categoryIds = (product.categories ?? [])
        .map((item) => item.categoryId ?? item.category?.id ?? "")
        .filter(Boolean);
      await createProduct({
        title: `${product.title} (copie)`,
        slug: `${product.slug}-${suffix}`,
        description: product.description ?? "",
        shortDescription: product.shortDescription ?? "",
        images: product.images ?? [],
        price: product.price ?? "0",
        taxId: product.taxId ?? undefined,
        tag: product.tag ?? "-",
        sku: product.sku ? `${product.sku}-${suffix}` : suffix,
        qty: product.qty ?? "0",
        stockStatus: product.stockStatus ?? "instock",
        allowBackorders: product.allowBackorders ?? "no",
        lowStockThreshold: product.lowStockThreshold ?? "0",
        brandId: product.brandId,
        status: "DRAFT",
        reference: product.reference ?? null,
        metaTitle: product.metaTitle ?? null,
        metaDescription: product.metaDescription ?? null,
        metaKeywords: product.metaKeywords ?? null,
        sparePartIds: product.sparePartIds ?? [],
        associatedIds: product.associatedIds ?? [],
        attachments: product.attachments ?? [],
        categoryIds,
        mainCategoryId: product.mainCategoryId ?? categoryIds[0] ?? null,
        attributeTerms: product.attributes ?? [],
        specificPrices: product.specificPrices ?? [],
        combinaisons: (product.combinaisons ?? []).map((variant, index) => ({
          ...variant,
          id: undefined,
          sku: variant.sku ? `${variant.sku}-${suffix}-${index + 1}` : undefined,
        })),
      });
      toast.success(`« ${product.title} » dupliqué en brouillon.`);
      refreshProducts();
    } catch (duplicateError) {
      setError(duplicateError instanceof Error ? duplicateError.message : "La duplication a échoué.");
    } finally {
      setActionBusyId(null);
    }
  };

  const removeSelectedProducts = async () => {
    if (productsToDelete.length === 0 || mutationBusy) return;
    setBulkDeleting(true);
    setError(null);

    try {
      const results = await Promise.allSettled(
        productsToDelete.map((product) => deleteProduct(product.id)),
      );
      const deletedIds = new Set(
        productsToDelete
          .filter((_, index) => results[index].status === "fulfilled")
          .map((product) => product.id),
      );
      const failures = results.filter((result) => result.status === "rejected");
      const total = Math.max(0, meta.total - deletedIds.size);
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const nextPage = Math.min(page, totalPages);

      setItems((current) => current.filter((product) => !deletedIds.has(product.id)));
      setSelectedIds((current) => current.filter((id) => !deletedIds.has(id)));
      setMeta((current) => ({
        ...current,
        total,
        totalPages,
        page: nextPage,
        hasPreviousPage: nextPage > 1,
        hasNextPage: nextPage < totalPages,
      }));
      if (deletedIds.size > 0) {
        toast.success(`${deletedIds.size} produit${deletedIds.size > 1 ? "s" : ""} supprimé${deletedIds.size > 1 ? "s" : ""}.`);
      }
      if (failures.length > 0) {
        setSelectedIds(productsToDelete.filter((product) => !deletedIds.has(product.id)).map((product) => product.id));
        const reason = failures[0].reason;
        const detail = reason instanceof Error ? ` ${reason.message}` : "";
        setError(`${failures.length} produit${failures.length > 1 ? "s n’ont" : " n’a"} pas pu être supprimé${failures.length > 1 ? "s" : ""}. Les produits concernés restent sélectionnés pour réessayer.${detail}`);
      } else {
        setSelectedIds([]);
        if (nextPage !== page) {
          changePage(nextPage);
        } else {
          refreshProducts();
        }
      }
    } finally {
      setBulkDeleting(false);
      setProductsToDelete([]);
    }
  };

  const productPreviewUrl = (product: ProductListItem) => {
    const mainCategory = product.categories?.find(
      (entry) => (entry.categoryId ?? entry.category?.id) === product.mainCategoryId,
    )?.category;
    const category = mainCategory ?? product.categories?.[0]?.category;
    // ".html" tells a product without category (/name.html) from a category (/name).
    return category?.slug ? `/${category.slug}/${product.slug}.html` : `/${product.slug}.html`;
  };

  /* ---------------------------------------------------------------------- */
  /* Page                                                                   */
  /* ---------------------------------------------------------------------- */

  const filtered = Object.values(filters).some((value) => value.trim()) || Boolean(categorySearch.trim());
  const busy = loading || mutationBusy;
  const selectionCount = selectedIds.length;
  const plural = selectionCount > 1 ? "s" : "";
  const count = (value: number) => value.toLocaleString("fr-FR");

  const clearFilters = () => {
    setLoading(true);
    setSelectedIds([]);
    setPage(1);
    setFilters(parseListState(new URLSearchParams()).filters);
    setCategorySearch("");
  };

  const copyReference = async (reference: string) => {
    try {
      await navigator.clipboard.writeText(reference);
      toast.success(`Référence ${reference} copiée.`);
    } catch {
      toast.error("La référence n’a pas pu être copiée.");
    }
  };

  const rangeField = (key: "minPrice" | "maxPrice" | "minQuantity" | "maxQuantity", label: string, placeholder: string) => (
    <input
      type="text"
      inputMode={key.endsWith("Price") ? "decimal" : "numeric"}
      className="pm-input"
      aria-label={label}
      placeholder={placeholder}
      autoComplete="off"
      value={filters[key]}
      onChange={(event) => updateFilter(key, event.target.value)}
    />
  );

  return (
    <div className={`pm ${pmFonts}`} ref={listTop}>
      <header className="pm-mat">
        <div className="pm-mat-title">
          <h1>Produits</h1>
          <p role="status">
            {meta.total === 0 ? (
              loading ? "Chargement…" : "Aucun produit"
            ) : (
              <>
                <strong>{count(meta.total)}</strong>
                <span>
                  {`${count((meta.page - 1) * meta.limit + 1)} à ${count(Math.min(meta.page * meta.limit, meta.total))} affichés`}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="pm-mat-actions">
          <Link href="/admin_ben/products/add_product" className="pm-btn is-thread">
            <Plus aria-hidden="true" />
            Ajouter un produit
          </Link>
          <button
            type="button"
            className="pm-btn is-ghost"
            disabled={busy || exporting || meta.total === 0 || selectionCount > 0}
            onClick={() => void exportForMondialTissus()}
          >
            {exporting && !selectionCount ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
            Exporter Mondial Tissus
          </button>
        </div>
        <div className="pm-mat-tools">
          <CategoryFilterCombobox
            categories={categories}
            disabled={bulkDeleting}
            value={filters.category}
            onChange={(value) => updateFilter("category", value)}
          />
          <button type="button" className="pm-btn is-ghost" disabled={busy} onClick={refreshProducts}>
            <RefreshCw className={loading ? "pm-spin" : undefined} aria-hidden="true" />
            Actualiser
          </button>
        </div>
      </header>

      {error ? (
        <p className="pm-alert" role="alert">
          {error}
        </p>
      ) : null}

      <section className="pm-panel">
        {filtered ? (
          <div className="pm-filtered">
            <span>
              {visibleItems.length === items.length
                ? "Liste filtrée"
                : `${visibleItems.length} sur ${items.length} produits de cette page correspondent`}
            </span>
            <button type="button" className="pm-link" onClick={clearFilters}>
              Effacer les filtres
            </button>
          </div>
        ) : null}

        <div className="pm-scroll">
          <table className="pm-table" aria-busy={loading}>
            <thead>
              <tr>
                <th scope="col" className="pm-col-check">
                  <input
                    type="checkbox"
                    className="pm-check"
                    aria-label="Tout sélectionner sur cette page"
                    ref={(node) => {
                      if (node) node.indeterminate = someVisibleSelected && !allVisibleSelected;
                    }}
                    checked={allVisibleSelected}
                    disabled={busy || visibleItems.length === 0}
                    onChange={toggleAllVisible}
                  />
                </th>
                <th scope="col">Produit</th>
                <th scope="col">Catégorie</th>
                <th scope="col" className="pm-col-amount">Prix TTC</th>
                <th scope="col" className="pm-col-amount">Stock</th>
                <th scope="col">Statut</th>
                <th scope="col" className="pm-col-actions">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
              <tr className="pm-filter-row">
                <th className="pm-filter-empty" />
                <th>
                  <div className="pm-filter-pair is-product">
                    <input
                      ref={nameSearch}
                      type="text"
                      className="pm-input"
                      aria-label="Rechercher un nom (raccourci : /)"
                      placeholder="Rechercher nom   /"
                      autoComplete="off"
                      value={filters.name}
                      onChange={(event) => updateFilter("name", event.target.value)}
                    />
                    <input
                      type="text"
                      className="pm-input"
                      aria-label="Rechercher une référence"
                      placeholder="Rechercher réf."
                      autoComplete="off"
                      value={filters.reference}
                      onChange={(event) => updateFilter("reference", event.target.value)}
                    />
                  </div>
                </th>
                <th>
                  <input
                    type="text"
                    className="pm-input"
                    aria-label="Rechercher une catégorie"
                    placeholder="Rechercher catégorie"
                    autoComplete="off"
                    value={categorySearch}
                    onChange={(event) => {
                      setSelectedIds([]);
                      setCategorySearch(event.target.value);
                    }}
                  />
                </th>
                <th className="pm-col-amount">
                  <div className="pm-filter-pair is-range" data-label="Prix HT">
                    {rangeField("minPrice", "Prix HT minimum", "Min")}
                    {rangeField("maxPrice", "Prix HT maximum", "Max")}
                  </div>
                </th>
                <th className="pm-col-amount">
                  <div className="pm-filter-pair is-range" data-label="Quantité">
                    {rangeField("minQuantity", "Quantité minimum", "Min")}
                    {rangeField("maxQuantity", "Quantité maximum", "Max")}
                  </div>
                </th>
                <th>
                  <select
                    className="pm-input pm-status-select"
                    aria-label="Filtrer par statut"
                    value={filters.status}
                    onChange={(event) => updateFilter("status", event.target.value as Filters["status"])}
                  >
                    {STATUS_FILTERS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </th>
                <th className="pm-col-actions">
                  <button type="button" className="pm-btn" disabled={busy} onClick={refreshProducts}>
                    <Search aria-hidden="true" />
                    Rechercher
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((product) => {
                const categoryNames = (product.categories ?? [])
                  .map((item) => item.category?.title)
                  .filter(Boolean)
                  .join(", ");
                const online = product.status === "PUBLIC";
                const stock = stockFor(product);
                const stockState = stockStateFor(product);
                const reference = product.reference || product.sku;
                const editUrl = `/admin_ben/products/add_product?id=${product.id}`;
                const selected = selectedIds.includes(product.id);
                return (
                  <tr key={product.id} className={selected ? "is-selected" : undefined}>
                    <td className="pm-col-check">
                      <input
                        type="checkbox"
                        className="pm-check"
                        aria-label={`Sélectionner ${product.title}`}
                        checked={selected}
                        disabled={busy}
                        onChange={() => toggleSelected(product.id)}
                      />
                    </td>
                    <td className="pm-col-product">
                      <div className="pm-product">
                        {product.images?.[0] ? (
                          <button
                            type="button"
                            className="pm-photo"
                            aria-label={`Agrandir la photo de ${product.title}`}
                            onClick={() => setZoomed(product)}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element -- shop images come from any host */}
                            <img src={product.images[0]} alt="" width={76} height={76} loading="lazy" />
                          </button>
                        ) : (
                          <span className="pm-photo is-empty">
                            <ImageIcon aria-hidden="true" />
                          </span>
                        )}
                        <div>
                          <Link href={editUrl}>{product.title}</Link>
                          {reference ? (
                            <button
                              type="button"
                              className="pm-ref"
                              aria-label={`Copier la référence ${reference}`}
                              title="Copier la référence"
                              onClick={() => void copyReference(reference)}
                            >
                              {reference}
                              <Copy aria-hidden="true" />
                            </button>
                          ) : (
                            <span className="pm-muted">Sans référence</span>
                          )}
                          {creators[product.id] ? (
                            <span className="pm-muted">Créé par {creators[product.id]}</span>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td data-label="Catégorie" className="pm-col-category">
                      {categoryNames || <span className="pm-muted">Aucune</span>}
                    </td>
                    <td data-label="Prix TTC" className="pm-col-amount">
                      <strong>{money(priceWithTax(product))}</strong>
                      <span className="pm-muted">{money(Number(product.price) || 0)} HT</span>
                    </td>
                    <td data-label="Stock" className="pm-col-amount">
                      <strong>{count(stock)}</strong>
                      <span className={`pm-stock is-${stockState.tone}`}>{stockState.label}</span>
                      {stockState.detail ? <span className="pm-muted">{stockState.detail}</span> : null}
                    </td>
                    <td data-label="Statut">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={online}
                        aria-label={`${product.title} en ligne`}
                        className="pm-switch"
                        disabled={mutationBusy}
                        onClick={() => void toggleProductStatus(product)}
                      >
                        <span aria-hidden="true" />
                        {online ? "En ligne" : "Hors ligne"}
                      </button>
                    </td>
                    <td className="pm-col-actions">
                      <Link href={editUrl} className="pm-icon-btn" aria-label={`Modifier ${product.title}`} title="Modifier">
                        <Pencil aria-hidden="true" />
                      </Link>
                      <DropdownMenu.Root modal={false}>
                        <DropdownMenu.Trigger asChild>
                          <button
                            type="button"
                            className="pm-icon-btn"
                            aria-label={`Plus d’actions pour ${product.title}`}
                            disabled={mutationBusy}
                          >
                            {actionBusyId === product.id ? (
                              <Loader2 className="pm-spin" aria-hidden="true" />
                            ) : (
                              <MoreHorizontal aria-hidden="true" />
                            )}
                          </button>
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                          <DropdownMenu.Content className={`pm pm-menu ${pmFonts}`} align="end" sideOffset={4}>
                            <DropdownMenu.Item asChild>
                              <a href={productPreviewUrl(product)} target="_blank" rel="noopener noreferrer">
                                <Eye aria-hidden="true" />
                                Aperçu
                              </a>
                            </DropdownMenu.Item>
                            <DropdownMenu.Item onSelect={() => void duplicateProduct(product.id)}>
                              <Copy aria-hidden="true" />
                              Dupliquer
                            </DropdownMenu.Item>
                            <DropdownMenu.Item onSelect={() => setSparePartsTarget(product)}>
                              <Wrench aria-hidden="true" />
                              Pièces de rechange
                            </DropdownMenu.Item>
                            <DropdownMenu.Item className="is-danger" onSelect={() => setProductsToDelete([product])}>
                              <Trash2 aria-hidden="true" />
                              Supprimer
                            </DropdownMenu.Item>
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    </td>
                  </tr>
                );
              })}
              {loading && visibleItems.length === 0
                ? Array.from({ length: 8 }, (_, index) => (
                    <tr key={index} className="pm-skeleton" aria-hidden="true">
                      <td colSpan={7}>
                        <span />
                      </td>
                    </tr>
                  ))
                : null}
            </tbody>
          </table>
        </div>

        {!loading && visibleItems.length === 0 ? (
          <div className="pm-empty">
            <p>{filtered ? "Aucun produit ne correspond à ces filtres." : "Aucun produit pour le moment."}</p>
            {filtered ? (
              <button type="button" className="pm-btn" onClick={clearFilters}>
                Effacer les filtres
              </button>
            ) : null}
          </div>
        ) : null}

        {selectionCount > 0 ? (
          <div className="pm-selection">
            <strong role="status">
              {selectionCount} produit{plural} sélectionné{plural}
            </strong>
            <button type="button" className="pm-btn" disabled={busy} onClick={() => void applyBulkAction("PUBLIC")}>
              Mettre en ligne
            </button>
            <button type="button" className="pm-btn" disabled={busy} onClick={() => void applyBulkAction("DRAFT")}>
              Mettre hors ligne
            </button>
            <button type="button" className="pm-btn" disabled={busy || exporting} onClick={() => void exportForMondialTissus()}>
              {exporting ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
              Exporter
            </button>
            <button
              type="button"
              className="pm-btn is-danger"
              disabled={busy}
              onClick={() => setProductsToDelete(items.filter((product) => selectedIds.includes(product.id)))}
            >
              <Trash2 aria-hidden="true" />
              Supprimer
            </button>
            <button type="button" className="pm-link" onClick={() => setSelectedIds([])}>
              Tout désélectionner
            </button>
          </div>
        ) : null}

        {meta.totalPages > 1 ? (
          <TapePager page={meta.page} totalPages={meta.totalPages} disabled={busy} onChange={changePage} />
        ) : null}
      </section>

      {productsToDelete.length > 0 ? (
        <Modal
          title={
            productsToDelete.length === 1
              ? "Supprimer ce produit ?"
              : `Supprimer ${productsToDelete.length} produits ?`
          }
          busy={bulkDeleting}
          onClose={() => setProductsToDelete([])}
          footer={
            <>
              <button type="button" className="pm-btn" disabled={bulkDeleting} onClick={() => setProductsToDelete([])}>
                Annuler
              </button>
              <button
                type="button"
                className="pm-btn is-destroy"
                disabled={bulkDeleting}
                onClick={() => void removeSelectedProducts()}
              >
                {bulkDeleting ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                Supprimer
              </button>
            </>
          }
        >
          <p>
            {productsToDelete.length === 1
              ? `« ${productsToDelete[0].title} » sera supprimé définitivement. Cette action est irréversible.`
              : `Les ${productsToDelete.length} produits sélectionnés seront supprimés définitivement. Cette action est irréversible.`}
          </p>
        </Modal>
      ) : null}

      {zoomed ? (
        <Modal
          title={zoomed.title}
          onClose={() => setZoomed(null)}
          footer={
            <Link href={`/admin_ben/products/add_product?id=${zoomed.id}`} className="pm-btn is-primary">
              <Pencil aria-hidden="true" />
              Modifier ce produit
            </Link>
          }
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- shop images come from any host */}
          <img className="pm-zoom" src={zoomed.images[0]} alt={zoomed.title} />
        </Modal>
      ) : null}

      {sparePartsTarget ? (
        <SparePartsDialog
          key={sparePartsTarget.id}
          title={`Pièces de rechange de « ${sparePartsTarget.title} »`}
          productId={sparePartsTarget.id}
          categories={flattenTree(categories)}
          onClose={() => setSparePartsTarget(null)}
          onSave={async (ids) => {
            await updateProduct(sparePartsTarget.id, { sparePartIds: ids });
            toast.success(`Pièces de rechange de « ${sparePartsTarget.title} » enregistrées.`);
            setSparePartsTarget(null);
          }}
        />
      ) : null}
    </div>
  );
}
