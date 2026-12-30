"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Banner, BlockStack, Modal, Text } from "@shopify/polaris";

import { MediaPickerDialog } from "@/components/admin/media-picker-dialog";
import { getCategories, type Category } from "@/lib/api/categories";
import { AttachmentsEditor } from "@/components/admin/attachments-editor";
import { ProductLinkTargets } from "@/components/admin/product-link-targets";
import { getBrands, type Brand } from "@/lib/api/brands";
import { createAttribute, createTerm, getAttributes, type Attribute } from "@/lib/api/attributes";
import { getTaxes, type Tax } from "@/lib/api/taxes";
import { getAdminSettings } from "@/lib/api/settings";
import { ArrowLeft, ExternalLink, Loader2, Plus, RefreshCw, Save } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { pmFonts } from "../fonts";
import "../products-table.css";
import "./product-editor.css";
import { BasicTab } from "./basic-tab";
import { QtyTab } from "./qty-tab";
import { CombinationsTab, type DraftVariant, type DraftVariantOption } from "./combinations-tab";
import { flattenTree } from "@/components/admin/category-filter-combobox";
import { CategoryPicker } from "./category-picker";
import { ProductPicker } from "./product-picker";
import { shippingAdmin, type ProductShippingInput } from "@/lib/api/shipping-admin";
import { EMPTY_PRODUCT_SHIPPING, ProductShippingTab } from "./product-shipping-tab";
import { ProductAttributesTab } from "./product-attributes-tab";
import { ProductPriceTab } from "./product-price-tab";
import { ProductImages } from "./product-images";
import { SeoTab } from "./seo-tab";
import { HistoryTab } from "./history-tab";
import { ensureOwnerFolder, type MediaOwner, deleteUnusedMedia } from "@/lib/api/media";
import { createProduct, getProductForAdmin, updateProduct, type ProductAttachment, type SpecificPriceRule } from "@/lib/api/products";

type ProductFormState = {
  title: string;
  slug: string;
  description: string;
  shortDescription: string;
  price: string;
  tag: string;
  sku: string;
  qty: string;
  stockStatus: string;
  allowBackorders: string;
  lowStockThreshold: string;
  brandId: string;
  taxId: string;
  status: "DRAFT" | "PUBLIC";
  reference: string;
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string;
};

