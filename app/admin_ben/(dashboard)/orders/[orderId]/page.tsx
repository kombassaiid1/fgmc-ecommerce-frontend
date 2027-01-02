"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banner, BlockStack, Button, Card, InlineGrid, Spinner, Text } from "./ui";
import { useAdminSession } from "@/components/admin/admin-session";
import { openClientAccount } from "@/lib/api/admin-clients";
import { updateOrderInDolibarr, syncOrderToDolibarr, getInvoicePdfUrl, getAdminOrder, getDeliverySlipUrl, getOrderPreview, getProFormaUrl, updateOrderStatus, type OrderDetail, type OrderPreview } from "@/lib/api/orders";
import { useOrderStates } from "@/lib/use-order-states";
import { toast } from "sonner";
import { ArrowLeft, ArrowLeftRight, ArrowRight, ChevronDown, File, History, Printer, ReceiptText, RefreshCw, RotateCcw, Truck, UploadCloud } from "lucide-react";
import { GlsShippingCard } from "./gls-shipping-card";
import { CarrierEdit } from "./carrier-edit";
import { ColissimoShippingCard } from "./colissimo-shipping-card";
import { CustomerCard } from "./customer-card";
import { OrderDocuments } from "./order-documents";
import { getOrderRefunds, retryOrderRefund, type OrderRefund, type RefundContext } from "@/lib/api/order-refunds";
import { OrderPaymentsCard } from "./order-payments-card";
import { OrderProductsCard } from "./order-products-card";
import { pmFonts } from "../../products/fonts";

const orderActionBase = "inline-flex min-h-9 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pm-mat)] disabled:opacity-50";
const orderActionClass = `${orderActionBase} border-[var(--pm-line)] bg-white font-medium text-[var(--pm-ink)] hover:bg-[var(--pm-wash)]`;
const statusOrder = new Intl.Collator("fr", { sensitivity: "base" });

function formatMoney(value: number | null | undefined) {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(Number.isFinite(amount) ? amount : 0);
}

