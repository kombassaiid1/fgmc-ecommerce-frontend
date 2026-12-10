"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Banner } from "@shopify/polaris";

import { getShopCart, type ShopCartDetail } from "@/lib/api/abandoned-carts";
import styles from "./cart.module.css";

const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const day = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
const formatDay = (value: string) => day.format(new Date(value));

export default function CartPage() {
  const { cartId } = useParams<{ cartId: string }>();
  const [cart, setCart] = useState<ShopCartDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getShopCart(cartId, controller.signal)
      .then(setCart)
      .catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [cartId]);

  const back = <Link className={styles.back} href="/admin_ben/orders?tab=paniers">← Paniers abandonnés</Link>;
  if (!cart) {
    return (
      <div className={styles.page}>
        {back}
        {error ? <Banner tone="critical" title={error} /> : <p className={styles.muted}>Chargement du panier...</p>}
      </div>
    );
  }

  const { client, order } = cart;
  const name = client ? `${client.firstName} ${client.lastName}` : cart.name || "Visiteur anonyme";
  const email = client?.email ?? cart.email;

  return (
    <div className={styles.page}>
      {back}
      <h1 className={styles.title}>Panier n° {cart.number}</h1>

      <div className={styles.cards}>
        <section className={styles.card}>
          <h2>Informations client</h2>
          <div className={styles.body}>
            <div className={styles.client}>
              <p className={styles.name}>{name}</p>
              <div className={styles.contacts}>
                {email ? <a className={styles.button} href={`mailto:${email}`}>{email}</a> : null}
                {cart.phone ? <a className={styles.button} href={`tel:${cart.phone}`}>{cart.phone}</a> : null}
              </div>
            </div>
            {client ? (
              <>
                <p>Compte créé le : {formatDay(client.createdAt)}</p>
                <p>Commandes validées : {client.orders}</p>
                <p>Total dépensé depuis inscription : {euro.format(client.spent)}</p>
              </>
            ) : (
              <p className={styles.muted}>Visiteur sans compte{!email && !cart.phone ? ", aucun contact laissé" : ""}.</p>
            )}
          </div>
        </section>

        <section className={styles.card}>
          <h2>Informations commande</h2>
          <div className={styles.body}>
            {order ? (
              <>
                <p className={styles.lead}>Commande {order.reference ?? order.id.slice(-8)} créée à partir de ce panier.</p>
                <p>Le {formatDay(order.createdAt)}, {euro.format(order.total)}</p>
                <Link className={styles.button} href={`/admin_ben/orders/${encodeURIComponent(order.id)}`}>Voir la commande</Link>
              </>
            ) : (
              <>
                <p className={styles.lead}>{cart.orderedAt ? "Ce panier a été commandé." : "Aucune commande créée à partir de ce panier."}</p>
                {cart.orderedAt ? null : client ? (
                  <Link className={styles.button} href={`/admin_ben/orders/paniers/${encodeURIComponent(cart.id)}/commande`}>Créer une commande avec ce panier.</Link>
                ) : (
                  <p className={styles.muted}>Ce visiteur n’a pas de compte client : aucune commande possible.</p>
                )}
              </>
            )}
          </div>
        </section>
      </div>

      <section className={styles.card}>
        <h2>Contenu du panier</h2>
        <div className={styles.body}>
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th><span className={styles.hidden}>Image</span></th>
                  <th>Produit</th><th>Prix unitaire</th><th>Quantité</th><th>Stock</th><th>Total</th>
                </tr>
              </thead>
              <tbody>
                {cart.items.map((item, index) => {
                  const href = `/admin_ben/products/add_product?id=${item.id}`;
                  return (
                    <tr key={`${item.id}-${index}`}>
                      <td className={styles.thumb}>
                        {item.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.image} alt="" />
                        ) : null}
                      </td>
                      <td>
                        <Link className={styles.link} href={href}>
                          {item.title}
                          {item.variantLabel ? ` · ${item.variantLabel}` : ""}
                          {item.reference ? <span>Réf. : {item.reference}</span> : null}
                        </Link>
                      </td>
                      <td>{euro.format(item.unitPrice)}</td>
                      <td>{item.quantity}</td>
                      <td>{item.stock ?? "--"}</td>
                      <td>{euro.format(item.unitPrice * item.quantity)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr><th colSpan={5} scope="row">Total produits :</th><td>{euro.format(cart.total)}</td></tr>
                <tr className={styles.grand}><th colSpan={5} scope="row">Total</th><td>{euro.format(cart.total)}</td></tr>
              </tfoot>
            </table>
          </div>
          <p className={styles.note}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v6m0 3v1" /></svg>
            <span>Les prix sont affichés : <strong>TTC</strong>, hors frais de livraison.</span>
          </p>
        </div>
      </section>
    </div>
  );
}
