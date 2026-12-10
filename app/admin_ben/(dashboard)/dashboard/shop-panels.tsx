import Link from "next/link";
import { CheckCircle2, Mail, Star } from "lucide-react";
import type { DashboardData } from "@/lib/api/dashboard";
import { formatDateTime, formatNumber } from "./format";
import { Card, Empty, Thumb } from "./ui";
import css from "./dashboard.module.css";

export function CatalogPanel({ catalog, className }: { catalog: NonNullable<DashboardData["catalog"]>; className: string }) {
  const figures = [
    ["Produits", catalog.total],
    ["Publiés", catalog.published],
    ["Brouillons", catalog.drafts],
    ["Sans image", catalog.withoutImage],
    ["En rupture", catalog.outOfStock],
    ["Stock faible", catalog.lowStock],
  ] as const;
  return (
    <Card title="Catalogue et stock" id="catalogue" href="/admin_ben/products" className={className}>
      <dl className={css.stats}>
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{formatNumber(value)}</dd>
          </div>
        ))}
      </dl>
      <h3 className={css.strong}>À réapprovisionner en priorité</h3>
      {catalog.lowStockProducts.length ? (
        <ul className={css.list}>
          {catalog.lowStockProducts.slice(0, 5).map((product) => (
            <li key={product.id} className={css.row}>
              <Thumb src={product.image} />
              <div className={css.rowMain}>
                <Link href={`/admin_ben/products/add_product?id=${product.id}`} className={`${css.textLink} ${css.truncate}`} style={{ display: "block" }} title={product.title}>
                  {product.title}
                </Link>
                <p className={`${css.truncate} ${css.note}`}>Réf. {product.sku || "non renseignée"}</p>
              </div>
              <span className={`${css.rowEnd} ${css.strong}`}>{formatNumber(product.quantity)} en stock</span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon={CheckCircle2}>Aucun produit en stock faible.</Empty>
      )}
    </Card>
  );
}

export function MessagesPanel({ messages, className }: { messages: NonNullable<DashboardData["customers"]>["messages"]; className: string }) {
  return (
    <Card title="Messages reçus" href="/admin_ben/messages" className={className}>
      {messages.length ? (
        <ul className={css.list}>
          {messages.map((message) => (
            <li key={message.id}>
              <div className={css.row}>
                <p className={`${css.rowMain} ${css.truncate} ${message.isRead ? "" : css.strong}`}>{message.name}</p>
                {!message.isRead && <span className={`${css.trend} ${css.bad}`}>Non lu</span>}
                <span className={css.note}>{formatDateTime(message.createdAt)}</span>
              </div>
              <p className={`${css.truncate} ${css.note}`}>{message.subject || message.excerpt}</p>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon={Mail}>La boîte est vide.</Empty>
      )}
    </Card>
  );
}

export function ReviewsPanel({ reviews, className }: { reviews: NonNullable<DashboardData["reviews"]>; className: string }) {
  return (
    <Card title="Avis à modérer" href="/admin_ben/reviews" className={className}>
      {reviews.latest.length ? (
        <ul className={css.list}>
          {reviews.latest.map((review) => (
            <li key={review.id}>
              <div className={css.row}>
                <p className={`${css.rowMain} ${css.truncate} ${css.strong}`}>{review.name}</p>
                <span className={css.rowEnd} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <Star size={14} fill="var(--brass)" color="var(--brass)" aria-hidden="true" />
                  {review.rating.toLocaleString("fr-FR")}/5
                </span>
              </div>
              <p className={`${css.truncate} ${css.note}`}>{review.product}</p>
              <p className={css.truncate}>{review.excerpt}</p>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon={CheckCircle2}>Tous les avis sont traités.</Empty>
      )}
    </Card>
  );
}