function formatDate(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

const GLS_LABELS: Record<string, string> = { HOME: "GLS En entreprise", RELAY: "GLS En Relais", FLEX: "GLS À domicile", EXPRESS: "GLS Express" };

/** A date as PrestaShop shows it in the status history: 2026-11-18 15:22:22. */
function historyDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const two = (number: number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

function Detail({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <div>
      <p className="text-xs font-semibold text-[var(--pm-muted)]">{label}</p>
      <p className="mt-1 break-words text-sm text-[var(--pm-ink)]">{value || "—"}</p>
    </div>
  );
}

export default function AdminOrderDetailPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  return <AdminOrderDetail key={orderId} orderId={orderId} />;
}

function AdminOrderDetail({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { can } = useAdminSession();
  const canOpenClientAccount = can("clients.edit");
  const canEditOrder = can("orders.edit");
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const { options: statusOptions, colors: statusColors } = useOrderStates();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [openingClientAccount, setOpeningClientAccount] = useState(false);
  const [nextStatus, setNextStatus] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [updating, setUpdating] = useState(false);
  // A failed sync can leave a half-made Dolibarr order: the button stays usable to finish it.
  const [syncFailed, setSyncFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"status" | "documents" | "carriers" | "returns">("status");
  const [refundOrderId, setRefundOrderId] = useState<string | null>(null);
  // A product line is being edited: the products card takes the full width.
  const [editingProducts, setEditingProducts] = useState(false);
  const [refunds, setRefunds] = useState<{ orderId: string; context: RefundContext | null; error?: string } | null>(null);
  const [preview, setPreview] = useState<{ id: string; data?: OrderPreview } | null>(null);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAdminOrder(orderId);
      setOrder(data);
      setNextStatus(data.etat);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Impossible de charger cette commande.");
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    let cancelled = false;
    getOrderPreview(orderId)
      .then((data) => {
        if (!cancelled) setPreview({ id: orderId, data });
      })
      .catch(() => {
        if (!cancelled) setPreview({ id: orderId });
      });
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  // The shipping cards read the delivery choice once: a new carrier remounts them.
  const [carrierVersion, setCarrierVersion] = useState(0);
  const refreshPreview = useCallback(() => getOrderPreview(orderId).then((data) => setPreview({ id: orderId, data })).catch(() => undefined), [orderId]);

  useEffect(() => {
    let cancelled = false;
    getOrderRefunds(orderId).then((context) => {
      if (!cancelled) setRefunds({ orderId, context });
    }).catch((error: unknown) => {
      if (!cancelled) setRefunds({ orderId, context: null, error: error instanceof Error ? error.message : "Impossible de charger les remboursements." });
    });
    return () => { cancelled = true; };
  }, [orderId, order?.paid]);

  useEffect(() => {
    if (tab !== "documents") return;
    const refresh = () => void refreshPreview();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [tab, refreshPreview]);

  const carrierChanged = async () => {
    await Promise.all([loadOrder(), refreshPreview()]);
    setCarrierVersion((version) => version + 1);
  };

  const saveStatus = async () => {
    if (!order || !canEditOrder || saving) return;
    setSaving(true);
    try {
      await updateOrderStatus(order.id, nextStatus);
      toast.success("Statut de commande mis à jour.");
      await loadOrder();
      await refreshPreview();
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : "Impossible de mettre à jour la commande.");
    } finally {
      setSaving(false);
    }
  };

  const syncToDolibarr = async () => {
    if (!order || !canEditOrder || syncing) return;
    setSyncing(true);
    try {
      await syncOrderToDolibarr(order.id);
      setSyncFailed(false);
      toast.success("Commande synchronisée avec Dolibarr.");
    } catch (syncError) {
      setSyncFailed(true);
      toast.error(syncError instanceof Error ? syncError.message : "Synchronisation Dolibarr impossible.");
    }
    // Reloaded in both cases, without the page spinner: the order may now have its Dolibarr ID.
    try {
      setOrder(await getAdminOrder(orderId));
    } catch {
      toast.error("Rechargez la page pour voir l’état de la synchronisation.");
    } finally {
      setSyncing(false);
    }
  };

  const updateInDolibarr = async () => {
    if (!order || !canEditOrder || updating || syncing) return;
    if (!window.confirm("Mettre à jour cette commande dans Dolibarr ?\n\nSes lignes seront remplacées par celles de la boutique et la facture brouillon sera recréée. Les modifications faites à la main dans Dolibarr sur ces lignes seront perdues. Une facture déjà validée n’est pas modifiée.")) return;
    setUpdating(true);
    try {
      const { linesUpdated } = await updateOrderInDolibarr(order.id);
      toast.success(linesUpdated ? "Commande mise à jour dans Dolibarr." : "Référence client mise à jour. Les lignes sont verrouillées dans Dolibarr et n’ont pas changé.");
    } catch (updateError) {
      toast.error(updateError instanceof Error ? updateError.message : "Mise à jour Dolibarr impossible.");
    }
    try {
      setOrder(await getAdminOrder(orderId));
    } catch {
      toast.error("Rechargez la page pour voir l’état de la commande.");
    } finally {
      setUpdating(false);
    }
  };

  const currentPreview = preview?.id === orderId ? (preview.data ?? null) : null;
  const onNoteSaved = can("orders.edit") ? (privateNote: string | null) => {
    setOrder((current) => current?.id === orderId ? { ...current, privateNote } : current);
  } : undefined;

  async function loginAsClient() {
    const clientId = order?.Client?.id;
    if (!clientId || !canOpenClientAccount || openingClientAccount) return;

    setOpeningClientAccount(true);
    try {
      await openClientAccount(clientId);
    } catch (loginError) {
      toast.error(loginError instanceof Error ? loginError.message : "Connexion au compte impossible.");
    } finally {
      setOpeningClientAccount(false);
    }
  }

  if (loading) return <div className={`pm flex justify-center py-16 ${pmFonts}`}><Spinner accessibilityLabel="Chargement de la commande" size="large" /></div>;
  if (error || !order) return <div className={`pm od-page ${pmFonts}`}><div><Button onClick={() => router.push("/admin_ben/orders")}>← Retour aux commandes</Button></div><Banner tone="critical" title={error ?? "Commande introuvable."} /></div>;

  const customerName = order.Client
    ? `${order.Client.Titre === "Mme" ? "Mme" : order.Client.Titre === "Autre" ? "" : "M"} ${order.Client.firstName} ${order.Client.lastName}`.trim()
    : order.guestName || "Client invité";
  const refunding = refundOrderId === orderId;
  const synced = Boolean(order.dolibarrId) && !syncFailed;
  const refundContext = refunds?.orderId === orderId ? refunds.context : null;
  const orderRefunds = refundContext?.refunds ?? [];
  // The validated Dolibarr invoice, opened through the shop (it does not need a public link made in Dolibarr).
  const invoiceUrl = order.dolibarrInvoice && !/^\(?PROV/i.test(order.dolibarrInvoice.reference) ? getInvoicePdfUrl(order.id) : undefined;

  function updateRefund(refund: OrderRefund) {
    setRefunds((current) => {
      if (!current?.context || current.orderId !== orderId) return current;
      const previous = current.context.refunds.find((row) => row.id === refund.id);
      const previouslyReserved = previous && previous.status !== "failed" ? previous.amountCents : 0;
      const reserved = refund.status !== "failed" ? refund.amountCents : 0;
      return { orderId, context: {
        ...current.context,
        remainingCents: Math.max(0, current.context.remainingCents + previouslyReserved - reserved),
        refunds: [refund, ...current.context.refunds.filter((row) => row.id !== refund.id)],
      } };
    });
  }

  function onRefundSaved(refund: OrderRefund) {
    updateRefund(refund);
    setRefundOrderId(null);
    setTab("documents");
    requestAnimationFrame(() => document.getElementById("order-tab-documents")?.focus());
  }

  function cancelRefund() {
    setRefundOrderId(null);
    requestAnimationFrame(() => document.getElementById("order-partial-refund-action")?.focus());
  }

  const invoiceCard = (
    <Card padding="0">
      <div className="border-b border-[var(--pm-line)] px-4 py-3"><Text as="h2" variant="headingMd">Facture Dolibarr</Text></div>
      <div className="flex flex-wrap items-center justify-between gap-4 p-4">
        {order.dolibarrInvoice ? (
          <div className="grid flex-1 gap-4 sm:grid-cols-3">
            <Detail label="Référence" value={order.dolibarrInvoice.reference} />
            <Detail label="Statut" value={order.dolibarrInvoice.status} />
            <Detail label="Date" value={formatDate(order.dolibarrInvoice.date ?? undefined)} />
            <Detail label="Total TTC" value={order.dolibarrInvoice.totalTtc == null ? "—" : `${formatMoney(order.dolibarrInvoice.totalTtc)}${order.dolibarrInvoice.currency && order.dolibarrInvoice.currency !== "EUR" ? ` (${order.dolibarrInvoice.currency})` : ""}`} />
          </div>
        ) : (
          <p className="text-sm text-[var(--pm-muted)]">Aucune facture Dolibarr n’est encore liée à cette commande.</p>
        )}
        {order.dolibarrInvoice && !/^\(?PROV/i.test(order.dolibarrInvoice.reference) ? (
          <a href={getInvoicePdfUrl(order.id)} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center rounded-md border border-[var(--pm-line-strong)] bg-white px-3 text-sm font-medium text-[var(--pm-ink)] hover:bg-[var(--pm-wash)]">
            Ouvrir le PDF
          </a>
        ) : null}
      </div>
    </Card>
  );

  return (
    <div className={`pm od-page ${pmFonts}`}>
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--pm-line)] pb-3">
        <div>
          <button type="button" onClick={() => router.push("/admin_ben/orders")} className="mb-1 text-sm text-[var(--pm-muted)] hover:text-[var(--pm-blue)]">Commandes</button>
          <h1 className="text-xl font-semibold text-[var(--pm-ink)]">#{order.id.slice(-8)} <span className="text-[var(--pm-ink)]">{order.reference ?? order.id.slice(0, 10).toUpperCase()}</span> <span className="font-normal text-[var(--pm-muted)]">de {customerName}</span> <span className="mx-1 rounded-full bg-[var(--pm-mat)] px-3 py-1 text-sm font-semibold text-white">{formatMoney(order.total)}</span> <span className="text-base font-normal text-[var(--pm-muted)]">{formatDate(order.createdAt)}</span></h1>
        </div>
        <Button onClick={() => router.push("/admin_ben/orders")}>Retour</Button>
      </div>

      <div className="min-w-0 overflow-x-auto rounded-2xl border border-dashed border-[var(--pm-line-strong)] bg-[var(--pm-wash)] print:hidden">
        <div role="group" aria-label="Actions de la commande" className="flex w-max min-w-full items-center gap-2 p-2">
          <div className="relative w-[280px]">
            <select
              aria-label="Statut de la commande"
              title={nextStatus}
              value={nextStatus}
              onChange={(event) => setNextStatus(event.target.value)}
              disabled={!canEditOrder || saving}
              style={{ backgroundColor: statusColors[nextStatus]?.backgroundColor, color: statusColors[nextStatus]?.textColor }}
              className="h-9 w-full appearance-none rounded-full border border-black/10 bg-white py-0 pr-9 pl-3 text-sm text-[var(--pm-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pm-mat)] [&>option]:bg-white [&>option]:text-[var(--pm-ink)]"
            >
              {[...statusOptions].sort((a, b) => statusOrder.compare(a.label, b.label)).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              {!statusOptions.some((option) => option.value === nextStatus) ? <option value={nextStatus} hidden>{nextStatus}</option> : null}
            </select>
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" style={{ color: statusColors[nextStatus]?.textColor }} />
          </div>
          <button
            type="button"
            disabled={!canEditOrder || saving || nextStatus === order.etat}
            onClick={() => void saveStatus()}
            className={`${orderActionBase} bg-[var(--pm-mat)] font-semibold text-white hover:bg-[var(--pm-mat)] disabled:border-transparent disabled:bg-[var(--pm-line)] disabled:text-[var(--pm-muted)] disabled:opacity-100`}
          >
            Mettre à jour l’état
          </button>
          <a href={invoiceUrl || getProFormaUrl(order.id)} target="_blank" rel="noopener noreferrer" title={invoiceUrl ? undefined : "Ouvrir la facture pro-forma"} className={orderActionClass}>
            <ReceiptText aria-hidden="true" className="size-4" />
            Voir la facture
          </a>
          <button
            type="button"
            disabled={!canEditOrder || syncing || updating || synced}
            aria-busy={syncing}
            onClick={() => void syncToDolibarr()}
            className={orderActionClass}
          >
            <RefreshCw aria-hidden="true" className={`size-4 ${syncing ? "animate-spin motion-reduce:animate-none" : ""}`} />
            {syncing ? "Synchronisation…" : synced ? "Synchronisée avec Dolibarr" : "Synchroniser avec Dolibarr"}
          </button>
          <button
            type="button"
            disabled={!canEditOrder || syncing || updating || !order.dolibarrId}
            aria-busy={updating}
            title={order.dolibarrId ? undefined : "Synchronisez d’abord la commande avec Dolibarr"}
            onClick={() => void updateInDolibarr()}
            className={orderActionClass}
          >
            <UploadCloud aria-hidden="true" className="size-4" />
            {updating ? "Mise à jour…" : "Mettre à jour dans Dolibarr"}
          </button>
          <button type="button" onClick={() => window.print()} className={orderActionClass}>
            <Printer aria-hidden="true" className="size-4" /> Imprimer la commande
          </button>
          <a href={getDeliverySlipUrl(order.id)} target="_blank" rel="noopener noreferrer" className={orderActionClass}>
            <Truck aria-hidden="true" className="size-4" /> Voir le bon de livraison
          </a>
          <button
            type="button"
            disabled={!order.Client || !canOpenClientAccount || openingClientAccount}
            aria-busy={openingClientAccount}
            className={`${orderActionBase} border-[var(--pm-mat)] bg-[var(--pm-mat)] font-semibold text-white hover:bg-[var(--pm-mat)]`}
            onClick={() => void loginAsClient()}
          >
            {openingClientAccount ? "Connecting…" : "Connect to customer account"}
          </button>
          <button
            type="button"
            id="order-partial-refund-action"
            aria-controls="order-products"
            aria-expanded={refunding}
            disabled={refunding || !can("orders.edit")}
            className={orderActionClass}
            onClick={() => {
              setRefundOrderId(orderId);
              void getOrderRefunds(orderId).then((context) => setRefunds({ orderId, context })).catch((error: unknown) => {
                setRefunds({ orderId, context: null, error: error instanceof Error ? error.message : "Impossible de charger les remboursements." });
              });
            }}
          >
            <ArrowLeftRight aria-hidden="true" className="size-4" /> Remboursement partiel
          </button>
          <div className="ml-auto flex gap-1.5 pl-1">
            {([
              [order.adjacentOrders?.previous, "Commande précédente", ArrowLeft],
              [order.adjacentOrders?.next, "Commande suivante", ArrowRight],
            ] as const).map(([id, label, Icon]) => id ? (
              <Link key={label} href={`/admin_ben/orders/${encodeURIComponent(id)}`} className={orderActionClass} aria-label={label} title={label}>
                <Icon aria-hidden="true" className="size-4" />
              </Link>
            ) : (
              <button key={label} type="button" disabled className={orderActionClass} aria-label={label}>
                <Icon aria-hidden="true" className="size-4" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {refunding ? (
        <div className="mb-8">
          <OrderProductsCard key={order.id} order={order} preview={currentPreview} onCancelRefund={cancelRefund}
            onRefundSaved={onRefundSaved} refundContext={refundContext} refundLoadError={refunds?.orderId === orderId ? refunds.error : undefined} />
        </div>
      ) : null}

      {/* While a product line is being edited, the products take the full width and the customer card goes below. */}
      <div className={editingProducts ? "grid items-start gap-3" : "grid items-start gap-3 xl:grid-cols-[minmax(350px,0.82fr)_minmax(0,1.65fr)]"}>
        <div className={editingProducts ? "order-2 min-w-0" : "min-w-0"}>
          <CustomerCard key={order.id} order={order} onUpdated={(updated) => setOrder((current) =>
            current?.id === updated.id ? { ...updated, adjacentOrders: current.adjacentOrders } : current
          )} onNoteSaved={onNoteSaved} />
        </div>

        <BlockStack gap="300">
          {!refunding ? (
            <OrderProductsCard key={`products-${order.id}`} order={order} preview={currentPreview}
              canEdit={canEditOrder && !order.paid}
              editBlockedReason={
                !canEditOrder
                  ? "Vous n’avez pas la permission de modifier les commandes."
                  : order.paid
                    ? "Cette commande est déjà payée : ses produits ne peuvent plus être modifiés. Si le paiement est une erreur, changez le statut de la commande."
                    : undefined
              }
              onEditingChange={setEditingProducts}
              onProductsSaved={(updated) => {
                setOrder((current) => (current?.id === updated.id ? { ...updated, adjacentOrders: current.adjacentOrders } : current));
                void refreshPreview();
              }} />
          ) : null}

          <Card padding="0">
            <div role="tablist" aria-label="Détails de la commande" className="flex flex-wrap items-end gap-1 border-b border-[var(--pm-line)] bg-[var(--pm-wash)] px-3 pt-2 text-sm">
              {([
                ["status", "État", History, currentPreview ? currentPreview.history.length : 1],
                ["documents", "Documents", File, 1 + Number(Boolean(order.dolibarrInvoice)) + Number(Boolean(currentPreview?.shipping || currentPreview?.deliverySlip)) + orderRefunds.filter((refund) => refund.status === "succeeded").length],
                ["carriers", "Transporteurs", Truck, currentPreview ? (currentPreview.shipping ? 1 : 0) : null],
                ["returns", "Retours produit", RotateCcw, 0],
              ] as const).map(([id, label, Icon, count]) => (
                <button key={id} id={`order-tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls={`order-panel-${id}`} onClick={() => setTab(id)} className={`-mb-px inline-flex items-center gap-1.5 rounded-t-sm border-t-2 px-3 py-3 ${tab === id ? "border-[var(--pm-thread)] bg-white font-medium text-[var(--pm-ink)]" : "border-transparent text-[var(--pm-muted)] hover:text-[var(--pm-ink)]"}`}>
                  <Icon size={17} aria-hidden="true" />
                  {label} ({count ?? "…"})
                </button>
              ))}
            </div>

            {tab === "status" ? (
              <div role="tabpanel" id="order-panel-status" aria-labelledby="order-tab-status" className="p-3">
                <ul aria-label="Historique des statuts" className="border-y border-[var(--pm-line)]">
                  {(currentPreview?.history ?? [{ etat: order.etat, by: null, at: order.updatedAt }]).map((entry, index) => (
                    <li key={`${entry.at}-${index}`} className="grid grid-cols-1 items-center gap-1 border-b border-[var(--pm-line)] px-2 py-2 text-sm last:border-b-0 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
                      <span><span className="inline-block rounded px-2 py-0.5 text-xs font-semibold" style={{ backgroundColor: statusColors[entry.etat]?.backgroundColor ?? "#e5e7eb", color: statusColors[entry.etat]?.textColor ?? "#1f2937" }}>{entry.etat}</span></span>
                      <span className="text-[var(--pm-ink)] sm:text-center">{entry.by ?? ""}</span>
                      <span className="tabular-nums text-[var(--pm-ink)] sm:text-right">{historyDate(entry.at)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
                  <select aria-label="Nouveau statut de la commande" value={nextStatus} onChange={(event) => setNextStatus(event.target.value)} className="h-9 min-w-64 rounded border border-[var(--pm-line-strong)] bg-white px-2 text-sm">
                    {statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    {!statusOptions.some((option) => option.value === nextStatus) ? <option value={nextStatus} hidden>{nextStatus}</option> : null}
                  </select>
                  <Button variant="primary" disabled={!canEditOrder || saving || nextStatus === order.etat} onClick={() => void saveStatus()}>Mettre à jour le statut</Button>
                </div>
              </div>
            ) : null}

            {tab === "documents" ? (
              <OrderDocuments
                key={order.id}
                order={order}
                preview={currentPreview}
                refunds={orderRefunds}
                retryRefund={can("orders.edit") ? async (id) => updateRefund(await retryOrderRefund(orderId, id)) : undefined}
                canRegenerate={can("orders.edit")}
                onCommentSaved={can("orders.edit") ? (proForma) => {
                  setPreview((current) => current?.id === orderId && current.data
                    ? { id: orderId, data: { ...current.data, proForma } }
                    : current);
                } : undefined}
              />
            ) : null}

            {tab === "carriers" ? (
              <div role="tabpanel" id="order-panel-carriers" aria-labelledby="order-tab-carriers" className="p-4 text-sm text-[var(--pm-ink)]">
                {!currentPreview ? <p className="text-[var(--pm-muted)]">Chargement…</p> : !currentPreview.shipping ? (
                  <div className="space-y-3">
                    <p className="text-[var(--pm-muted)]">Le client n’a pas choisi de transporteur pour cette commande.</p>
                    {canEditOrder ? <CarrierEdit orderId={order.id} onChanged={carrierChanged} /> : null}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {canEditOrder ? <div className="flex justify-end print:hidden"><CarrierEdit orderId={order.id} onChanged={carrierChanged} /></div> : null}
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
                        <thead>
                          <tr className="border-b-2 border-[var(--pm-blue)] font-semibold">
                            <th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Transporteur choisi</th><th className="py-2 pr-3">Zone</th><th className="py-2 pr-3 text-right">Poids</th><th className="py-2 pr-3 text-right">Frais de port <span className="text-[10px] font-normal">HT</span></th><th className="py-2">Numéro de suivi</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-[var(--pm-line)]">
                            <td className="whitespace-nowrap py-2 pr-3">{formatDate(currentPreview.shipping.createdAt)}</td>
                            <td className="py-2 pr-3 font-semibold">{currentPreview.shipping.carrierName}</td>
                            <td className="py-2 pr-3">{currentPreview.shipping.zoneName ?? "—"} ({currentPreview.shipping.countryCode})</td>
                            <td className="whitespace-nowrap py-2 pr-3 text-right">{currentPreview.shipping.weightKg} kg</td>
                            <td className="whitespace-nowrap py-2 pr-3 text-right">{formatMoney(currentPreview.shipping.fee + currentPreview.shipping.handlingFee)}</td>
                            <td className="py-2">
                              {currentPreview.trackingNumbers.length ? (
                                currentPreview.trackingLink ? <a href={currentPreview.trackingLink} target="_blank" rel="noopener noreferrer" className="text-[var(--pm-blue)] underline hover:text-[var(--pm-mat)]">{currentPreview.trackingNumbers.join(",")}</a> : currentPreview.trackingNumbers.join(", ")
                              ) : "—"}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <p className="text-xs text-[var(--pm-muted)]">Payé par le client pour la livraison : <strong className="text-[var(--pm-ink)]">{formatMoney(order.deliveryFee ?? 0)}</strong> TTC{currentPreview.shipping.handlingFee ? ` (dont ${formatMoney(currentPreview.shipping.handlingFee)} HT de frais de manutention)` : ""}.</p>
                    {currentPreview.delivery ? (
                      <div className="rounded border border-[var(--pm-line)] bg-[var(--pm-wash)] p-3 text-[13px]">
                        <div><strong>Livraison GLS :</strong> {GLS_LABELS[currentPreview.delivery.glsType] ?? currentPreview.delivery.glsType}</div>
                        {currentPreview.delivery.relay?.name ? <div><strong>Point relais choisi :</strong> {currentPreview.delivery.relay.name}, {currentPreview.delivery.relay.street}, {currentPreview.delivery.relay.zip} {currentPreview.delivery.relay.city}{currentPreview.delivery.parcelShopId ? ` (${currentPreview.delivery.parcelShopId})` : ""}</div> : null}
                        {currentPreview.delivery.customerMobile ? <div><strong>Mobile du client :</strong> {currentPreview.delivery.customerMobile}</div> : null}
                      </div>
                    ) : null}
                    {currentPreview.colissimoDelivery ? (
                      <div className="rounded border border-[var(--pm-line)] bg-[var(--pm-wash)] p-3 text-[13px]">
                        <div><strong>Livraison Colissimo :</strong> {({ HOME: "Domicile sans signature", HOME_SIGN: "Domicile avec signature", RELAY: "Point de retrait" } as Record<string, string>)[currentPreview.colissimoDelivery.colissimoType] ?? currentPreview.colissimoDelivery.colissimoType}</div>
                        {currentPreview.colissimoDelivery.relay?.name ? <div><strong>Point de retrait choisi :</strong> {currentPreview.colissimoDelivery.relay.name}, {currentPreview.colissimoDelivery.relay.street}, {currentPreview.colissimoDelivery.relay.zip} {currentPreview.colissimoDelivery.relay.city}{currentPreview.colissimoDelivery.pickupPointId ? ` (${currentPreview.colissimoDelivery.pickupPointId})` : ""}</div> : null}
                        {currentPreview.colissimoDelivery.customerMobile ? <div><strong>Mobile du client :</strong> {currentPreview.colissimoDelivery.customerMobile}</div> : null}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}

            {tab === "returns" ? <div role="tabpanel" id="order-panel-returns" aria-labelledby="order-tab-returns" className="p-4 text-sm text-[var(--pm-muted)]">Aucun retour pour cette commande.</div> : null}
          </Card>

          <OrderPaymentsCard key={order.id} order={order} canEdit={canEditOrder} />
          {invoiceCard}

          <InlineGrid columns={{ xs: 1, lg: 2 }} gap="400" alignItems="start">
            <GlsShippingCard key={`gls-${carrierVersion}`} order={order} disabledReason={currentPreview?.carrierKind === "COLISSIMO" ? "Cette commande a été passée avec un transporteur Colissimo : l’expédition GLS est désactivée." : undefined} />
            <ColissimoShippingCard key={`colissimo-${carrierVersion}`} order={order} disabledReason={currentPreview?.carrierKind === "GLS" ? "Cette commande a été passée avec un transporteur GLS : l’expédition Colissimo est désactivée." : undefined} />
          </InlineGrid>
        </BlockStack>
      </div>
    </div>
  );
}
