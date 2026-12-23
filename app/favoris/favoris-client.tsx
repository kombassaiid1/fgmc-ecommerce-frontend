"use client";

import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PiArrowRightBold, PiHeartDuotone, PiWarningCircleDuotone } from "react-icons/pi";

import { ProductCard } from "@/components/product-card";
import { useFavorites } from "@/hooks/use-favorites";
import { getFavoriteCards } from "@/lib/api/favorites";

import "../mon-compte/account.css";

export function FavorisClient() {
  const { mounted, ids } = useFavorites();
  const { data, isError, refetch } = useQuery({
    queryKey: ["favorite-cards", ids],
    queryFn: () => getFavoriteCards(ids),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
  });
  // A removed product leaves at once, without waiting for the next answer.
  const products = ids.length === 0 ? [] : data?.filter((product) => ids.includes(product.id));

  return (
    <main className="ac">
      <div className="ac-wrap">
        <nav aria-label="Fil d’Ariane" className="ac-crumbs">
          <Link href="/">Accueil</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Mes favoris</span>
        </nav>

        <header className="ac-hero">
          <h1 className="ac-name">Mes favoris</h1>
          <p className="ac-email">Les produits que vous avez mis de côté sur cet appareil.</p>
        </header>

        <section className="ac-section pb-12" aria-label="Produits favoris">
          {mounted && !products && isError ? (
            <div className="ac-empty" role="alert">
              <PiWarningCircleDuotone className="size-8" aria-hidden="true" />
              <strong>Impossible de charger vos favoris</strong>
              <p>Vérifiez votre connexion, puis réessayez.</p>
              <button type="button" className="ac-btn" onClick={() => void refetch()}>
                Réessayer
              </button>
            </div>
          ) : !mounted || !products ? (
            <div className="ac-empty" aria-busy="true">
              <p>Chargement de vos favoris…</p>
            </div>
          ) : products.length === 0 ? (
            <div className="ac-empty">
              <PiHeartDuotone className="size-8" aria-hidden="true" />
              <strong>Aucun favori pour le moment</strong>
              <p>Touchez le cœur d’un produit pour le retrouver ici.</p>
              <Link href="/categorie-produit" className="ac-btn is-red">
                Découvrir la boutique
                <PiArrowRightBold className="size-4" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
              {products.map((product) => (
                <li key={product.id}>
                  <ProductCard product={product} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
