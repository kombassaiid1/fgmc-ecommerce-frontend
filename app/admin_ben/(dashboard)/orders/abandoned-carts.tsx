"use client";

import { DateInput } from "@/components/admin/date-input";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Download, Eye, Loader2, RefreshCw, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { deleteShopCarts, getShopCarts, type CartFilters, type CartSort, type ShopCart, type ShopCartsPage } from "@/lib/api/abandoned-carts";
import { Modal } from "../products/modal";
import { Pager } from "./pager";

const NO_FILTERS: CartFilters = { id: "", order: "", client: "", carrier: "", from: "", to: "", online: "" };
const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const dateTime = new Intl.DateTimeFormat("fr-FR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const formatDate = (value: string) => dateTime.format(new Date(value)).replace(",", "");

/** "Marie Durand" is shown "M. Durand". */
function shortName(name: string | null) {
  const [first, ...rest] = (name ?? "").trim().split(/\s+/);
  if (!first) return "";
  return rest.length ? `${first[0].toUpperCase()}. ${rest.join(" ")}` : first;
}

function exportCsv(carts: ShopCart[]) {
  const rows = [
    ["ID", "ID commande", "Client", "E-mail", "Téléphone", "Total EUR", "Transporteur", "Date", "En ligne"],
    ...carts.map((cart) => [cart.number, cart.orderReference ?? (cart.orderedAt ? "Commandé" : "Panier abandonné"), cart.name ?? "", cart.email ?? "", cart.phone ?? "", cart.total.toFixed(2), cart.carrier ?? "", formatDate(cart.createdAt), cart.online ? "Oui" : "Non"]),
  ];
  // A leading =, +, - or @ would be run as a formula by a spreadsheet.
  const cell = (value: unknown) => `"${String(value).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const url = URL.createObjectURL(new Blob(["\uFEFF", rows.map((row) => row.map(cell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "paniers.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export function AbandonedCarts() {
  const [draft, setDraft] = useState(NO_FILTERS);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [order, setOrder] = useState<{ sort: CartSort; dir: "asc" | "desc" }>({ sort: "id", dir: "desc" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [toDelete, setToDelete] = useState<ShopCart[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [result, setResult] = useState<{ response: ShopCartsPage | null; error: string | null; key: string }>({ response: null, error: null, key: "" });

  const requestKey = JSON.stringify([filters, order, page, pageSize, reload]);
  const loading = result.key !== requestKey;
  const { response, error } = result;
  const carts = response?.data ?? [];
  const totalPages = response?.meta.totalPages ?? 1;
  const picked = carts.filter((cart) => selected.includes(cart.id));
  const filtered = Object.values(filters).some(Boolean);

  useEffect(() => {
    const controller = new AbortController();
    getShopCarts({ ...filters, ...order, page, limit: pageSize }, controller.signal)
      .then((next) => setResult({ response: next, error: null, key: requestKey }))
      .catch((reason: Error) => {
        if (!controller.signal.aborted) setResult({ response: null, error: reason.message, key: requestKey });
      });
    return () => controller.abort();
  }, [filters, order, page, pageSize, requestKey]);

  const search = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setSelected([]);
    setFilters(draft);
  };
  const reset = () => {
    setDraft(NO_FILTERS);
    setFilters(NO_FILTERS);
    setPage(1);
    setSelected([]);
  };
  const goTo = (next: number) => {
    setSelected([]);
    setPage(next);
  };

  const remove = async () => {
    setDeleting(true);
    try {
      const { deleted } = await deleteShopCarts(toDelete.map((cart) => cart.id));
      toast.success(`${deleted} panier(s) supprimé(s).`);
      setToDelete([]);
      setSelected([]);
      if (page > 1 && deleted >= carts.length) setPage(page - 1);
      else setReload((value) => value + 1);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Suppression impossible.");
    } finally {
      setDeleting(false);
    }
  };

  const heading = (label: string, sort: CartSort) => (
    <button
      type="button"
      className="or-sort"
      aria-pressed={order.sort === sort}
      aria-label={order.sort === sort ? `${label}, tri ${order.dir === "asc" ? "croissant" : "décroissant"}` : `Trier par ${label}`}
      onClick={() => {
        setPage(1);
        setOrder({ sort, dir: order.sort === sort && order.dir === "desc" ? "asc" : "desc" });
      }}
    >
      {label}
      {order.sort === sort ? order.dir === "asc" ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" /> : null}
    </button>
  );
  const input = (key: keyof CartFilters, label: string) => (
    <label className="br-field">
      <span className="br-field-title">{label}</span>
      <input type="text" className="pm-input" value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
    </label>
  );
  const dateInput = (key: "from" | "to", label: string) => (
    <div className="br-field">
      <DateInput label={label} value={draft[key] ?? ""} onChange={(value) => setDraft((current) => ({ ...current, [key]: value }))} />
    </div>
  );

  return (
    <>
      <header className="br-head">
        <div>
          <h1>Paniers abandonnés</h1>
          <p>{(response?.meta.total ?? 0).toLocaleString("fr-FR")} panier{(response?.meta.total ?? 0) > 1 ? "s" : ""}</p>
        </div>
        <div className="ct-head-actions">
          <button type="button" className="ct-quiet" disabled={!carts.length} title="Exporter la sélection, ou la page" onClick={() => exportCsv(picked.length ? picked : carts)}>
            <Download aria-hidden="true" /> Exporter
          </button>
          <button type="button" className="ct-quiet" disabled={loading} onClick={() => setReload((value) => value + 1)}>
            <RefreshCw className={loading ? "pm-spin" : undefined} aria-hidden="true" /> Actualiser
          </button>
        </div>
      </header>
      {error ? <p className="pm-alert" role="alert">{error}</p> : null}

      {/* A form, so that Enter in any filter searches. */}
      <form className="or-filters" onSubmit={search}>
        {input("client", "Client, e-mail, téléphone")}
        {input("id", "ID")}
        {input("order", "Commande")}
        {input("carrier", "Transporteur")}
        {dateInput("from", "Du")}
        {dateInput("to", "Au")}
        <label className="br-field">
          <span className="br-field-title">En ligne</span>
          <select className="pm-input" value={draft.online} onChange={(event) => setDraft({ ...draft, online: event.target.value as CartFilters["online"] })}>
            <option value="">Tous</option>
            <option value="1">Oui</option>
            <option value="0">Non</option>
          </select>
        </label>
        <div className="or-filter-actions">
          <button type="submit" className="or-open">
            <Search aria-hidden="true" /> Rechercher
          </button>
          {filtered ? (
            <button type="button" className="ct-quiet" onClick={reset}>
              <X aria-hidden="true" /> Effacer
            </button>
          ) : null}
        </div>
      </form>

      <section className="ct-sheet or-sheet" aria-label="Paniers abandonnés" aria-busy={loading}>
        <div className="ct-top or-row is-carts">
          <input type="checkbox" aria-label="Sélectionner tous les paniers de la page" checked={carts.length > 0 && picked.length === carts.length} onChange={(event) => setSelected(event.target.checked ? carts.map((cart) => cart.id) : [])} />
          <span>{heading("ID", "id")}</span>
          <span>{heading("Commande", "order")}</span>
          <span>{heading("Client", "client")}</span>
          <span>{heading("Transporteur", "carrier")}</span>
          <span className="or-right">Total</span>
          <span>{heading("Date", "date")}</span>
          <span>{heading("En ligne", "online")}</span>
          <span />
        </div>
        <ul>
          {carts.map((cart) => {
            const href = `/admin_ben/orders/paniers/${encodeURIComponent(cart.id)}`;
            return (
              <li key={cart.id} className={selected.includes(cart.id) ? "ct-row or-row is-carts is-picked" : "ct-row or-row is-carts"}>
                <input type="checkbox" aria-label={`Sélectionner le panier ${cart.number}`} checked={selected.includes(cart.id)} onChange={(event) => setSelected(event.target.checked ? [...selected, cart.id] : selected.filter((id) => id !== cart.id))} />
                <span>{cart.number}</span>
                <span>
                  {cart.orderId ? (
                    <a className="or-ref" href={`/admin_ben/orders/${encodeURIComponent(cart.orderId)}`}>{cart.orderReference ?? cart.orderId.slice(-8)}</a>
                  ) : cart.orderedAt ? (
                    "Commandé"
                  ) : (
                    <Link className={cart.online ? "or-badge is-live" : "or-badge"} href={href}>{cart.online ? "En cours" : "Abandonné"}</Link>
                  )}
                </span>
                <span className="or-clip">{shortName(cart.name) || cart.email || cart.phone || "--"}</span>
                <span className="or-clip">{cart.carrier ?? "--"}</span>
                <span className="or-right or-total">{euro.format(cart.total)}</span>
                <span><small>{formatDate(cart.createdAt)}</small></span>
                <span>{cart.online ? "Oui" : "Non"}</span>
                <span className="or-actions">
                  <Link className="pm-icon-btn" aria-label={`Afficher le panier ${cart.number}`} title="Afficher" href={href}>
                    <Eye aria-hidden="true" />
                  </Link>
                  <button type="button" className="pm-icon-btn or-bin" aria-label={`Supprimer le panier ${cart.number}`} title="Supprimer" onClick={() => setToDelete([cart])}>
                    <Trash2 aria-hidden="true" />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
        {!carts.length ? (
          <p className="ct-none" role="status">{loading ? "Chargement des paniers…" : filtered ? "Aucun panier ne correspond à ces filtres." : "Aucun panier pour l’instant."}</p>
        ) : null}
      </section>

      <Pager
        page={page}
        totalPages={totalPages}
        total={response?.meta.total ?? 0}
        pageSize={pageSize}
        onChange={goTo}
        onPageSize={(size) => {
          setPageSize(size);
          goTo(1);
        }}
      />

      {picked.length > 0 ? (
        <div className="or-bulk" role="region" aria-label="Actions sur la sélection">
          <span aria-live="polite">{picked.length} sélectionné{picked.length > 1 ? "s" : ""}</span>
          <button type="button" className="is-danger" onClick={() => setToDelete(picked)}>
            <Trash2 aria-hidden="true" /> Supprimer
          </button>
          <button type="button" aria-label="Désélectionner" onClick={() => setSelected([])}>
            <X aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {toDelete.length > 0 ? (
        <Modal
          title={`Supprimer ${toDelete.length} panier(s) ?`}
          className="br-xfer"
          busy={deleting}
          onClose={() => setToDelete([])}
          footer={
            <>
              <button type="button" className="pm-btn br-cancel" disabled={deleting} onClick={() => setToDelete([])}>Annuler</button>
              <button type="button" className="pm-btn is-destroy" disabled={deleting} onClick={() => void remove()}>
                {deleting ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                Supprimer définitivement
              </button>
            </>
          }
        >
          <p>Les paniers et les coordonnées qu’ils contiennent seront effacés. Les commandes ne sont pas touchées. <strong>Cette action est irréversible.</strong></p>
        </Modal>
      ) : null}
    </>
  );
}