const EMPTY_FORM: ProductFormState = {
  title: "",
  slug: "",
  description: "",
  shortDescription: "",
  price: "0",
  tag: "-",
  sku: "",
  qty: "0",
  stockStatus: "instock",
  allowBackorders: "no",
  lowStockThreshold: "0",
  brandId: "",
  taxId: "",
  status: "DRAFT",
  reference: "",
  metaTitle: "",
  metaDescription: "",
  metaKeywords: "",
};

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function normalizeSearchValue(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function buildCategoryChildrenMap(items: Category[]) {
  const map = new Map<string, Category[]>();
  for (const item of items) {
    const parentKey = item.parentCategoryId ?? "__root__";
    const group = map.get(parentKey) ?? [];
    group.push(item);
    map.set(parentKey, group);
  }
  map.forEach((group, key) => {
    map.set(
      key,
      [...group].sort((a, b) => a.title.localeCompare(b.title, "fr")),
    );
  });
  return map;
}

export default function AdminProductsPage() {
  const searchParams = useSearchParams();
  const productId = searchParams.get("id");
  // Files uploaded before the product exists go to a temporary folder, taken over by the product when it is saved.
  const [draftOwnerId, setDraftOwnerId] = useState(() => `draft-${globalThis.crypto.randomUUID()}`);
  const categoryIdParam = searchParams.get("categoryId");
  const [formState, setFormState] = useState<ProductFormState>(EMPTY_FORM);
  const [slugWasEdited, setSlugWasEdited] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [taxes, setTaxes] = useState<Tax[]>([]);

  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [mainCategoryId, setMainCategoryId] = useState<string | null>(null);
  const [sparePartIds, setSparePartIds] = useState<string[]>([]);
  const [associatedIds, setAssociatedIds] = useState<string[]>([]);
  const [sparePartOfIds, setSparePartOfIds] = useState<string[]>([]);
  const [associatedToIds, setAssociatedToIds] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<ProductAttachment[]>([]);
  const [specificPrices, setSpecificPrices] = useState<SpecificPriceRule[]>([]);
  const [selectedTermIdsByAttribute, setSelectedTermIdsByAttribute] = useState<
    Record<string, string[]>
  >({});
  const mediaOwner: MediaOwner = {
    ownerType: "product",
    ownerId: productId ?? draftOwnerId,
    ownerName: formState.title.trim() || "Nouveau produit",
  };
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<Set<string>>(
    new Set(),
  );
  const [images, setImages] = useState<string[]>([]);
  /** Photos replaced by their QR version, to delete from storage once the product is saved. */
  const replacedImagesRef = useRef(new Set<string>());
  useEffect(() => {
    replacedImagesRef.current.clear();
  }, [productId]);
  // The cover is the first image: the order of `images` is what gets saved.
  const coverImageUrl = images[0] ?? null;
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(false);

  const [loadingRefs, setLoadingRefs] = useState(true);
  const [loadingProduct, setLoadingProduct] = useState(false);
  const [saving, setSaving] = useState(false);
  const [shipping, setShipping] = useState<ProductShippingInput>(EMPTY_PRODUCT_SHIPPING);
  const [shippingLoading, setShippingLoading] = useState(Boolean(productId));
  const [shippingReady, setShippingReady] = useState(!productId);
  const [prestashopId, setPrestashopId] = useState<string | null>(null);
  const [reimportOpen, setReimportOpen] = useState(false);
  const [reimporting, setReimporting] = useState(false);
  const [reimportError, setReimportError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isMediaPickerOpen, setIsMediaPickerOpen] = useState(false);
  const [selectedTabIndex, setSelectedTabIndex] = useState(0);
  const [combinationMode, setCombinationMode] = useState<
    "simple" | "with_combinations"
  >("simple");
  const [variants, setVariants] = useState<DraftVariant[]>([]);
  const [combinationAttributeSearch, setCombinationAttributeSearch] =
    useState("");
  const [selectedVariantIds, setSelectedVariantIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [expandedVariantIds, setExpandedVariantIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [defaultVariantId, setDefaultVariantId] = useState<string | null>(null);

  const updateCategorySelection = (categoryId: string, selected: boolean) => {
    const nextSelected = selected
      ? selectedCategoryIds.includes(categoryId) ? selectedCategoryIds : [...selectedCategoryIds, categoryId]
      : selectedCategoryIds.filter((id) => id !== categoryId);
    setSelectedCategoryIds(nextSelected);
    setMainCategoryId((current) => selected
      ? current && selectedCategoryIds.includes(current) ? current : categoryId
      : current === categoryId ? nextSelected[0] ?? null : current);
  };

  const makeVariantId = () => {
    if (typeof globalThis.crypto?.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  };

  useEffect(() => {
    const loadRefs = async () => {
      setLoadingRefs(true);
      setError(null);
      try {
        const [cats, brandsRes, attributesRes, taxesRes] = await Promise.all([
          getCategories(),
          getBrands({ limit: 200 }),
          getAttributes({ includeTerms: true, limit: 200 }),
          getTaxes({ limit: 500 }),
        ]);
        setCategories(cats);
        setBrands(brandsRes.data);
        setAttributes(attributesRes.data);
        setTaxes(taxesRes.data);
        if (!productId && categoryIdParam) {
          const categoryById = new Map(cats.map((item) => [item.id, item]));
          if (categoryById.has(categoryIdParam)) {
            setSelectedCategoryIds([categoryIdParam]);
            setMainCategoryId(categoryIdParam);
            setExpandedCategoryIds(() => {
              const next = new Set<string>();
              let cursor = categoryById.get(categoryIdParam)?.parentCategoryId ?? null;
              while (cursor) {
                next.add(cursor);
                cursor = categoryById.get(cursor)?.parentCategoryId ?? null;
              }
              return next;
            });
          }
        }
        setFormState((prev) => ({
          ...prev,
          brandId: prev.brandId || brandsRes.data[0]?.id || "",
          taxId:
            prev.taxId ||
            taxesRes.data.find((tax) => tax.isDefault)?.id ||
            taxesRes.data[0]?.id ||
            "",
        }));
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Impossible de charger les donnees de reference.",
        );
      } finally {
        setLoadingRefs(false);
      }
    };

    void loadRefs();
  }, [categoryIdParam, productId]);

  useEffect(() => {
    if (productId) return;
    let active = true;
    void getAdminSettings()
      .then((settings) => {
        if (!active) return;
        const defaultQuantity = Math.max(0, Math.trunc(Number(settings.productSettings?.defaultStockQuantity ?? 0)));
        setFormState((current) => current.qty === "0" ? { ...current, qty: String(defaultQuantity) } : current);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [productId]);

  useEffect(() => {
    if (!productId) return;
    let cancelled = false;
    shippingAdmin
      .productShipping(productId)
      .then((loaded) => {
        if (cancelled) return;
        setShipping(loaded);
        setShippingReady(true);
      })
      .catch(() => {
        // Without the settings permission the tab stays at its defaults and is not saved over the real values.
      })
      .finally(() => {
        if (!cancelled) setShippingLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [productId]);

  useEffect(() => {
    if (!productId) {
      return;
    }

    const loadProduct = async () => {
      setLoadingProduct(true);
      setError(null);
      try {
        const product = await getProductForAdmin(productId);
        setPrestashopId(product.prestashopId ?? null);
        const basePrice = Number(product.price ?? "0");
        const basePriceSafe = Number.isFinite(basePrice) ? basePrice : 0;
        const termMap: Record<string, string[]> = {};
        for (const item of product.attributes ?? []) {
          if (!termMap[item.attributeId]) {
            termMap[item.attributeId] = [];
          }
          if (!termMap[item.attributeId].includes(item.termId)) {
            termMap[item.attributeId].push(item.termId);
          }
        }

        setFormState((prev) => ({
          ...prev,
          title: product.title ?? "",
          slug: product.slug ?? "",
          description: product.description ?? "",
          shortDescription: product.shortDescription ?? "",
          price: product.price ?? "0",
          tag: product.tag ?? "-",
          sku: product.sku ?? "",
          qty: product.qty ?? "0",
          stockStatus: product.stockStatus ?? "instock",
          allowBackorders: product.allowBackorders ?? "no",
          lowStockThreshold: product.lowStockThreshold ?? "0",
          brandId: product.brandId ?? prev.brandId,
          taxId: product.taxId ?? prev.taxId,
          status: product.status ?? "DRAFT",
          reference: product.reference ?? "",
          metaTitle: product.metaTitle ?? "",
          metaDescription: product.metaDescription ?? "",
          metaKeywords: product.metaKeywords ?? "",
        }));
        setSlugWasEdited(true);
        setSelectedCategoryIds(
          (product.categories ?? [])
            .map((item) => item.categoryId ?? item.category?.id ?? "")
            .filter((value): value is string => Boolean(value)),
        );
        const productCategoryIds = (product.categories ?? [])
          .map((item) => item.categoryId ?? item.category?.id ?? "")
          .filter(Boolean);
        setMainCategoryId(
          product.mainCategoryId && productCategoryIds.includes(product.mainCategoryId)
            ? product.mainCategoryId
            : productCategoryIds[0] ?? null,
        );
        setSparePartIds(product.sparePartIds ?? []);
        setAssociatedIds(product.associatedIds ?? []);
        setSparePartOfIds(product.sparePartOfIds ?? []);
        setAssociatedToIds(product.associatedToIds ?? []);
        setAttachments(product.attachments ?? []);
        setSpecificPrices(Array.isArray(product.specificPrices) ? product.specificPrices : []);
        setSelectedTermIdsByAttribute(termMap);
        setImages(product.images ?? []);
          setZoomImageUrl(null);
        setIsOnline(product.status === "PUBLIC");

        const combinaisons = product.combinaisons ?? [];
        if (combinaisons.length > 0) {
          setCombinationMode("with_combinations");
          const defaultCombo =
            combinaisons.find((c) => c.isDefault) ?? combinaisons[0];
          setDefaultVariantId(defaultCombo?.id ?? null);
          setVariants(
            combinaisons.map((combo) => {
              const finalPrice = Number(combo.price ?? product.price ?? "0");
              const finalPriceSafe = Number.isFinite(finalPrice) ? finalPrice : basePriceSafe;
              const impact = finalPriceSafe - basePriceSafe;
              return {
                id: combo.id ?? makeVariantId(),
                sku: combo.sku ?? "",
                impactPrice: impact.toFixed(2),
                price: finalPriceSafe.toFixed(2),
                qty: combo.qty ?? "0",
                stockStatus: combo.stockStatus ?? "instock",
                image: combo.image ?? "",
                isActive: combo.isActive ?? true,
                options: (combo.options ?? []).map((opt) => ({
                  attributeId: opt.attributeId,
                  attributeName: opt.attributeName,
                  termId: opt.termId,
                  termName: opt.termName,
                })),
              };
            }),
          );
        } else {
          setCombinationMode("simple");
          setVariants([]);
        }
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Impossible de charger le produit.",
        );
      } finally {
        setLoadingProduct(false);
      }
    };

    void loadProduct();
  }, [productId]);

  const categoriesById = useMemo(
    () => new Map(categories.map((item) => [item.id, item])),
    [categories],
  );
  const childrenByCategory = useMemo(
    () => buildCategoryChildrenMap(categories),
    [categories],
  );

  const selectedTaxRate = useMemo(
    () => taxes.find((tax) => tax.id === formState.taxId)?.rate ?? 0,
    [formState.taxId, taxes],
  );
  const priceTaxExcluded = useMemo(() => {
    const parsed = Number(formState.price || "0");
    return Number.isFinite(parsed) ? parsed : 0;
  }, [formState.price]);
  const priceTaxIncluded = useMemo(
    () => priceTaxExcluded + priceTaxExcluded * (selectedTaxRate / 100),
    [priceTaxExcluded, selectedTaxRate],
  );
  const flatCategories = useMemo(() => flattenTree(categories), [categories]);
  const tabs = useMemo(
    () => {
      const base = [{ id: "basic", content: "Paramètres de base" }];
      if (combinationMode === "with_combinations") {
        base.push({ id: "combinations", content: "Combinaisons" });
      } else {
        base.push({ id: "qty", content: "Quantités" });
      }

      base.push(
        { id: "shipping", content: "Livraison" },
        { id: "pricing", content: "Prix" },
        { id: "seo", content: "SEO" },
        { id: "attributes", content: "Attributs" },
        { id: "spareParts", content: "Pièces de rechange" },
        { id: "associated", content: "Associées" },
        { id: "attachments", content: "Pièces jointes" },
      );
      // A product not saved yet has no history.
      if (productId) base.push({ id: "history", content: "Historique" });

      return base;
    },
    [combinationMode, productId],
  );
  useEffect(() => {
    const selectedTabId = tabs[selectedTabIndex]?.id ?? "basic";
    if (combinationMode === "simple" && selectedTabId === "combinations") {
      setSelectedTabIndex(0);
    }
  }, [combinationMode, selectedTabIndex, tabs]);

  const attributesById = useMemo(
    () => new Map(attributes.map((item) => [item.id, item])),
    [attributes],
  );

  const termById = useMemo(() => {
    const map = new Map<string, { id: string; name: string; attributeId: string }>();
    for (const attribute of attributes) {
      for (const term of attribute.terms ?? []) {
        map.set(term.id, { id: term.id, name: term.name, attributeId: attribute.id });
      }
    }
    return map;
  }, [attributes]);

  const sortedAttributesForCombinations = useMemo(() => {
    const parseOptionLabel = (name: string) => {
      const trimmed = name.trim();
      const match = /^option(?:\s+(\d+))?$/i.exec(trimmed);
      if (!match) return null;
      const n = match[1] ? Number(match[1]) : 1;
      return Number.isFinite(n) ? n : 1;
    };

    return [...attributes].sort((a, b) => {
      // The order chosen in Produits > Attributs wins.
      if (a.position != null || b.position != null) {
        return (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER);
      }
      const an = parseOptionLabel(a.name);
      const bn = parseOptionLabel(b.name);
      if (an !== null || bn !== null) {
        if (an === null) return 1;
        if (bn === null) return -1;
        return an - bn;
      }
      return a.name.localeCompare(b.name, "fr", { numeric: true, sensitivity: "base" });
    });
  }, [attributes]);

  const combinationAttributeSearchTerm = normalizeSearchValue(
    combinationAttributeSearch,
  );

  const filteredAttributesForCombinations = useMemo(() => {
    if (!combinationAttributeSearchTerm) {
      return sortedAttributesForCombinations.map((attribute) => ({
        attribute,
        terms: attribute.terms ?? [],
      }));
    }

    return sortedAttributesForCombinations
      .map((attribute) => {
        const terms = attribute.terms ?? [];
        const attributeMatches = normalizeSearchValue(attribute.name).includes(
          combinationAttributeSearchTerm,
        );
        const matchingTerms = attributeMatches
          ? terms
          : terms.filter((term) =>
              normalizeSearchValue(term.name).includes(
                combinationAttributeSearchTerm,
              ),
            );

        return {
          attribute,
          terms: matchingTerms,
        };
      })
      .filter(({ terms }) => terms.length > 0);
  }, [combinationAttributeSearchTerm, sortedAttributesForCombinations]);


  const generateVariantsFromSelections = () => {
    setError(null);

    const attributesForVariants = Object.entries(selectedTermIdsByAttribute)
      .map(([attributeId, termIds]) => ({
        attributeId,
        termIds: termIds.filter(Boolean),
      }))
      .filter((entry) => entry.termIds.length > 0);

    if (attributesForVariants.length === 0) {
      setError(
        "Selectionnez des valeurs dans la liste des attributs (ex: Couleur, Taille), puis cliquez sur Generer.",
      );
      return;
    }

    const optionGroups: DraftVariantOption[][] = attributesForVariants.map(
      ({ attributeId, termIds }) => {
        const attributeName = attributesById.get(attributeId)?.name ?? "Attribut";
        return termIds
          .map((termId) => {
            const term = termById.get(termId);
            if (!term) return null;
            return {
              attributeId,
              attributeName,
              termId,
              termName: term.name,
            } satisfies DraftVariantOption;
          })
          .filter((value): value is DraftVariantOption => Boolean(value));
      },
    );

    const cartesian = (groups: DraftVariantOption[][]): DraftVariantOption[][] =>
      groups.reduce<DraftVariantOption[][]>(
        (acc, group) => {
          const next: DraftVariantOption[][] = [];
          for (const prev of acc) {
            for (const option of group) {
              next.push([...prev, option]);
            }
          }
          return next;
        },
        [[]],
      );

    const combos = cartesian(optionGroups).filter((options) => options.length > 0);

    setVariants(
      combos.map((options) => ({
        id: makeVariantId(),
        sku: "",
        impactPrice: "0",
        price: formState.price || "0",
        qty: formState.qty || "0",
        stockStatus: formState.stockStatus || "instock",
        image: "",
        isActive: true,
        options,
      })),
    );
    setSelectedVariantIds(new Set());
    setExpandedVariantIds(new Set());
    setDefaultVariantId(null);
  };

  useEffect(() => {
    if (variants.length === 0) return;
    setVariants((prev) =>
      prev.map((v) => {
        const impact = Number(v.impactPrice || "0");
        const nextFinal = priceTaxExcluded + (Number.isFinite(impact) ? impact : 0);
        return { ...v, price: nextFinal.toFixed(2) };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priceTaxExcluded]);
  const onTitleChange = (value: string) => {
    setFormState((prev) => {
      const next = { ...prev, title: value };
      if (!slugWasEdited) {
        next.slug = slugify(value);
      }
      return next;
    });
  };

  /** Saves the Livraison tab after the product itself. A failure here must not hide that the product was saved. */
  const saveShipping = async (id: string) => {
    if (!shippingReady) return true; // The stored values could not be read: never overwrite them with defaults.
    try {
      await shippingAdmin.saveProductShipping(id, shipping);
      return true;
    } catch {
      return false;
    }
  };

  /** Imports the product again from PrestaShop: its data is replaced by what PrestaShop has now. */
  const reimport = async () => {
    if (!productId) return;
    setReimporting(true);
    setReimportError(null);
    try {
      const response = await fetch(`/frontend-api/admin/prestashop-integration/products/${encodeURIComponent(productId)}/reimport`, { method: "POST", cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(Array.isArray(data.message) ? data.message.join(" ") : data.message || "Réimport impossible.");
      window.location.reload();
    } catch (e) {
      setReimportError(e instanceof Error ? e.message : "Réimport impossible.");
      setReimporting(false);
    }
  };

  // The storefront address of the saved product: /category/slug.html, or /slug.html without a category.
  // It works for drafts too, and shows what is saved, not unsaved changes on this page.
  const productPath = (() => {
    const productSlug = formState.slug.trim();
    if (!productSlug) return null;
    const categorySlug = mainCategoryId ? categoriesById.get(mainCategoryId)?.slug : null;
    return categorySlug ? `/${categorySlug}/${productSlug}.html` : `/${productSlug}.html`;
  })();
  // Preview needs a saved product.
  const previewHref = productId ? productPath : null;

  const onSave = async () => {
    setError(null);
    setSuccess(null);

    if (!formState.title.trim() || !formState.slug.trim()) {
      setError("Le titre et le slug sont obligatoires.");
      return;
    }
    if (!formState.description.trim() || !formState.shortDescription.trim()) {
      setError("La description complete et courte sont obligatoires.");
      return;
    }
    if (!formState.brandId) {
      setError("Veuillez choisir une marque.");
      return;
    }
    if (!formState.sku.trim()) {
      setError("Le SKU est obligatoire.");
      return;
    }

    const attributeTerms = Object.entries(selectedTermIdsByAttribute).flatMap(
      ([attributeId, termIds]) =>
        termIds.map((termId) => ({ attributeId, termId })),
    );

    const payload = {
      title: formState.title.trim(),
      slug: formState.slug.trim(),
      description: formState.description.trim(),
      shortDescription: formState.shortDescription.trim(),
      images,
      price: formState.price.trim() || "0",
      specificPrices,
      tag: formState.tag.trim() || "-",
      sku: formState.sku.trim(),
      qty: formState.qty.trim() || "0",
      stockStatus: formState.stockStatus,
      allowBackorders: formState.allowBackorders,
      lowStockThreshold: formState.lowStockThreshold.trim() || "0",
      brandId: formState.brandId,
      taxId: formState.taxId || undefined,
      status: (isOnline ? "PUBLIC" : "DRAFT") as "PUBLIC" | "DRAFT",
      reference: formState.reference.trim() || null,
      metaTitle: formState.metaTitle.trim() || null,
      metaDescription: formState.metaDescription.trim() || null,
      metaKeywords: formState.metaKeywords.trim() || null,
      categoryIds: selectedCategoryIds,
      mainCategoryId,
      sparePartIds,
      associatedIds,
      sparePartOfIds,
      associatedToIds,
      attachments,
      attributeTerms,
      combinaisons:
        combinationMode === "with_combinations"
          ? variants.map((variant) => ({
              sku: variant.sku.trim() || undefined,
              price: variant.price.trim() || undefined,
              qty: variant.qty.trim() || undefined,
              stockStatus: variant.stockStatus || undefined,
              image: variant.image.trim() || undefined,
              isActive: variant.isActive,
              isDefault: defaultVariantId === variant.id,
              options: variant.options.map((opt) => ({
                attributeId: opt.attributeId,
                attributeName: opt.attributeName,
                termId: opt.termId,
                termName: opt.termName,
              })),
            }))
          : undefined,
    };

    // Only after the product no longer points to them; a failure here leaves the file, nothing more.
    const deleteReplacedImages = async () => {
      const kept = new Set([...payload.images, ...(payload.combinaisons ?? []).map((combo) => combo.image)]);
      for (const url of [...replacedImagesRef.current]) {
        if (kept.has(url)) continue;
        await deleteUnusedMedia(url).catch(() => false);
        replacedImagesRef.current.delete(url);
      }
    };

    setSaving(true);
    try {
      if (productId) {
        await updateProduct(productId, payload);
        await deleteReplacedImages();
        // Keep the media folder named after the product (nothing is created for a product with no files).
        await ensureOwnerFolder(mediaOwner, { createIfMissing: false }).catch(() => undefined);
        const shippingSaved = await saveShipping(productId);
        setSuccess(shippingSaved ? "Produit mis a jour avec succes." : "Produit mis a jour, mais la livraison n'a pas pu etre enregistree.");
        return;
      }

      const created = (await createProduct(payload)) as { id?: string } | undefined;
      await deleteReplacedImages();
      if (created?.id) {
        // The folder made for the files added before saving now belongs to the product.
        await ensureOwnerFolder(
          { ownerType: "product", ownerId: created.id, ownerName: payload.title, fromOwnerId: draftOwnerId },
          { createIfMissing: false },
        ).catch(() => undefined);
        setDraftOwnerId(`draft-${globalThis.crypto.randomUUID()}`);
      }
      const shippingSaved = created?.id ? await saveShipping(created.id) : true;
      setSuccess(shippingSaved ? "Produit cree avec succes." : "Produit cree, mais la livraison n'a pas pu etre enregistree : ouvrez-le pour la renseigner.");
      setShipping(EMPTY_PRODUCT_SHIPPING);
      const nextCategoryIds =
        categoryIdParam && categoriesById.has(categoryIdParam)
          ? [categoryIdParam]
          : [];
      setFormState({
        ...EMPTY_FORM,
        brandId: brands[0]?.id || "",
        taxId: taxes.find((tax) => tax.isDefault)?.id || taxes[0]?.id || "",
      });
      setSlugWasEdited(false);
      setSelectedCategoryIds(nextCategoryIds);
      setMainCategoryId(nextCategoryIds[0] ?? null);
      setSparePartIds([]);
      setAssociatedIds([]);
      setSparePartOfIds([]);
      setAssociatedToIds([]);
      setAttachments([]);
      setSelectedTermIdsByAttribute({});
      setImages([]);
      setZoomImageUrl(null);
      setIsOnline(false);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Impossible de creer le produit.",
      );
    } finally {
      setSaving(false);
    }
  };

  // The messages are also shown as notifications: the save button is far from the top of the page.
  useEffect(() => {
    if (success) toast.success(success);
  }, [success]);
  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  const selectedTabId = tabs[selectedTabIndex]?.id ?? "basic";
  const skin = `pm ${pmFonts}`;

  return (
    <div className="pe-page">
      <header className={`${skin} pm-mat pe-head`}>
        <Link href="/admin_ben/products" className="pm-icon-btn" aria-label="Retour aux produits" title="Retour aux produits">
          <ArrowLeft aria-hidden="true" />
        </Link>
        <div className="pe-name">
          <input
            type="text"
            aria-label="Nom du produit"
            placeholder="Nom du produit"
            autoComplete="off"
            value={formState.title}
            onChange={(event) => onTitleChange(event.target.value)}
          />
        </div>
      </header>

      {productId && prestashopId ? (
        <div className={`${skin} pe-note`}>
          <span>
            <strong>Importé de PrestaShop (n° {prestashopId}).</strong> Réimportez-le pour récupérer ce que PrestaShop contient maintenant.
          </span>
          <button type="button" className="pm-btn" onClick={() => { setReimportError(null); setReimportOpen(true); }}>
            <RefreshCw aria-hidden="true" />
            Réimporter depuis PrestaShop
          </button>
        </div>
      ) : null}

      <Modal
        open={reimportOpen}
        onClose={() => (reimporting ? undefined : setReimportOpen(false))}
        title="Réimporter ce produit depuis PrestaShop ?"
        primaryAction={{ content: "Réimporter", loading: reimporting, onAction: () => void reimport() }}
        secondaryActions={[{ content: "Annuler", disabled: reimporting, onAction: () => setReimportOpen(false) }]}>
        <Modal.Section>
          <BlockStack gap="300">
            <Text as="p" variant="bodyMd">
              Le nom, la description, le prix, le stock, les images, les catégories, les caractéristiques, les combinaisons et la livraison (dimensions, poids, frais supplémentaires, délai, transporteurs autorisés) seront remplacés par ceux de PrestaShop. Le statut en ligne ou brouillon est conservé.
            </Text>
            <Text as="p" variant="bodySm" tone="subdued">Les modifications non enregistrées de cette page seront perdues. Les transporteurs autorisés sont repris si le module FGMC est installé sur PrestaShop (et si les transporteurs sont liés à PrestaShop) ; sinon, ceux que vous cochez ici sont conservés.</Text>
            {reimportError ? <Banner tone="critical" title="Réimport impossible"><p>{reimportError}</p></Banner> : null}
          </BlockStack>
        </Modal.Section>
      </Modal>

      {error ? <Banner tone="critical" title={error} /> : null}
      {success ? <Banner tone="success" title={success} /> : null}

      <div
        className={`${skin} pe-tabs`}
        role="tablist"
        aria-label="Sections du produit"
        onKeyDown={(event) => {
          const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
          if (!step) return;
          event.preventDefault();
          const next = (selectedTabIndex + step + tabs.length) % tabs.length;
          setSelectedTabIndex(next);
          document.getElementById(`product-tab-${tabs[next].id}`)?.focus();
        }}
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            id={`product-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={index === selectedTabIndex}
            aria-controls="product-panel"
            tabIndex={index === selectedTabIndex ? 0 : -1}
            onClick={() => setSelectedTabIndex(index)}
          >
            {tab.content}
          </button>
        ))}
      </div>

      <div id="product-panel" role="tabpanel" aria-labelledby={`product-tab-${selectedTabId}`}>
        {selectedTabId === "basic" ? (
          <div className={skin}>
            <BasicTab
              form={formState}
              onField={(field, value) => setFormState((prev) => ({ ...prev, [field]: value }))}
              onSlug={(value) => {
                setSlugWasEdited(true);
                setFormState((prev) => ({ ...prev, slug: slugify(value) }));
              }}
              mode={combinationMode}
              onMode={setCombinationMode}
              priceWithTax={priceTaxIncluded}
              taxes={taxes}
              brands={brands}
              brandsLoading={loadingRefs}
              productPath={productPath}
              gallery={
                <ProductImages
                  images={images}
                  onChange={setImages}
                  onReplaced={(replacements) => {
                    Object.keys(replacements).forEach((url) => replacedImagesRef.current.add(url));
                    setVariants((prev) =>
                      prev.map((variant) =>
                        replacements[variant.image] ? { ...variant, image: replacements[variant.image] } : variant,
                      ),
                    );
                  }}
                  onBrowse={() => setIsMediaPickerOpen(true)}
                  onZoom={setZoomImageUrl}
                  title={formState.title}
                  slug={formState.slug}
                  productPath={productPath}
                  owner={mediaOwner}
                />
              }
              categories={
                <CategoryPicker
                  categoriesById={categoriesById}
                  childrenByCategory={childrenByCategory}
                  selectedIds={selectedCategoryIds}
                  mainId={mainCategoryId}
                  onToggle={updateCategorySelection}
                  onMain={setMainCategoryId}
                  expandedIds={expandedCategoryIds}
                  onExpandedChange={setExpandedCategoryIds}
                  loading={loadingRefs}
                />
              }
              links={
                <>
                  <ProductLinkTargets
                    label="Pièce de rechange de"
                    categories={flatCategories}
                    helpText="Ce produit apparaîtra dans « Pièces de rechange » des produits choisis."
                    value={sparePartOfIds}
                    onChange={setSparePartOfIds}
                    excludeId={productId}
                  />
                  <ProductLinkTargets
                    label="Associé à"
                    categories={flatCategories}
                    helpText="Ce produit apparaîtra dans « Associées » des produits choisis."
                    value={associatedToIds}
                    onChange={setAssociatedToIds}
                    excludeId={productId}
                  />
                </>
              }
            />
          </div>
        ) : selectedTabId === "shipping" ? (
          <div className={skin}>
            <ProductShippingTab value={shipping} onChange={setShipping} loading={shippingLoading} />
          </div>
        ) : selectedTabId === "pricing" ? (
          <div className={skin}>
            <ProductPriceTab
              price={formState.price}
              onPriceChange={(value) => setFormState((prev) => ({ ...prev, price: value }))}
              taxId={formState.taxId}
              taxes={taxes}
              taxRate={selectedTaxRate}
              onTaxChange={(value) => setFormState((prev) => ({ ...prev, taxId: value }))}
              rules={specificPrices}
              onRulesChange={setSpecificPrices}
              tag={formState.tag}
              onTagChange={(value) => setFormState((prev) => ({ ...prev, tag: value }))}
            />
          </div>
        ) : selectedTabId === "seo" ? (
          <div className={skin}>
            <SeoTab
              productId={productId ?? undefined}
              title={formState.title}
              slug={formState.slug}
              description={formState.description}
              shortDescription={formState.shortDescription}
              imageCount={images.length}
              metaTitle={formState.metaTitle}
              metaDescription={formState.metaDescription}
              keyphrase={formState.metaKeywords}
              onMetaTitleChange={(value) =>
                setFormState((prev) => ({ ...prev, metaTitle: value }))
              }
              onMetaDescriptionChange={(value) =>
                setFormState((prev) => ({ ...prev, metaDescription: value }))
              }
              onKeyphraseChange={(value) =>
                setFormState((prev) => ({ ...prev, metaKeywords: value }))
              }
              onSlugChange={(value) => {
                setSlugWasEdited(true);
                setFormState((prev) => ({ ...prev, slug: value }));
              }}
              onShortDescriptionChange={(value) =>
                setFormState((prev) => ({ ...prev, shortDescription: value }))
              }
              onDescriptionChange={(value) =>
                setFormState((prev) => ({ ...prev, description: value }))
              }
            />
          </div>
        ) : selectedTabId === "attributes" ? (
          <div className={skin}>
            <ProductAttributesTab
              attributes={sortedAttributesForCombinations}
              selection={selectedTermIdsByAttribute}
              onChange={setSelectedTermIdsByAttribute}
              onCreateAttribute={async (name) => {
                // Saved right away, like in Produits > Attributs.
                const base = slugify(name.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
                const created = await createAttribute({
                  name,
                  slug: base || `attribut-${Date.now()}`,
                  description: "-",
                });
                const attribute = { ...created, terms: [] };
                setAttributes((current) => [...current, attribute]);
                return attribute;
              }}
              onCreateValue={async (attributeId, name) => {
                // Saved right away in the attribute (like in Produits > Attributs), so it can be chosen at once.
                const base = slugify(name.normalize("NFD").replace(/[̀-ͯ]/g, ""));
                const term = await createTerm({
                  name,
                  slug: base || `valeur-${Date.now()}`,
                  description: "-",
                  attributeId,
                });
                setAttributes((current) =>
                  current.map((attribute) =>
                    attribute.id === attributeId
                      ? { ...attribute, terms: [...(attribute.terms ?? []), term] }
                      : attribute,
                  ),
                );
                return term;
              }}
            />
          </div>
        ) : selectedTabId === "spareParts" ? (
          <div className={skin}>
            <ProductPicker
              key="spareParts"
              title="Pièces de rechange associées"
              helpText="Les produits choisis s’afficheront dans l’onglet « Pièces de rechange » de cette fiche."
              value={sparePartIds}
              onChange={setSparePartIds}
              excludeId={productId}
              categories={flatCategories}
            />
          </div>
        ) : selectedTabId === "associated" ? (
          <div className={skin}>
            <ProductPicker
              key="associated"
              title="Produits associés"
              helpText="Les produits choisis s’afficheront dans l’onglet « Associées » de cette fiche."
              value={associatedIds}
              onChange={setAssociatedIds}
              excludeId={productId}
              categories={flatCategories}
            />
          </div>
        ) : selectedTabId === "attachments" ? (
          <div className={skin}>
            <AttachmentsEditor value={attachments} onChange={setAttachments} owner={mediaOwner} />
          </div>
        ) : selectedTabId === "history" && productId ? (
          <div className={skin}>
            <HistoryTab productId={productId} />
          </div>
        ) : selectedTabId === "qty" ? (
          <div className={skin}>
            <QtyTab form={formState} onField={(field, value) => setFormState((prev) => ({ ...prev, [field]: value }))} />
          </div>
        ) : selectedTabId === "combinations" && combinationMode === "with_combinations" ? (
          <div className={skin}>
            <CombinationsTab
              variants={variants}
              onVariants={setVariants}
              selectedIds={selectedVariantIds}
              onSelectedIds={setSelectedVariantIds}
              expandedIds={expandedVariantIds}
              onExpandedIds={setExpandedVariantIds}
              defaultId={defaultVariantId}
              onDefaultId={setDefaultVariantId}
              basePrice={priceTaxExcluded}
              fallbackImage={coverImageUrl ?? ""}
              hasAttributes={attributes.length > 0}
              choices={filteredAttributesForCombinations}
              selectedTerms={selectedTermIdsByAttribute}
              onSelectedTerms={setSelectedTermIdsByAttribute}
              search={combinationAttributeSearch}
              onSearch={setCombinationAttributeSearch}
              onGenerate={generateVariantsFromSelections}
            />
          </div>
        ) : null}
      </div>

      <MediaPickerDialog
        open={isMediaPickerOpen}
        multiple
        owner={mediaOwner}
        selectedUrls={images}
        onClose={() => setIsMediaPickerOpen(false)}
        onSelect={(item) => {
          setImages((prev) =>
            prev.includes(item.url) ? prev : [...prev, item.url],
          );
          setIsMediaPickerOpen(false);
        }}
        onSelectMany={(items) => {
          setImages((prev) => {
            const next = new Set(prev);
            for (const item of items) {
              next.add(item.url);
            }
            return Array.from(next);
          });
          setIsMediaPickerOpen(false);
        }}
      />

      <Modal
        open={Boolean(zoomImageUrl)}
        onClose={() => setZoomImageUrl(null)}
        title="Apercu image"
        size="large">
        <Modal.Section>
          <div
            style={{
              minHeight: 420,
              display: "grid",
              placeItems: "center",
              background: "#ffffff",
            }}>
            {zoomImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={zoomImageUrl}
                alt="Zoom produit"
                style={{
                  maxWidth: "100%",
                  maxHeight: "72vh",
                  objectFit: "contain",
                }}
              />
            ) : null}
          </div>
        </Modal.Section>
      </Modal>

      <div className={`${skin} pe-foot`}>
        <button type="button" role="switch" aria-checked={isOnline} className="pm-switch" onClick={() => setIsOnline((prev) => !prev)}>
          <span aria-hidden="true" />
          {isOnline ? "En ligne" : "Hors ligne"}
        </button>
        <div className="pe-foot-end">
          {/* A new product has no page in the shop until it is saved. */}
          <button
            type="button"
            className="pm-btn is-ghost"
            disabled={!previewHref}
            title={previewHref ? "Voir la page dans la boutique (version enregistrée)" : "Enregistrez d’abord le produit pour voir sa page"}
            onClick={() => { if (previewHref) window.open(previewHref, "_blank", "noopener,noreferrer"); }}
          >
            <ExternalLink aria-hidden="true" />
            Aperçu
          </button>
          {/* A full page load, so that the form starts empty. */}
          <button type="button" className="pm-btn is-ghost" onClick={() => window.location.assign("/admin_ben/products/add_product")}>
            <Plus aria-hidden="true" />
            Nouveau produit
          </button>
          <button type="button" className="pm-btn is-thread" onClick={onSave} disabled={loadingRefs || loadingProduct || saving}>
            {saving ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Save aria-hidden="true" />}
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}
