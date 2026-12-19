"use client";

import { type ReactNode, use, useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge, Banner, Button, Card, Spinner, Text, TextField } from "@shopify/polaris";
import { ArrowLeft, Eye, ExternalLink, Mail, MapPin, MessageSquare, Pencil, ShoppingBasket, ShoppingCart, Tag, User, Package } from "lucide-react";
import { useAdminSession } from "@/components/admin/admin-session";
import { getAdminClientOverview, openClientAccount, saveAdminClientNote } from "@/lib/api/admin-clients";
import { useOrderStates } from "@/lib/use-order-states";
import { ClientEditModal } from "../client-edit-modal";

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
    <Card padding="0">
      <div className="flex items-center justify-between gap-3 border-b border-[#e3e8ee] px-4 py-3">
        <div className="flex items-center gap-2.5 text-[#363a41]">
          <span className="text-[#6c868e]" aria-hidden="true">{icon}</span>
          <h2 className="text-base font-semibold">{title}</h2>
          {count !== undefined ? <span className="rounded bg-[#25b9d7] px-1.5 text-xs font-bold leading-5 text-white">{count}</span> : null}
        </div>
        {action}
      </div>
      <div className="px-4 py-3">{children}</div>
    </Card>
  );
}

const th = "border-b-2 border-[#25b9d7] px-2 py-2 text-left text-xs font-semibold text-[#363a41]";
const td = "border-b border-[#e3e8ee] px-2 py-2 text-sm text-[#363a41]";

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-5 text-center text-sm text-[#6c868e]">{children}</p>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,10rem)_1fr] gap-4 py-1.5 text-sm">
      <dt className="text-right text-[#6c868e]">{label}</dt>
      <dd className="min-w-0 break-words text-[#363a41]">{children}</dd>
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
  useEffect(() => setNote(savedNote), [savedNote]);

  if (query.isLoading) {
    return <div className="grid min-h-64 place-items-center"><Spinner accessibilityLabel="Chargement du client" /></div>;
  }
  if (query.isError || !query.data) {
    return (
      <div className="space-y-4">
        <Link href="/admin_ben/clients" className="inline-flex items-center gap-1.5 text-sm text-[#168ca8] hover:underline"><ArrowLeft className="size-4" aria-hidden="true" />Clients</Link>
        <Banner tone="critical">{query.error instanceof Error ? query.error.message : "Client introuvable."}</Banner>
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

  return (
    <div className="space-y-4">
      <div>
        <Link href="/admin_ben/clients" className="inline-flex items-center gap-1.5 text-sm text-[#168ca8] hover:underline"><ArrowLeft className="size-4" aria-hidden="true" />Clients</Link>
        <h1 className="mt-1 text-2xl font-semibold text-[#363a41]">Informations sur le client {client.firstName.charAt(0)}. {client.lastName.toUpperCase()}</h1>
      </div>

      {actionError ? <Banner tone="critical" onDismiss={() => setActionError(null)}>{actionError}</Banner> : null}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Section
            icon={<User className="size-5" />}
            title={`${fullName} - ${client.email}`}
            action={canEdit ? <Button icon={<Pencil className="size-4" aria-hidden="true" />} accessibilityLabel="Modifier le client" onClick={() => setEditing(true)} /> : undefined}>
            <dl>
              <Row label="Titre de civilité">{title}</Row>
              <Row label="Âge">{client.age !== null ? `${client.age} ans (date de naissance : ${day(client.birthDate)})` : "—"}</Row>
              <Row label="Téléphone">{client.phoneNumber ? <a href={`tel:${client.phoneNumber.replace(/\s/g, "")}`} className="text-[#168ca8] hover:underline">{client.phoneNumber}</a> : "—"}</Row>
              {client.company ? <Row label="Société">{client.company}</Row> : null}
              {client.numberIdFiscale ? <Row label="Matricule fiscal">{client.numberIdFiscale}</Row> : null}
              <Row label="Date d’inscription">{dayTime(client.createdAt)}</Row>
              <Row label="Dernière visite">{dayTime(client.lastVisitAt)}</Row>
              <Row label="Inscriptions">
                <span className="flex flex-wrap gap-1.5">
                  <Badge tone={client.newsletter ? "success" : "critical"}>{`${client.newsletter ? "Oui" : "Non"} · Lettre d’informations`}</Badge>
                  <Badge tone={client.partnerOffers ? "success" : "critical"}>{`${client.partnerOffers ? "Oui" : "Non"} · Offres partenaires`}</Badge>
                </span>
              </Row>
              <Row label="Dernière mise à jour">{dayTime(client.updatedAt)}</Row>
              <Row label="État"><Badge tone={client.isActive ? "success" : "critical"}>{client.isActive ? "Activé" : "Désactivé"}</Badge></Row>
            </dl>
          </Section>

          <Section icon={<ShoppingBasket className="size-5" />} title="Commandes" count={orders.length}>
            {orders.length === 0 ? <Empty>Ce client n’a pas encore passé de commande.</Empty> : (
              <>
                <div className="mb-3 flex flex-wrap gap-x-8 gap-y-2 rounded border border-[#e3e8ee] px-4 py-3 text-sm">
                  <span>Commandes valides : <b className="rounded bg-[#70b580] px-1.5 text-white">{totals.validCount}</b> pour un montant total de <b>{euro(totals.validAmount)}</b></span>
                  <span>Commandes non valides : <b className="rounded bg-[#f54c3e] px-1.5 text-white">{totals.invalidCount}</b></span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[34rem] border-collapse">
                    <thead><tr><th className={th}>Réf.</th><th className={th}>Date</th><th className={th}>Paiement</th><th className={th}>État</th><th className={th}>Produits</th><th className={`${th} text-right`}>Total payé</th><th className={th}><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody>
                      {orders.map((order) => {
                        const color = colors[order.etat];
                        return (
                          <tr key={order.id}>
                            <td className={`${td} font-medium`}>{order.reference || `…${order.id.slice(-6)}`}</td>
                            <td className={`${td} whitespace-nowrap`}>{day(order.createdAt)}</td>
                            <td className={td}>{order.paymentType || PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod}</td>
                            <td className={td}>
                              <span className="inline-block rounded px-2 py-0.5 text-xs font-semibold" style={{ backgroundColor: color?.backgroundColor ?? "#eef1f5", color: color?.textColor ?? "#363a41" }}>{order.etat.replace(/_/g, " ")}</span>
                            </td>
                            <td className={td}>{order.itemCount}</td>
                            <td className={`${td} whitespace-nowrap text-right`}>{euro(order.total)}</td>
                            <td className={td}><Link href={`/admin_ben/orders/${order.id}`} aria-label={`Voir la commande ${order.reference || order.id}`} title="Voir la commande" className="grid size-8 place-items-center rounded text-[#6c868e] hover:bg-[#f2f5f8] hover:text-[#168ca8]"><Eye className="size-4" aria-hidden="true" /></Link></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Section>

          <Section icon={<ShoppingCart className="size-5" />} title="Paniers abandonnés" count={carts.length}>
            {carts.length === 0 ? <Empty>Aucun panier abandonné pour le numéro de ce client.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[28rem] border-collapse">
                  <thead><tr><th className={th}>Date</th><th className={th}>Produit</th><th className={th}>Qté</th><th className={`${th} text-right`}>Total</th><th className={th}>État</th></tr></thead>
                  <tbody>
                    {carts.map((cart) => (
                      <tr key={cart.id}>
                        <td className={`${td} whitespace-nowrap`}>{day(cart.createdAt)}</td>
                        <td className={td}>{cart.productTitle}</td>
                        <td className={td}>{cart.quantity}</td>
                        <td className={`${td} whitespace-nowrap text-right`}>{euro(cart.unitPrice * cart.quantity)}</td>
                        <td className={td}><Badge tone={cart.converted ? "success" : "attention"}>{cart.converted ? "Commandé" : "Abandonné"}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          <Section icon={<Package className="size-5" />} title="Produits achetés" count={products.length}>
            {products.length === 0 ? <Empty>Aucun produit acheté.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[24rem] border-collapse">
                  <thead><tr><th className={th}>Dernier achat</th><th className={th}>Nom</th><th className={`${th} text-right`}>Quantité</th></tr></thead>
                  <tbody>
                    {products.map((product, index) => (
                      <tr key={`${product.title}-${index}`}>
                        <td className={`${td} whitespace-nowrap`}>{day(product.lastAt)}</td>
                        <td className={td}>{product.title}{product.variantLabel ? <span className="text-[#6c868e]"> · {product.variantLabel}</span> : null}</td>
                        <td className={`${td} text-right`}>{product.quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </div>

        <div className="space-y-4">
          <Section icon={<Pencil className="size-5" />} title="Note privée">
            <div className="mb-3 rounded border border-[#25b9d7] bg-[#f4fbfd] px-3 py-2.5 text-sm text-[#363a41]">Cette note sera visible par tous les employés, mais pas par le client.</div>
            <TextField
              label="Note privée"
              labelHidden
              multiline={3}
              autoComplete="off"
              placeholder="Ajoutez une note concernant ce client. Elle ne sera visible que par vous."
              value={note}
              disabled={!canEdit}
              onChange={(value) => { setNote(value); setNoteState("idle"); }}
              maxLength={4000}
            />
            {canEdit ? (
              <div className="mt-3 flex items-center justify-end gap-3">
                {noteState === "saved" ? <span className="text-sm text-[#2e7d4f]" role="status">Note enregistrée.</span> : null}
                {noteState === "error" ? <span className="text-sm text-[#c0392b]" role="alert">Enregistrement impossible.</span> : null}
                <Button variant="primary" loading={noteState === "saving"} disabled={note === savedNote} onClick={() => void saveNote()}>Enregistrer</Button>
              </div>
            ) : null}
          </Section>

          <Section icon={<MessageSquare className="size-5" />} title="Messages" count={messages.length}>
            {messages.length === 0 ? <Empty>{fullName} ne vous a jamais contacté.</Empty> : (
              <ul className="divide-y divide-[#e3e8ee]">
                {messages.map((message) => (
                  <li key={message.id} className="py-2.5 text-sm">
                    <div className="flex items-center justify-between gap-3 text-xs text-[#6c868e]"><span>{dayTime(message.createdAt)}</span>{!message.isRead ? <Badge tone="attention">Non lu</Badge> : null}</div>
                    <p className="mt-0.5 font-medium text-[#363a41]">{message.subject || "Sans objet"}</p>
                    <p className="line-clamp-2 text-[#6c868e]">{message.message}</p>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex justify-end">
              <Link href={`/admin_ben/email?to=${encodeURIComponent(client.email)}`} className="inline-flex items-center gap-1.5 text-sm text-[#168ca8] hover:underline"><Mail className="size-4" aria-hidden="true" />Écrire à ce client</Link>
            </div>
          </Section>

          <Section icon={<Tag className="size-5" />} title="Bons de réduction" count={coupons.length}>
            {coupons.length === 0 ? <Empty>{fullName} n’a pas utilisé de bon de réduction.</Empty> : (
              <ul className="divide-y divide-[#e3e8ee]">
                {coupons.map((coupon) => (
                  <li key={coupon.code} className="flex items-center justify-between py-2 text-sm"><span className="font-mono font-semibold">{coupon.code}</span><span className="text-[#6c868e]">{coupon.uses} commande{coupon.uses > 1 ? "s" : ""}</span></li>
                ))}
              </ul>
            )}
          </Section>

          <Section icon={<MapPin className="size-5" />} title="Adresses" count={addresses.length}>
            {addresses.length === 0 ? <Empty>Aucune adresse enregistrée.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[26rem] border-collapse">
                  <thead><tr><th className={th}>Nom</th><th className={th}>Adresse</th><th className={th}>Pays</th><th className={th}>Téléphone</th></tr></thead>
                  <tbody>
                    {addresses.map((address) => (
                      <tr key={address.id}>
                        <td className={td}>{fullName}</td>
                        <td className={td}>{[address.street, [address.zipCode, address.City].filter(Boolean).join(" "), address.state].filter(Boolean).join(", ")}</td>
                        <td className={td}>{address.country}</td>
                        <td className={`${td} whitespace-nowrap`}>{client.phoneNumber || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          {canEdit ? (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Text as="h2" variant="headingSm">Se connecter en tant que ce client</Text>
                  <Text as="p" tone="subdued">Ouvre la boutique dans un nouvel onglet avec la session de {fullName}.</Text>
                </div>
                <Button icon={<ExternalLink className="size-4" aria-hidden="true" />} disabled={!client.isActive} onClick={() => void loginAs()}>Se connecter</Button>
              </div>
            </Card>
          ) : null}
        </div>
      </div>

      <ClientEditModal client={editing ? client : null} onClose={() => setEditing(false)} onSaved={refresh} />
    </div>
  );
}
