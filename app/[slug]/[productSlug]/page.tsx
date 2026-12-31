import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { buildProductMetadata, ProductJsonLd } from "@/lib/product-seo";
import { fetchProductBySlugWithDebug } from "@/lib/product-details-api";
import { fetchProductPreview } from "@/lib/product-preview";
import { OfflinePreviewNotice } from "@/components/product-detail/offline-preview-notice";
import { AdminEditTarget } from "@/components/admin-bar/admin-edit-target";
import { CatalogSidePanels } from "@/components/catalog/catalog-side-panels";
import { ProductDetailClient } from "@/components/product-detail/product-detail-client";
import { PageNotFound } from "@/components/shared/page-not-found";

type Props = {
  params: Promise<{ slug: string; productSlug: string }>;
};

function normalizeProductSlug(value: string): string {
  const v = (value ?? "").trim();
  return v.toLowerCase().endsWith(".html") ? v.slice(0, -5) : v;
}

function parsePrice(value: string): number {
  const n = parseFloat(
    String(value)
      .replace(/[^0-9.,-]/g, "")
      .replace(",", "."),
  );
  return Number.isFinite(n) ? n : 0;
}

function rateToFraction(rate: number | null | undefined): number {
  if (rate == null || !Number.isFinite(rate)) return 0;
  return rate > 1 ? rate / 100 : rate;
}

function formatEur(value: number): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { productSlug } = await params;
  const normalized = normalizeProductSlug(productSlug);
  try {
    const { product } = await fetchProductBySlugWithDebug(normalized);
    if (!product) return { title: "Produit introuvable", robots: { index: false, follow: true } };
    return await buildProductMetadata(product);
  } catch {
    return { title: normalized };
  }
}

export default async function ProductDetailsPage({ params }: Props) {
  const { slug, productSlug } = await params;
  const normalized = normalizeProductSlug(productSlug);

  const { product: published, debug } = await fetchProductBySlugWithDebug(normalized);
  const product = published ?? (await fetchProductPreview(normalized));

  if (!product) {
    // Not a hard 404 (the API can blip during reloads), but a friendly page: the technical details stay in the server log.
    console.warn(`Product page: no product for "${normalized}" (fetch ${debug.status} ${debug.url})`);
    return <PageNotFound title="Ce produit n’est plus disponible" message="Il a peut-être été retiré de la boutique ou son adresse a changé. Cherchez-le par son nom ou sa référence." />;
  }

  const mainCategory = product.mainCategoryId
    ? product.categories?.find((item) =>
        item.categoryId === product.mainCategoryId || item.category?.id === product.mainCategoryId,
      )?.category
    : null;
  if (mainCategory?.slug && slug !== mainCategory.slug) {
    redirect(`/${mainCategory.slug}/${product.slug}.html`);
  }

  return (
    <>
      {published ? <ProductJsonLd product={product} /> : <OfflinePreviewNotice />}
      <AdminEditTarget href={`/admin_ben/products/add_product?id=${encodeURIComponent(product.id)}`} label="Modifier ce produit" permission="products.edit" />
      <CatalogSidePanels><ProductDetailClient categorySlug={slug} product={product} /></CatalogSidePanels>
    </>
  );
}
