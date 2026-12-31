"use client";

import { type ReactNode, use, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, ExternalLink, Loader2, Mail, MapPin, MessageSquare, NotebookPen, Package, Pencil, Phone, ShoppingBag, ShoppingCart, Tag, UserRound } from "lucide-react";
import { useAdminSession } from "@/components/admin/admin-session";
import { getAdminClientOverview, openClientAccount, saveAdminClientNote } from "@/lib/api/admin-clients";
import { useOrderStates } from "@/lib/use-order-states";
import { pmFonts } from "../../products/fonts";
import { ClientEditModal } from "../client-edit-modal";
import "../../products/products-table.css";
import "../clients.css";
import "./client-sheet.css";

const euro = (value: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(value);

function day(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("fr-FR");
}

function dayTime(value: string | null | undefined) {
  if (!value) return "Jamais";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Jamais" : date.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "medium" });
}

const PAYMENT_LABELS: Record<string, string> = { COD: "Paiement à la livraison", CARD: "Carte bancaire", BANK: "Virement bancaire", BANK_TRANSFER: "Virement bancaire" };

function Section({ icon, title, count, action, children }: { icon: ReactNode; title: string; count?: number; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="cs-card" aria-label={title}>
      <header>
        <span aria-hidden="true">{icon}</span>
        <h2>{title}</h2>
        {count !== undefined ? <em>{count}</em> : null}
        {action}
      </header>
      <div className="cs-body">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="cs-empty">{children}</p>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default function AdminClientSheetPage({ params }: { params: Promise<{ clientId: string }> }) {
  const { clientId } = use(params);
  const { can } = useAdminSession();
  const canEdit = can("clients.edit");
  const queryClient = useQueryClient();
  const { colors } = useOrderStates();
  const query = useQuery({ queryKey: ["admin-client-overview", clientId], queryFn: () => getAdminClientOverview(clientId) });

  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [noteState, setNoteState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [actionError, setActionError] = useState<string | null>(null);
  const savedNote = query.data?.client.privateNote ?? "";
  // The note on screen follows the saved one when that changes.
  const [loadedNote, setLoadedNote] = useState("");
  if (loadedNote !== savedNote) {
    setLoadedNote(savedNote);
    setNote(savedNote);
  }

  if (query.isLoading) {
    return (
      <div className="cs-wait" role="status">
        <Loader2 className="pm-spin" aria-hidden="true" />
        <span className="visually-hidden">Chargement du client</span>
      </div>
    );
  }
  if (query.isError || !query.data) {
    return (
      <div className={`pm cs ${pmFonts}`}>
        <Link href="/admin_ben/clients" className="cs-back"><ArrowLeft aria-hidden="true" />Clients</Link>
        <p className="pm-alert" role="alert">{query.error instanceof Error ? query.error.message : "Client introuvable."}</p>
      </div>
    );
  }

  const { client, orders, totals, addresses, messages, carts, coupons, products } = query.data;
  const fullName = `${client.firstName} ${client.lastName}`.trim();
  const title = client.Titre === "M" ? "M." : client.Titre;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin-client-overview", clientId] });

  async function saveNote() {
    setNoteState("saving");
    try {
      await saveAdminClientNote(clientId, note);
      setNoteState("saved");
      refresh();
    } catch {
      setNoteState("error");
    }
  }

  async function loginAs() {
    setActionError(null);
    try {
      await openClientAccount(clientId);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Connexion au compte impossible.");
    }
  }

  const initials = `${client.firstName.charAt(0)}${client.lastName.charAt(0)}`.toUpperCase() || "?";
  const figures = [
    { label: "Commandes valides", value: totals.validCount.toLocaleString("fr-FR") },
    { label: "Montant total", value: euro(totals.validAmount) },
    { label: "Panier moyen", value: totals.validCount ? euro(totals.validAmount / totals.validCount) : "—" },
    { label: "Commandes non valides", value: totals.invalidCount.toLocaleString("fr-FR") },
  ];

  return (
    <div className={`pm cs ${pmFonts}`}>
      <Link href="/admin_ben/clients" className="cs-back"><ArrowLeft aria-hidden="true" />Clients</Link>

      <header className="cs-hero">
        <span className="cs-avatar" aria-hidden="true">{initials}</span>
        <div className="cs-identity">
          <h1>{title === "Autre" ? "" : `${title} `}{fullName || client.email}</h1>
          <p>
            <a href={`mailto:${client.email}`}>{client.email}</a>
            {client.phoneNumber ? <a href={`tel:${client.phoneNumber.replace(/\s/g, "")}`}><Phone aria-hidden="true" />{client.phoneNumber}</a> : null}
          </p>
          <ul>
            <li data-on={client.isActive}>{client.isActive ? "Compte activé" : "Compte désactivé"}</li>
            <li data-on={client.newsletter}>{client.newsletter ? "Lettre d’informations" : "Sans lettre d’informations"}</li>
            <li data-on={client.partnerOffers}>{client.partnerOffers ? "Offres partenaires" : "Sans offres partenaires"}</li>
          </ul>
        </div>
        <div className="cs-actions">
          <Link href={`/admin_ben/email?to=${encodeURIComponent(client.email)}`}><Mail aria-hidden="true" />Écrire</Link>
          {canEdit ? (
            <>
              <button type="button" onClick={() => setEditing(true)}><Pencil aria-hidden="true" />Modifier</button>
              <button type="button" className="is-main" disabled={!client.isActive} title={`Ouvre la boutique dans un nouvel onglet avec la session de ${fullName}.`} onClick={() => void loginAs()}>
                <ExternalLink aria-hidden="true" />Se connecter en tant que ce client
              </button>
            </>
          ) : null}
        </div>
      </header>

      {actionError ? <p className="pm-alert" role="alert">{actionError}</p> : null}

      <dl className="cl-figures">
        {figures.map((figure) => (
          <div key={figure.label}>
            <dt>{figure.label}</dt>
            <dd>{figure.value}</dd>
          </div>
        ))}
      </dl>

      <div className="cs-columns">
        <div>
          <Section icon={<ShoppingBag />} title="Commandes" count={orders.length}>
            {orders.length === 0 ? <Empty>Ce client n’a pas encore passé de commande.</Empty> : (
              <ul className="cs-list">
                {orders.map((order) => {
                  const color = colors[order.etat];
                  return (
                    <li key={order.id}>
                      <Link href={`/admin_ben/orders/${order.id}`} className="cs-line is-link">
                        <span className="cs-grow">
                          <strong>{order.reference || `…${order.id.slice(-6)}`}</strong>
                          <small>{day(order.createdAt)} · {order.itemCount} produit{order.itemCount > 1 ? "s" : ""} · {order.paymentType || PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod}</small>
                        </span>
                        <span className="cs-state" style={{ backgroundColor: color?.backgroundColor, color: color?.textColor }}>{order.etat.replace(/_/g, " ")}</span>
                        <b className="cs-amount">{euro(order.total)}</b>
                        <ChevronRight aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section icon={<Package />} title="Produits achetés" count={products.length}>
            {products.length === 0 ? <Empty>Aucun produit acheté.</Empty> : (
              <ul className="cs-list">
                {products.map((product, index) => (
                  <li key={`${product.title}-${index}`} className="cs-line">
                    <span className="cs-grow">
                      <strong>{product.title}</strong>
                      <small>{product.variantLabel ? `${product.variantLabel} · ` : ""}Dernier achat le {day(product.lastAt)}</small>
                    </span>
                    <b className="cs-amount">× {product.quantity}</b>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section icon={<ShoppingCart />} title="Paniers abandonnés" count={carts.length}>
            {carts.length === 0 ? <Empty>Aucun panier abandonné pour le numéro de ce client.</Empty> : (
              <ul className="cs-list">
                {carts.map((cart) => (
                  <li key={cart.id} className="cs-line">
                    <span className="cs-grow">
                      <strong>{cart.productTitle}</strong>
                      <small>{day(cart.createdAt)} · quantité {cart.quantity}</small>
                    </span>
                    <span className={cart.converted ? "cs-tag is-good" : "cs-tag is-warn"}>{cart.converted ? "Commandé" : "Abandonné"}</span>
                    <b className="cs-amount">{euro(cart.unitPrice * cart.quantity)}</b>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div>
          <Section icon={<UserRound />} title="Informations">
            <dl className="cs-facts">
              <Row label="Titre de civilité">{title}</Row>
              <Row label="Âge">{client.age !== null ? `${client.age} ans (né(e) le ${day(client.birthDate)})` : "—"}</Row>
              {client.company ? <Row label="Société">{client.company}</Row> : null}
              {client.numberIdFiscale ? <Row label="Matricule fiscal">{client.numberIdFiscale}</Row> : null}
              <Row label="Inscription">{dayTime(client.createdAt)}</Row>
              <Row label="Dernière visite">{dayTime(client.lastVisitAt)}</Row>
              <Row label="Mise à jour">{dayTime(client.updatedAt)}</Row>
            </dl>
          </Section>

          <Section icon={<NotebookPen />} title="Note privée">
            <textarea
              className="pm-input cs-note"
              rows={3}
              maxLength={4000}
              aria-label="Note privée"
              placeholder="Visible par les employés, jamais par le client."
              value={note}
              disabled={!canEdit}
              onChange={(event) => { setNote(event.target.value); setNoteState("idle"); }}
            />
            {canEdit ? (
              <div className="cs-save">
                {noteState === "saved" ? <span role="status">Note enregistrée.</span> : null}
                {noteState === "error" ? <span className="is-error" role="alert">Enregistrement impossible.</span> : null}
                <button type="button" disabled={note === savedNote || noteState === "saving"} onClick={() => void saveNote()}>
                  {noteState === "saving" ? <Loader2 className="pm-spin" aria-hidden="true" /> : null}
                  Enregistrer
                </button>
              </div>
            ) : null}
          </Section>

          <Section icon={<MapPin />} title="Adresses" count={addresses.length}>
            {addresses.length === 0 ? <Empty>Aucune adresse enregistrée.</Empty> : (
              <ul className="cs-list">
                {addresses.map((address) => (
                  <li key={address.id} className="cs-line">
                    <span className="cs-grow">
                      <strong>{address.street}</strong>
                      <small>{[[address.zipCode, address.City].filter(Boolean).join(" "), address.state, address.country].filter(Boolean).join(", ")}</small>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section icon={<MessageSquare />} title="Messages" count={messages.length}>
            {messages.length === 0 ? <Empty>{fullName} ne vous a jamais contacté.</Empty> : (
              <ul className="cs-list">
                {messages.map((message) => (
                  <li key={message.id} className="cs-message">
                    <small>{dayTime(message.createdAt)}{!message.isRead ? <span className="cs-tag is-warn">Non lu</span> : null}</small>
                    <strong>{message.subject || "Sans objet"}</strong>
                    <p>{message.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section icon={<Tag />} title="Bons de réduction" count={coupons.length}>
            {coupons.length === 0 ? <Empty>{fullName} n’a pas utilisé de bon de réduction.</Empty> : (
              <ul className="cs-list">
                {coupons.map((coupon) => (
                  <li key={coupon.code} className="cs-line">
                    <code className="cs-grow">{coupon.code}</code>
                    <small>{coupon.uses} commande{coupon.uses > 1 ? "s" : ""}</small>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>

      <ClientEditModal client={editing ? client : null} onClose={() => setEditing(false)} onSaved={refresh} />
    </div>
  );
}
