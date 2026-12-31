"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ComponentType } from "react";
import {
  PiArrowRightBold,
  PiBellRingingDuotone,
  PiCaretRightBold,
  PiHeadsetDuotone,
  PiHeartDuotone,
  PiMapPinAreaDuotone,
  PiPackageDuotone,
  PiReceiptDuotone,
  PiSignOutBold,
  PiTicketDuotone,
  PiUserCircleDuotone,
} from "react-icons/pi";

import { getClientAddresses, getMyOrders, type OrderListItem } from "@/lib/api/orders";
import { clearClientSession, getClientSession, subscribeToClientSession, type ClientSession } from "@/lib/client-auth";

import "./account.css";
import "./overview.css";

type Room = {
  id: string;
  title: string;
  description: string;
  /** No page yet: shown, but not as a link, so no one lands on a dead end. */
  href: string | null;
  icon: ComponentType<{ className?: string }>;
  /** Which figure to show at the end of the row. */
  badge?: "orders" | "addresses";
};

const ROOMS: Room[] = [
  { id: "commandes", title: "Mes commandes", description: "Suivi et factures", href: "/mon-compte/commandes", icon: PiPackageDuotone, badge: "orders" },
  { id: "informations", title: "Mes informations", description: "Identité, e-mail, mot de passe", href: "/mon-compte/informations", icon: PiUserCircleDuotone },
  { id: "adresses", title: "Mes adresses", description: "Livraison et facturation", href: "/mon-compte/adresses", icon: PiMapPinAreaDuotone, badge: "addresses" },
  { id: "favoris", title: "Mes favoris", description: "Produits mis de côté", href: "/favoris", icon: PiHeartDuotone },
  { id: "alertes", title: "Mes alertes", description: "Stock et baisses de prix", href: "/mon-compte/alertes", icon: PiBellRingingDuotone },
  { id: "reductions", title: "Bons de réduction", description: "Vos codes actifs", href: "/mon-compte/reductions", icon: PiTicketDuotone },
  { id: "avoirs", title: "Avoirs", description: "Vos crédits", href: null, icon: PiReceiptDuotone },
];

function getServerSessionSnapshot() {
  return null;
}

let cachedSession: ClientSession | null = null;
let cachedSessionKey = "";

function getClientSessionSnapshot() {
  const nextSession = getClientSession();
  const nextKey = nextSession ? `${nextSession.token}:${JSON.stringify(nextSession.user)}` : "";
  if (nextKey === cachedSessionKey) return cachedSession;
  cachedSession = nextSession;
  cachedSessionKey = nextKey;
  return cachedSession;
}

function firstName(session: ClientSession | null) {
  const user = session?.user;
  return user?.firstName?.trim() || user?.username?.trim() || user?.email?.split("@")[0] || "";
}

function initials(session: ClientSession | null) {
  const user = session?.user;
  const letters = [user?.firstName, user?.lastName].filter(Boolean).map((part) => part!.trim()[0]).join("");
  return (letters || user?.username?.[0] || user?.email?.[0] || "?").toUpperCase().slice(0, 2);
}

const isCurrentCustomerOrder = (order: OrderListItem, session: ClientSession) => {
  const email = session.user?.email?.trim().toLowerCase();
  const id = session.user?.id?.trim();
  if (id && order.Client?.id === id) return true;
  if (email && order.Client?.email?.trim().toLowerCase() === email) return true;
  if (email && order.guestEmail?.trim().toLowerCase() === email) return true;
  return false;
};

const formatDate = (value: string, options: Intl.DateTimeFormatOptions = { dateStyle: "long" }) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("fr-FR", options).format(date);
};

const formatEuro = (value: number | null | undefined) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value ?? 0));

const readable = (value: string | null | undefined) => (value ?? "").replace(/_/g, " ").trim().toLowerCase();
const sentence = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

const orderCount = (products: unknown) => (Array.isArray(products) ? products.reduce((sum: number, item: { quantity?: number }) => sum + (Number(item?.quantity) || 1), 0) : 0);

type Overview = { orders: number | null; moreOrders: boolean; last: OrderListItem | null; addresses: number | null };

