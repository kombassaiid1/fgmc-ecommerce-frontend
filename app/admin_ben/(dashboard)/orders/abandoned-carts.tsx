"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ActionList, Banner, Box, Modal, Pagination, Popover, Text } from "@shopify/polaris";
import { toast } from "sonner";

import { deleteShopCarts, getShopCarts, type CartFilters, type CartSort, type ShopCart, type ShopCartsPage } from "@/lib/api/abandoned-carts";
import styles from "./abandoned-carts.module.css";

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

function Icon({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
}

const ICONS = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 4 4",
  view: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 4 4M11 8v6m-3-3h6",
  down: "m7 10 5 5 5-5",
  export: "M14 5h6v6m0-6-9 9m-1-8H5v13h13v-5",
  refresh: "M20 11a8 8 0 0 0-14-4L4 9m0-4v4h4m-4 4a8 8 0 0 0 14 4l2-2m0 4v-4h-4",
};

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
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [menu, setMenu] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<ShopCart[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [result, setResult] = useState<{ response: ShopCartsPage | null; error: string | null; key: string }>({ response: null, error: null, key: "" });

  const requestKey = JSON.stringify([filters, order, page, reload]);
  const loading = result.key !== requestKey;
  const { response, error } = result;
  const carts = response?.data ?? [];
  const totalPages = response?.meta.totalPages ?? 1;
  const picked = carts.filter((cart) => selected.includes(cart.id));
  const filtered = Object.values(filters).some(Boolean);

  useEffect(() => {
    const controller = new AbortController();
    getShopCarts({ ...filters, ...order, page }, controller.signal)
      .then((next) => setResult({ response: next, error: null, key: requestKey }))
      .catch((reason: Error) => {
        if (!controller.signal.aborted) setResult({ response: null, error: reason.message, key: requestKey });
      });
    return () => controller.abort();
  }, [filters, order, page, requestKey]);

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
    <th aria-sort={order.sort === sort ? (order.dir === "asc" ? "ascending" : "descending") : undefined}>
      <button type="button" className={styles.sort} onClick={() => { setPage(1); setOrder({ sort, dir: order.sort === sort && order.dir === "desc" ? "asc" : "desc" }); }}>
        {label}
        <svg viewBox="0 0 8 12" aria-hidden="true">
          <path data-active={order.sort === sort && order.dir === "asc"} d="M4 1 7.5 5h-7z" />
          <path data-active={order.sort === sort && order.dir === "desc"} d="M4 11 .5 7h7z" />
        </svg>
      </button>
    </th>
  );
  const input = (key: keyof CartFilters, label: string, type = "text", placeholder?: string) => (
    <input type={type} className={styles.field} aria-label={label} placeholder={placeholder} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
  );

  return (
    <section className={styles.panel} aria-label="Paniers abandonnés">
      <div className={styles.header}>
        <h1 className={styles.title}>Paniers</h1>
        <span className={styles.count}>{response?.meta.total ?? 0}</span>
        <div className={styles.tools}>
          <button type="button" className={`${styles.button} ${styles.icon}`} aria-label="Exporter les paniers affichés" title="Exporter la sélection, ou la page" disabled={!carts.length} onClick={() => exportCsv(picked.length ? picked : carts)}><Icon d={ICONS.export} /></button>
          <button type="button" className={`${styles.button} ${styles.icon}`} aria-label="Actualiser les paniers" title="Actualiser" disabled={loading} onClick={() => setReload((value) => value + 1)}><Icon d={ICONS.refresh} /></button>
        </div>
      </div>
      {error ? <Box padding="300"><Banner tone="critical" title={error} /></Box> : null}

      {/* The form wraps the table so that Enter in any filter searches. */}
      <form onSubmit={search}>
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr className={styles.heads}>
                <th style={{ width: 36 }}><input type="checkbox" aria-label="Sélectionner tous les paniers de la page" checked={carts.length > 0 && picked.length === carts.length} onChange={(event) => setSelected(event.target.checked ? carts.map((cart) => cart.id) : [])} /></th>
                {heading("ID", "id")}
                {heading("ID commande", "order")}
                {heading("Client", "client")}
                <th className={styles.right}>Total</th>
                {heading("Transporteur", "carrier")}
                {heading("Date", "date")}
                {heading("En ligne", "online")}
                <th />
              </tr>
              <tr className={styles.filters}>
                <th className={styles.muted}>--</th>
                <th style={{ width: 80 }}>{input("id", "Filtrer par ID")}</th>
                <th style={{ width: "17%" }}>{input("order", "Filtrer par numéro de commande")}</th>
                <th style={{ width: "17%" }}>{input("client", "Filtrer par nom, e-mail ou téléphone")}</th>
                <th className={`${styles.right} ${styles.muted}`}>--</th>
                <th style={{ width: "22%" }}>{input("carrier", "Filtrer par transporteur")}</th>
                <th style={{ width: 150 }}><div className={styles.dates}>{input("from", "Du", "date")}{input("to", "Au", "date")}</div></th>
                <th style={{ width: 90 }}>
                  <select className={styles.field} aria-label="Filtrer par en ligne" value={draft.online} onChange={(event) => setDraft({ ...draft, online: event.target.value as CartFilters["online"] })}>
                    <option value="">-</option>
                    <option value="1">Oui</option>
                    <option value="0">Non</option>
                  </select>
                </th>
                <th className={styles.right}>
                  <button type="submit" className={styles.button}><Icon d={ICONS.search} />Rechercher</button>
                  {filtered ? <button type="button" className={styles.button} onClick={reset} style={{ marginTop: 4 }}>Réinitialiser</button> : null}
                </th>
              </tr>
            </thead>
            <tbody>
              {!carts.length ? (
                <tr><td colSpan={9} className={styles.empty}>{loading ? "Chargement des paniers..." : filtered ? "Aucun panier ne correspond à ces filtres." : "Aucun panier pour l’instant."}</td></tr>
              ) : null}
              {carts.map((cart) => {
                const href = `/admin_ben/orders/paniers/${encodeURIComponent(cart.id)}`;
                return (
                    <tr key={cart.id} className={styles.row}>
                      <td><input type="checkbox" aria-label={`Sélectionner le panier ${cart.number}`} checked={selected.includes(cart.id)} onChange={(event) => setSelected(event.target.checked ? [...selected, cart.id] : selected.filter((id) => id !== cart.id))} /></td>
                      <td className={styles.number}>{cart.number}</td>
                      <td>
                        {cart.orderId ? (
                          <a className={styles.link} href={`/admin_ben/orders/${encodeURIComponent(cart.orderId)}`}>{cart.orderReference ?? cart.orderId.slice(-8)}</a>
                        ) : cart.orderedAt ? (
                          "Commandé"
                        ) : (
                          <Link className={`${styles.badge} ${cart.online ? styles.live : ""}`} href={href}>{cart.online ? "Panier en cours" : "Panier abandonné"}</Link>
                        )}
                      </td>
                      <td>{shortName(cart.name) || cart.email || cart.phone || "--"}</td>
                      <td className={`${styles.right} ${styles.number}`}>{euro.format(cart.total)}</td>
                      <td>{cart.carrier ?? "--"}</td>
                      <td className={styles.number}>{formatDate(cart.createdAt)}</td>
                      <td className={styles.center}>{cart.online ? "Oui" : "Non"}</td>
                      <td className={styles.right}>
                        <span className={styles.split}>
                          <Link className={styles.button} aria-label={`Afficher le panier ${cart.number}`} href={href}><Icon d={ICONS.view} />Afficher</Link>
                          <Popover
                            active={menu === cart.id}
                            onClose={() => setMenu(null)}
                            preferredAlignment="right"
                            activator={<button type="button" className={`${styles.button} ${styles.more}`} aria-label={`Autres actions pour le panier ${cart.number}`} aria-expanded={menu === cart.id} onClick={() => setMenu(menu === cart.id ? null : cart.id)}><Icon d={ICONS.down} /></button>}>
                            <ActionList onActionAnyItem={() => setMenu(null)} items={[{ content: "Supprimer", destructive: true, onAction: () => setToDelete([cart]) }]} />
                          </Popover>
                        </span>
                      </td>
                    </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </form>

      <div className={styles.footer}>
        <button type="button" className={styles.button} disabled={!picked.length} onClick={() => setToDelete(picked)}>Supprimer la sélection{picked.length ? ` (${picked.length})` : ""}</button>
        <Text as="span" tone="subdued">Page {page} sur {totalPages}</Text>
        <Pagination hasPrevious={page > 1} hasNext={page < totalPages} onPrevious={() => goTo(page - 1)} onNext={() => goTo(page + 1)} />
      </div>

      <Modal
        open={toDelete.length > 0}
        onClose={() => { if (!deleting) setToDelete([]); }}
        title={`Supprimer ${toDelete.length} panier(s) ?`}
        primaryAction={{ content: "Supprimer définitivement", destructive: true, loading: deleting, onAction: () => void remove() }}
        secondaryActions={[{ content: "Annuler", onAction: () => setToDelete([]), disabled: deleting }]}>
        <Modal.Section>
          <Text as="p">Les paniers et les coordonnées qu’ils contiennent seront effacés. Les commandes ne sont pas touchées. <strong>Cette action est irréversible.</strong></Text>
        </Modal.Section>
      </Modal>
    </section>
  );
}
