"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { PiArrowRightBold, PiBellRingingDuotone, PiTrashBold, PiWarningCircleDuotone } from "react-icons/pi";
import { toast } from "sonner";

import { OptimizedImage } from "@/components/shared/optimized-image";
import { getImageUrl } from "@/lib/api";
import { getMyAlerts, unfollowProduct, type AlertStatus, type ProductAlert } from "@/lib/api/alerts";
import { getClientSession, subscribeToClientSession } from "@/lib/client-auth";

import "../account.css";
import "./alertes.css";

const tokenSnapshot = () => getClientSession()?.token ?? "";
const serverSnapshot = () => "";

const euro = (value: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(value);
const day = (value: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value));

const STATUS_TEXT: Record<AlertStatus, string> = {
  price_drop: "Prix en baisse",
  back_in_stock: "De nouveau disponible",
  out_of_stock: "En rupture de stock",
  unavailable: "Retiré de la boutique",
  following: "Suivi",
};

const isNews = (alert: ProductAlert) => alert.status === "price_drop" || alert.status === "back_in_stock";

export function AlertesClient() {
  const token = useSyncExternalStore(subscribeToClientSession, tokenSnapshot, serverSnapshot);
  const [result, setResult] = useState<{ token: string; alerts: ProductAlert[] | null } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    getMyAlerts(token).then(
      (response) => {
        if (!cancelled) setResult({ token, alerts: response.data });
      },
      () => {
        if (!cancelled) setResult({ token, alerts: null });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  async function remove(alert: ProductAlert) {
    try {
      await unfollowProduct(token, alert.productId, alert.variantId);
      setResult((previous) => (previous?.alerts ? { ...previous, alerts: previous.alerts.filter((item) => item.productId !== alert.productId || item.variantId !== alert.variantId) } : previous));
      toast.success("Produit retiré de vos alertes");
    } catch {
      toast.error("Impossible de retirer ce produit. Réessayez.");
    }
  }

  const loaded = result?.token === token ? result : null;
  // News first, then the order they were followed in (most recent first).
  const alerts = [...(loaded?.alerts ?? [])].sort((a, b) => Number(isNews(b)) - Number(isNews(a)));
  const drops = alerts.filter((alert) => alert.status === "price_drop").length;
  const restocks = alerts.filter((alert) => alert.status === "back_in_stock").length;

  return (
    <main className="ac">
      <div className="ac-wrap">
        <nav aria-label="Fil d’Ariane" className="ac-crumbs">
          <Link href="/">Accueil</Link>
          <span aria-hidden="true">/</span>
          <Link href="/mon-compte">Mon compte</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Mes alertes</span>
        </nav>

        <header className="ac-hero al-hero">
          <div>
            <h1 className="ac-name">Mes alertes</h1>
            <p className="ac-email">Disponibilités et baisses de prix des produits suivis.</p>
          </div>
          {loaded?.alerts && alerts.length > 0 ? (
            <ul className="al-figures">
              <li>
                <strong>{alerts.length}</strong>
                <span>produits suivis</span>
              </li>
              <li>
                <strong>{drops}</strong>
                <span>prix en baisse</span>
              </li>
              <li>
                <strong>{restocks}</strong>
                <span>de retour en stock</span>
              </li>
            </ul>
          ) : null}
        </header>

        <section className="ac-section" aria-label="Produits suivis">
          {!token ? (
            <div className="ac-empty">
              <strong>Connectez-vous pour voir vos alertes</strong>
              <p>Les produits que vous suivez sont liés à votre compte.</p>
              <Link href="/login?returnTo=/mon-compte/alertes" className="ac-btn is-red">
                Se connecter
                <PiArrowRightBold className="size-4" aria-hidden="true" />
              </Link>
            </div>
          ) : !loaded ? (
            <div className="ac-empty" aria-busy="true">
              <p>Chargement de vos alertes…</p>
            </div>
          ) : !loaded.alerts ? (
            <div className="ac-empty" role="alert">
              <PiWarningCircleDuotone className="size-8" aria-hidden="true" />
              <strong>Impossible de charger vos alertes</strong>
              <p>Vérifiez votre connexion, puis réessayez.</p>
              <button
                type="button"
                className="ac-btn al-button"
                onClick={() => {
                  setResult(null);
                  setAttempt((value) => value + 1);
                }}
              >
                Réessayer
              </button>
            </div>
          ) : alerts.length === 0 ? (
            <div className="ac-empty">
              <PiBellRingingDuotone className="size-8" aria-hidden="true" />
              <strong>Vous ne suivez aucun produit</strong>
              <p>Sur la page d’un produit, choisissez « Suivre le prix et le stock ». Ses baisses de prix et son retour en stock apparaîtront ici.</p>
              <Link href="/categorie-produit" className="ac-btn is-red">
                Découvrir la boutique
                <PiArrowRightBold className="size-4" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <ul className="al-list">
              {alerts.map((alert) => {
                const href = alert.categorySlug ? `/${alert.categorySlug}/${alert.slug}.html` : `/${alert.slug}.html`;
                const image = alert.image ? getImageUrl(alert.image) : null;
                const difference = alert.followedPriceTtc - alert.priceTtc;
                return (
                  <li key={`${alert.productId}:${alert.variantId}`} className={`al-row ${isNews(alert) ? "is-news" : ""}`}>
                    <div className="al-image">{image ? <OptimizedImage src={image} alt="" width={96} height={96} /> : null}</div>
                    <div className="al-info">
                      <span className={`al-status is-${alert.status}`}>{STATUS_TEXT[alert.status]}</span>
                      {alert.status === "unavailable" ? (
                        <p className="al-title">{alert.title}</p>
                      ) : (
                        <Link href={href} className="al-title">
                          {alert.title}
                        </Link>
                      )}
                      {alert.variantLabel ? <p className="al-date">{alert.variantLabel}</p> : null}
                      <p className="al-date">Suivi depuis le {day(alert.followedAt)}</p>
                    </div>
                    {alert.status !== "unavailable" ? (
                      <div className="al-price">
                        <strong>{alert.priceTtc > 0 ? euro(alert.priceTtc) : "Prix sur demande"}</strong>
                        {alert.priceTtc > 0 && difference > 0.005 ? (
                          <>
                            <s>{euro(alert.followedPriceTtc)}</s>
                            <span>−{euro(difference)}</span>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                    <button type="button" className="al-remove" aria-label={`Ne plus suivre ${alert.title}`} onClick={() => void remove(alert)}>
                      <PiTrashBold aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <div className="al-end" />
      </div>
    </main>
  );
}