export function MonCompteClient() {
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToClientSession, getClientSessionSnapshot, getServerSessionSnapshot);
  const [overview, setOverview] = useState<Overview | null>(null);

  // The figures are a bonus: when they cannot be read, the page still works and shows dashes.
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    Promise.allSettled([getMyOrders(session.token, { limit: 30 }), getClientAddresses(session.token)]).then(([ordersResult, addressesResult]) => {
      if (cancelled) return;
      const mine = ordersResult.status === "fulfilled" ? ordersResult.value.data.filter((order) => isCurrentCustomerOrder(order, session)) : null;
      const sorted = mine ? [...mine].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)) : null;
      setOverview({
        orders: mine ? mine.length : null,
        moreOrders: ordersResult.status === "fulfilled" ? ordersResult.value.meta.hasNextPage : false,
        last: sorted?.[0] ?? null,
        addresses: addressesResult.status === "fulfilled" ? addressesResult.value.data.length : null,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [session]);

  function logout() {
    clearClientSession();
    router.push("/login");
    router.refresh();
  }

  const crumbs = (
    <nav aria-label="Fil d’Ariane" className="ac-crumbs">
      <Link href="/">Accueil</Link>
      <span aria-hidden="true">/</span>
      <span aria-current="page">Mon compte</span>
    </nav>
  );

  if (!session) {
    return (
      <main className="ac">
        <div className="ac-wrap">
          {crumbs}
          <section className="ac-signin" aria-labelledby="ac-signin-title">
            <h1 id="ac-signin-title" className="ac-signin-title">Connectez-vous pour retrouver votre compte</h1>
            <p>Suivez vos commandes, gérez vos adresses et retrouvez vos documents au même endroit.</p>
            <div className="ac-signin-actions">
              <Link href="/login?returnTo=/mon-compte" className="ac-btn is-red">Se connecter<PiArrowRightBold className="size-4" aria-hidden="true" /></Link>
              <Link href="/signup" className="ac-btn is-line">Créer un compte</Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  const user = session.user;
  const loaded = overview !== null;
  const last = overview?.last ?? null;
  const countOf = (badge?: Room["badge"]) => {
    if (badge === "orders") return overview?.orders == null ? null : `${overview.orders}${overview.moreOrders ? "+" : ""}`;
    return badge === "addresses" ? (overview?.addresses ?? null) : null;
  };
  const sinceDate = user?.createdAt ? formatDate(user.createdAt, { month: "long", year: "numeric" }) : "";

  return (
    <main className="ac">
      <div className="ac-wrap mc-wrap">
        {crumbs}

        <div className="mc">
          <aside className="mc-card" aria-labelledby="mc-name">
            <span className="mc-avatar" aria-hidden="true">{initials(session)}</span>
            <div className="mc-who">
              <p className="mc-hello">Bonjour</p>
              <h1 id="mc-name" className="mc-name">{firstName(session) || "à vous"}</h1>
              {user?.email ? <p className="mc-email">{user.email}</p> : null}
            </div>
            {user?.company || sinceDate ? (
              <dl className="mc-facts">
                {user?.company ? <div><dt>Société</dt><dd>{user.company}</dd></div> : null}
                {sinceDate ? <div><dt>Client depuis</dt><dd>{sinceDate}</dd></div> : null}
              </dl>
            ) : null}
            <button type="button" className="mc-logout" onClick={logout}>
              <PiSignOutBold aria-hidden="true" />
              Se déconnecter
            </button>
          </aside>

          <div className="mc-main">
            <section className="mc-last" aria-labelledby="mc-last">
              <h2 id="mc-last" className="mc-title">Dernière commande</h2>
              {!loaded ? (
                <p className="mc-note" aria-busy="true">Chargement…</p>
              ) : last ? (
                <div className="mc-order">
                  <div>
                    <p className="mc-order-date">{formatDate(last.createdAt)}</p>
                    <p className="mc-note">
                      N° {last.reference ?? last.id.slice(-8).toUpperCase()} · {orderCount(last.products)} article{orderCount(last.products) > 1 ? "s" : ""}
                      {last.paymentStatus ? ` · Paiement : ${readable(last.paymentStatus)}` : ""}
                    </p>
                  </div>
                  <span className="mc-status">{sentence(readable(last.etat) || "en cours")}</span>
                  <strong className="mc-total">{formatEuro(last.total)}</strong>
                  <Link href="/mon-compte/commandes" className="mc-btn">Suivre<PiArrowRightBold aria-hidden="true" /></Link>
                </div>
              ) : (
                <div className="mc-order">
                  <p className="mc-note">Pas encore de commande. Le suivi apparaîtra ici.</p>
                  <Link href="/categorie-produit" className="mc-btn">Voir la boutique<PiArrowRightBold aria-hidden="true" /></Link>
                </div>
              )}
            </section>

            <nav aria-label="Rubriques de mon compte">
              <ul className="mc-rooms">
                {ROOMS.map((room) => {
                  const Icon = room.icon;
                  const count = countOf(room.badge);
                  const inner = (
                    <>
                      <span className="mc-icon" aria-hidden="true"><Icon /></span>
                      <span className="mc-text">
                        <strong>{room.title}</strong>
                        <small>{room.description}</small>
                      </span>
                      {!room.href ? <span className="mc-soon">Bientôt</span> : (
                        <>
                          {count != null ? <span className="mc-count">{count}</span> : null}
                          <PiCaretRightBold className="mc-go" aria-hidden="true" />
                        </>
                      )}
                    </>
                  );
                  return (
                    <li key={room.id}>
                      {room.href ? <Link href={room.href} className="mc-room">{inner}</Link> : <div className="mc-room is-soon">{inner}</div>}
                    </li>
                  );
                })}
                <li>
                  <Link href="/informations" className="mc-room is-help">
                    <span className="mc-icon" aria-hidden="true"><PiHeadsetDuotone /></span>
                    <span className="mc-text">
                      <strong>Besoin d’aide ?</strong>
                      <small>Nous contacter</small>
                    </span>
                    <PiCaretRightBold className="mc-go" aria-hidden="true" />
                  </Link>
                </li>
              </ul>
            </nav>
          </div>
        </div>
      </div>
    </main>
  );
}
