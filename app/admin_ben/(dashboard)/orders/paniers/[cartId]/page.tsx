"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ImageOff, Mail, Phone, ShoppingBag } from "lucide-react";

import { getShopCart, type ShopCartDetail } from "@/lib/api/abandoned-carts";
import { pmFonts } from "../../../products/fonts";
import "../../../products/products-table.css";
import "./cart.css";

const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const day = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
const moment = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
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

  const back = (
    <Link className="cd-back" href="/admin_ben/orders?tab=paniers">
      <ArrowLeft aria-hidden="true" /> Paniers abandonnés
    </Link>
  );
  if (!cart) {
    return (
      <div className={`pm cd ${pmFonts}`}>
        {back}
        {error ? <p className="pm-alert" role="alert">{error}</p> : <p className="cd-muted" role="status">Chargement du panier…</p>}
      </div>
    );
  }

  const { client, order } = cart;
  const name = client ? `${client.firstName} ${client.lastName}` : cart.name || "Visiteur anonyme";
  const email = client?.email ?? cart.email;
  const phone = cart.phone || client?.phoneNumber;
  const initials = client || cart.name ? name.split(/\s+/).map((word) => word[0]).slice(0, 2).join("").toUpperCase() : "?";
  const units = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const ordered = Boolean(order || cart.orderedAt);

  return (
    <div className={`pm cd ${pmFonts}`}>
      {back}

      <header className="cd-head">
        <div>
          <h1>
            Panier n° {cart.number}
            <span className={ordered ? "cd-state is-done" : "cd-state"}>{ordered ? "Commandé" : "Non commandé"}</span>
          </h1>
          <p>Créé le {moment.format(new Date(cart.createdAt))} · dernière activité le {moment.format(new Date(cart.updatedAt))}</p>
        </div>
        <p className="cd-sum">
          <strong>{euro.format(cart.total)}</strong>
          <span>{units} article{units > 1 ? "s" : ""} · TTC</span>
        </p>
      </header>

      <div className="cd-grid">
        <section className="cd-card" aria-labelledby="cd-items">
          <h2 id="cd-items">Contenu du panier</h2>
          {cart.items.length ? (
            <ul className="cd-items">
              {cart.items.map((item, index) => (
                <li key={`${item.id}-${index}`}>
                  <span className="cd-thumb">
                    {item.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.image} alt="" />
                    ) : <ImageOff aria-hidden="true" />}
                  </span>
                  <div className="cd-product">
                    <Link href={`/admin_ben/products/add_product?id=${encodeURIComponent(item.id)}`}>
                      {item.title}
                      {item.variantLabel ? ` · ${item.variantLabel}` : ""}
                    </Link>
                    <small>
                      {item.reference ? `Réf. ${item.reference} · ` : ""}
                      <span className={item.stock !== null && item.stock < item.quantity ? "cd-short" : undefined}>Stock : {item.stock ?? "--"}</span>
                    </small>
                  </div>
                  <span className="cd-price">{item.quantity} × {euro.format(item.unitPrice)}</span>
                  <strong className="cd-line">{euro.format(item.unitPrice * item.quantity)}</strong>
                </li>
              ))}
            </ul>
          ) : <p className="cd-muted cd-pad">Ce panier est vide.</p>}
          <div className="cd-total">
            <span>Total produits <small>TTC, hors frais de livraison</small></span>
            <strong>{euro.format(cart.total)}</strong>
          </div>
        </section>

        <div className="cd-side">
          <section className="cd-card" aria-labelledby="cd-client">
            <h2 id="cd-client">Client</h2>
            <div className="cd-pad">
              <div className="cd-who">
                <span className="cd-avatar" aria-hidden="true">{initials}</span>
                <div>
                  <p>{name}</p>
                  <small>{client ? `Compte créé le ${formatDay(client.createdAt)}` : "Visiteur sans compte"}</small>
                </div>
              </div>
              {email ? <a className="cd-contact" href={`mailto:${email}`}><Mail aria-hidden="true" /> {email}</a> : null}
              {phone ? <a className="cd-contact" href={`tel:${phone.replace(/\s/g, "")}`}><Phone aria-hidden="true" /> {phone}</a> : null}
              {!email && !phone ? <p className="cd-muted">Aucun contact laissé.</p> : null}
              {client ? (
                <dl className="cd-stats">
                  <div><dt>Commandes validées</dt><dd>{client.orders}</dd></div>
                  <div><dt>Total dépensé</dt><dd>{euro.format(client.spent)}</dd></div>
                </dl>
              ) : null}
            </div>
          </section>

          <section className="cd-card" aria-labelledby="cd-order">
            <h2 id="cd-order">Commande</h2>
            <div className="cd-pad">
              {order ? (
                <>
                  <p>Commande <strong>{order.reference ?? order.id.slice(-8)}</strong> créée à partir de ce panier, le {formatDay(order.createdAt)} ({euro.format(order.total)}).</p>
                  <Link className="cd-action" href={`/admin_ben/orders/${encodeURIComponent(order.id)}`}>Voir la commande <ArrowRight aria-hidden="true" /></Link>
                </>
              ) : (
                <>
                  <p>{cart.orderedAt ? "Ce panier a été commandé." : "Aucune commande créée à partir de ce panier."}</p>
                  {cart.orderedAt ? null : client ? (
                    <Link className="cd-action" href={`/admin_ben/orders/paniers/${encodeURIComponent(cart.id)}/commande`}>
                      <ShoppingBag aria-hidden="true" /> Créer une commande
                    </Link>
                  ) : (
                    <p className="cd-muted">Ce visiteur n’a pas de compte client : aucune commande possible.</p>
                  )}
                </>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
