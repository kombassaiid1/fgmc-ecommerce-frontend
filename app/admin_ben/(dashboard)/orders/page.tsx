"use client";

import { DateInput } from "@/components/admin/date-input";
import { Fragment, Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown, Download, Loader2, RefreshCw, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import { DropdownMenu } from "radix-ui";

import { getAdminOrders, updateOrderPaymentStatus, updateOrderStatus, type OrderListItem } from "@/lib/api/orders";
import { paymentLabel } from "@/lib/payment-label";
import { useOrderStates } from "@/lib/use-order-states";
import { AbandonedCarts } from "./abandoned-carts";
import { OrderPreviewPanel } from "./order-preview";
import { StatusPicker } from "./status-picker";
import { Pager } from "./pager";
import { toast } from "sonner";
import { pmFonts } from "../products/fonts";
import { Modal } from "../products/modal";
import "../products/products-table.css";
import "../products/marques/brands.css";
import "../products/categories/categories.css";
import "./orders.css";

const DEFAULT_PAGE_SIZE = 20;
const PAYMENT_STATUS_LABELS: Record<string, string> = { En_attente: "En attente", "Payé": "Payée", "échoué": "Échec" };
type RowFilters = {
  search: string;
  newClient: string;
  delivery: string;
  company: string;
  payment: string;
  total: string;
  dateFrom: string;
  dateTo: string;
};

const EMPTY_FILTERS: RowFilters = { search: "", newClient: "", delivery: "", company: "", payment: "", total: "", dateFrom: "", dateTo: "" };

function formatEuro(value: number | null | undefined) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number.isFinite(value ?? NaN) ? Number(value) : 0);
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("fr-FR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(date);
}

function readableStatus(value: string) {
  return value.replace(/_/g, " ").trim();
}

function getCustomerName(order: OrderListItem) {
  if (order.Client) return `${order.Client.firstName ?? ""} ${order.Client.lastName ?? ""}`.trim() || order.Client.email;
  return order.guestName?.trim() || "Invite";
}

function getCustomerDetail(order: OrderListItem) {
  return order.Client?.email || order.guestEmail || "-";
}

function getCustomerPhone(order: OrderListItem) {
  return order.Client?.phoneNumber?.trim() || order.guestPhone?.trim() || "";
}

function getDeliveryAddress(order: OrderListItem) {
  const address = order.Address as (NonNullable<OrderListItem["Address"]> & { country?: string }) | null | undefined;
  if (address) return [address.City, address.state, address.country].filter(Boolean).join(", ") || "-";
  return order.guestAddress || "-";
}

function getCompany(order: OrderListItem) {
  return (order.Client as (NonNullable<OrderListItem["Client"]> & { company?: string }) | null | undefined)?.company || "-";
}

function paymentTone(status: string): "success" | "attention" | "critical" | "info" {
  if (status.includes("Pay")) return "success";
  if (status.includes("Erreur") || status.includes("Refus")) return "critical";
  if (status.includes("attente")) return "attention";
  return "info";
}

const TABS = [
  { key: "commandes", label: "Commandes", url: "/admin_ben/orders" },
  { key: "paniers", label: "Paniers abandonnés", url: "/admin_ben/orders?tab=paniers" },
];

export default function AdminOrdersPage() {
  return (
    // useSearchParams needs a Suspense boundary.
    <Suspense>
      <OrdersTabs />
    </Suspense>
  );
}

function OrdersTabs() {
  const router = useRouter();
  const current = useSearchParams().get("tab") === "paniers" ? "paniers" : "commandes";

  return (
    <div className={`pm br or ${pmFonts}`}>
      <nav aria-label="Vues des commandes" className="or-tabs">
        {TABS.map((tab) => (
          <button key={tab.key} type="button" aria-current={current === tab.key ? "page" : undefined} onClick={() => router.replace(tab.url, { scroll: false })}>
            {tab.label}
          </button>
        ))}
      </nav>
      {current === "paniers" ? <AbandonedCarts /> : <OrdersList />}
    </div>
  );
}

function OrdersList() {
  const router = useRouter();
  const [items, setItems] = useState<OrderListItem[]>([]);
  const { options: stateOptions } = useOrderStates();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [etat, setEtat] = useState("");
  const [filters, setFilters] = useState<RowFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [savingFields, setSavingFields] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpanded = (id: string) => setExpanded((current) => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [skipped, setSkipped] = useState<Array<{ id: string; reason: string }>>([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: DEFAULT_PAGE_SIZE, totalPages: 1, hasNextPage: false, hasPreviousPage: false });

  const loadOrders = () => {
    setLoading(true);
    setError(null);
    void getAdminOrders({ page, limit: pageSize, etat: etat || undefined })
      .then((response) => { setItems(response.data); setMeta(response.meta); })
      .catch((loadError) => setError(loadError instanceof Error ? loadError.message : "Impossible de charger les commandes."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const timeout = window.setTimeout(loadOrders, 0);
    return () => window.clearTimeout(timeout);
    // loadOrders uses the filter and paging state as request inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etat, page, pageSize]);

  const filteredItems = useMemo(() => items.filter((order) => {
    const company = getCompany(order).toLowerCase();
    const delivery = getDeliveryAddress(order).toLowerCase();
    const created = new Date(order.createdAt);
    const query = (value: string) => value.trim().toLowerCase();
    const phone = getCustomerPhone(order).replace(/[\s.()-]/g, "");
    const searchMatch = !filters.search || `${order.id} ${order.reference ?? ""} ${getCustomerName(order)} ${getCustomerDetail(order)} ${phone}`.toLowerCase().includes(query(filters.search));
    const companyMatch = !filters.company || company.includes(query(filters.company));
    const deliveryMatch = !filters.delivery || delivery.includes(query(filters.delivery));
    const paymentMatch = !filters.payment || paymentLabel(order).toLowerCase().includes(query(filters.payment));
    const totalMatch = !filters.total || String(order.total ?? "").includes(filters.total.replace(",", "."));
    const newClientMatch = !filters.newClient || (filters.newClient === "yes" ? !order.Client : Boolean(order.Client));
    const fromMatch = !filters.dateFrom || (!Number.isNaN(created.getTime()) && created >= new Date(`${filters.dateFrom}T00:00:00`));
    const toMatch = !filters.dateTo || (!Number.isNaN(created.getTime()) && created <= new Date(`${filters.dateTo}T23:59:59`));
    return searchMatch && companyMatch && deliveryMatch && paymentMatch && totalMatch && newClientMatch && fromMatch && toMatch;
  }), [items, filters]);

  const setFilter = (key: keyof RowFilters, value: string) => setFilters((current) => ({ ...current, [key]: value }));
  const allPageSelected = filteredItems.length > 0 && filteredItems.every((item) => selectedIds.includes(item.id));
  const toggleAll = () => setSelectedIds((current) => allPageSelected ? current.filter((id) => !filteredItems.some((item) => item.id === id)) : Array.from(new Set([...current, ...filteredItems.map((item) => item.id)])));
  const toggleOne = (id: string) => setSelectedIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);

  const updateRowField = async (orderId: string, field: "etat" | "paymentStatus", value: string) => {
    const fieldKey = `${orderId}:${field}`;
    setSavingFields((current) => [...current, fieldKey]);
    try {
      const updated = field === "etat"
        ? await updateOrderStatus(orderId, value)
        : await updateOrderPaymentStatus(orderId, value);
      setItems((current) => current.map((order) => order.id === orderId ? { ...order, ...updated } : order));
      toast.success(field === "etat" ? "Statut de commande mis a jour." : "Statut de paiement mis a jour.");
      loadOrders();
    } catch (updateError) {
      toast.error(updateError instanceof Error ? updateError.message : "Impossible de mettre a jour cette commande.");
    } finally {
      setSavingFields((current) => current.filter((key) => key !== fieldKey));
    }
  };

  // Only the orders that are on screen are deleted: a selection hidden by a filter is never removed by surprise.
  const selectedVisible = useMemo(() => filteredItems.filter((item) => selectedIds.includes(item.id)), [filteredItems, selectedIds]);

  const deleteSelected = async () => {
    setDeleting(true);
    try {
      const response = await fetch("/frontend-api/admin/orders/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedVisible.map((item) => item.id) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(Array.isArray(data.message) ? data.message.join(" ") : data.message || "Suppression impossible.");
      const result = data as { deleted: number; skipped: Array<{ id: string; reason: string }> };
      if (result.deleted > 0) toast.success(`${result.deleted} commande(s) supprimée(s).`);
      setSkipped(result.skipped);
      setConfirmDelete(false);
      setSelectedIds([]);
      if (page > 1 && result.deleted >= items.length) setPage((current) => Math.max(1, current - 1));
      else loadOrders();
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : "Suppression impossible.");
    } finally {
      setDeleting(false);
    }
  };

  const exportSelected = () => {
    const rows = items.filter((item) => selectedIds.includes(item.id));
    const csv = [
      ["ID", "Reference", "Client", "Telephone", "Adresse", "Total EUR", "Paiement", "Statut", "Date"],
      ...rows.map((item) => [item.id, item.id, getCustomerName(item), getCustomerPhone(item), getDeliveryAddress(item), String(item.total), item.paymentStatus, item.etat, item.createdAt]),
    ].map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "commandes.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const extraFilters = (Object.keys(filters) as Array<keyof RowFilters>).filter((key) => key !== "search" && filters[key]).length;
  const filtering = Boolean(etat || filters.search || extraFilters);
  const clearFilters = () => {
    setFilters(EMPTY_FILTERS);
    setEtat("");
    setPage(1);
  };
  const open = (id: string) => router.push(`/admin_ben/orders/${encodeURIComponent(id)}`);
  const goToPage = (next: number) => {
    setSelectedIds([]);
    setPage(next);
  };
  const field = (key: keyof RowFilters, label: string) => (
    <label className="br-field">
      <span className="br-field-title">{label}</span>
      <input type="text" className="pm-input" value={filters[key]} onChange={(event) => setFilter(key, event.target.value)} />
    </label>
  );

  return (
    <>
      <header className="br-head">
        <div>
          <h1>Commandes</h1>
          <p>
            {meta.total.toLocaleString("fr-FR")} commande{meta.total > 1 ? "s" : ""}
            {filtering ? ` · ${filteredItems.length} affichée${filteredItems.length > 1 ? "s" : ""}` : ""}
          </p>
        </div>
        <button type="button" className="ct-quiet" onClick={loadOrders} disabled={loading}>
          <RefreshCw className={loading ? "pm-spin" : undefined} aria-hidden="true" /> Actualiser
        </button>
      </header>

      {error ? <p className="pm-alert" role="alert">{error}</p> : null}
      {skipped.length ? (
        <div className="pm-alert or-skipped" role="alert">
          <div>
            <strong>{skipped.length} commande(s) n’ont pas été supprimées</strong>
            <ul>
              {skipped.map((item) => (
                <li key={item.id}>…{item.id.slice(-8)} : {item.reason}</li>
              ))}
            </ul>
          </div>
          <button type="button" className="pm-icon-btn" aria-label="Fermer" onClick={() => setSkipped([])}>
            <X aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className="br-bar">
        <label className="br-search">
          <span className="visually-hidden">Rechercher une commande</span>
          <Search aria-hidden="true" />
          <input type="search" className="pm-input" placeholder="Référence, client, e-mail, téléphone" value={filters.search} onChange={(event) => setFilter("search", event.target.value)} />
        </label>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button type="button" className="br-sort">
              {etat ? <i className="or-dot" aria-hidden="true" style={{ backgroundColor: stateOptions.find((option) => option.value === etat)?.backgroundColor }} /> : null}
              {etat ? stateOptions.find((option) => option.value === etat)?.label ?? etat : "Tous les statuts"}
              <ChevronDown className="br-sort-chevron" aria-hidden="true" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className={`pm pm-menu br-sort-menu or-menu ${pmFonts}`} align="end" sideOffset={6}>
              <DropdownMenu.RadioGroup value={etat} onValueChange={(value) => { setPage(1); setSelectedIds([]); setEtat(value); }}>
                {[{ label: "Tous les statuts", value: "", backgroundColor: "transparent" }, ...stateOptions].map((option) => (
                  <DropdownMenu.RadioItem key={option.value} value={option.value}>
                    <i aria-hidden="true" style={{ backgroundColor: option.backgroundColor }} />
                    {option.label}
                    <DropdownMenu.ItemIndicator className="br-sort-check">
                      <Check aria-hidden="true" />
                    </DropdownMenu.ItemIndicator>
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        <button type="button" className="br-sort" aria-expanded={showFilters} onClick={() => setShowFilters((value) => !value)}>
          <SlidersHorizontal aria-hidden="true" />
          Filtres{extraFilters ? ` (${extraFilters})` : ""}
        </button>
        {filtering ? (
          <button type="button" className="ct-quiet" onClick={clearFilters}>
            <X aria-hidden="true" /> Effacer
          </button>
        ) : null}
      </div>

      {showFilters ? (
        <div className="or-filters">
          <div className="br-field"><DateInput label="Du" value={filters.dateFrom} onChange={(value) => setFilter("dateFrom", value)} /></div>
          <div className="br-field"><DateInput label="Au" value={filters.dateTo} onChange={(value) => setFilter("dateTo", value)} /></div>
          {field("total", "Total")}
          {field("payment", "Paiement")}
          {field("delivery", "Livraison")}
          {field("company", "Société")}
          <label className="br-field">
            <span className="br-field-title">Nouveau client</span>
            <select className="pm-input" value={filters.newClient} onChange={(event) => setFilter("newClient", event.target.value)}>
              <option value="">Tous</option>
              <option value="yes">Oui</option>
              <option value="no">Non</option>
            </select>
          </label>
          <p>La recherche et ces filtres portent sur les commandes de la page affichée.</p>
        </div>
      ) : null}

      <section className="ct-sheet or-sheet" aria-label="Liste des commandes" aria-busy={loading}>
        <div className="ct-top or-row">
          <input type="checkbox" aria-label="Sélectionner toutes les commandes de cette page" checked={allPageSelected} onChange={toggleAll} />
          <span>Commande</span>
          <span>Client</span>
          <span>Livraison</span>
          <span>Paiement</span>
          <span className="or-right">Total</span>
          <span>Statut</span>
          <span />
        </div>
        <ul>
          {loading && items.length === 0
            ? Array.from({ length: 6 }, (_, index) => <li key={index} className="ct-row is-skeleton" />)
            : filteredItems.map((item) => (
                <Fragment key={item.id}>
                  <li
                    className={["ct-row or-row is-link", selectedIds.includes(item.id) && "is-picked"].filter(Boolean).join(" ")}
                    onClick={(event) => {
                      // A click on the row opens the order; buttons, fields and the status menu keep their own action.
                      if ((event.target as HTMLElement).closest("button, a, input, [role^=menu]")) return;
                      open(item.id);
                    }}
                  >
                    <input type="checkbox" aria-label={`Sélectionner la commande ${item.id.slice(-8)}`} checked={selectedIds.includes(item.id)} onChange={() => toggleOne(item.id)} />
                    <span title={item.id}>
                      <button type="button" className="or-ref" onClick={() => open(item.id)}>
                        {item.reference ?? item.id.slice(0, 10).toUpperCase()}
                      </button>
                      <small>{formatDate(item.createdAt)}</small>
                      <small>…{item.id.slice(-8)}</small>
                    </span>
                    <span>
                      <strong>
                        {getCustomerName(item)}
                        {item.Client ? null : <em>Nouveau</em>}
                      </strong>
                      <small>{getCustomerDetail(item)}</small>
                      {getCustomerPhone(item) ? <a href={`tel:${getCustomerPhone(item).replace(/\s/g, "")}`}>{getCustomerPhone(item)}</a> : null}
                    </span>
                    <span title={getDeliveryAddress(item)}>
                      <span className="or-clip">{getDeliveryAddress(item)}</span>
                      {getCompany(item) !== "-" ? <small>{getCompany(item)}</small> : null}
                    </span>
                    <span>
                      {paymentLabel(item)}
                      <small data-tone={paymentTone(item.paymentStatus)}>{PAYMENT_STATUS_LABELS[item.paymentStatus] ?? readableStatus(item.paymentStatus)}</small>
                    </span>
                    <span className="or-right or-total">{formatEuro(item.total)}</span>
                    <span>
                      <StatusPicker label={`Statut de la commande ${item.id.slice(-8)}`} value={item.etat} options={stateOptions} disabled={savingFields.includes(`${item.id}:etat`)} onChange={(value) => void updateRowField(item.id, "etat", value)} />
                    </span>
                    <button type="button" className="pm-icon-btn or-more" aria-expanded={expanded.has(item.id)} aria-label={`${expanded.has(item.id) ? "Masquer" : "Afficher"} les détails de la commande ${item.id.slice(-8)}`} title="Aperçu" onClick={() => toggleExpanded(item.id)}>
                      <ChevronDown aria-hidden="true" />
                    </button>
                  </li>
                  {expanded.has(item.id) ? (
                    <li className="or-preview">
                      <OrderPreviewPanel order={item} onOpen={() => open(item.id)} />
                    </li>
                  ) : null}
                </Fragment>
              ))}
        </ul>
        {!loading && filteredItems.length === 0 ? (
          <p className="ct-none" role="status">{filtering ? "Aucune commande ne correspond aux filtres." : "Aucune commande pour l’instant."}</p>
        ) : null}
      </section>

      <Pager
        page={meta.page}
        totalPages={Math.max(1, meta.totalPages)}
        total={meta.total}
        pageSize={pageSize}
        onChange={goToPage}
        onPageSize={(size) => {
          setPageSize(size);
          goToPage(1);
        }}
      />

      {selectedIds.length > 0 ? (
        <div className="or-bulk" role="region" aria-label="Actions sur la sélection">
          <span aria-live="polite">{selectedIds.length} sélectionnée{selectedIds.length > 1 ? "s" : ""}</span>
          <button type="button" onClick={exportSelected}>
            <Download aria-hidden="true" /> Exporter en CSV
          </button>
          <button type="button" className="is-danger" disabled={selectedVisible.length === 0} onClick={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden="true" /> Supprimer ({selectedVisible.length})
          </button>
          <button type="button" aria-label="Désélectionner" onClick={() => setSelectedIds([])}>
            <X aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {confirmDelete ? (
        <Modal
          title={`Supprimer ${selectedVisible.length} commande(s) ?`}
          className="br-xfer"
          busy={deleting}
          onClose={() => setConfirmDelete(false)}
          footer={
            <>
              <button type="button" className="pm-btn br-cancel" disabled={deleting} onClick={() => setConfirmDelete(false)}>Annuler</button>
              <button type="button" className="pm-btn is-destroy" disabled={deleting} onClick={() => void deleteSelected()}>
                {deleting ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                Supprimer définitivement
              </button>
            </>
          }
        >
          <p>Les commandes sélectionnées seront supprimées avec leurs données de livraison et de suivi GLS. <strong>Cette action est irréversible.</strong></p>
          <p>Sont gardées et signalées : les commandes avec une étiquette GLS active (annulez-la d’abord) et celles payées en ligne. Les factures Dolibarr ne sont pas supprimées.</p>
          <ul className="or-doomed">
            {selectedVisible.slice(0, 50).map((item) => (
              <li key={item.id}>…{item.id.slice(-8)} · {getCustomerName(item)} · {formatEuro(item.total)}</li>
            ))}
            {selectedVisible.length > 50 ? <li>… et {selectedVisible.length - 50} autre(s)</li> : null}
          </ul>
        </Modal>
      ) : null}
    </>
  );
}
