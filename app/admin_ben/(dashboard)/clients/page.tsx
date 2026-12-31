"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ExternalLink, Eye, Loader2, Monitor, MoreHorizontal, Pencil, RefreshCw, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import { DropdownMenu } from "radix-ui";

import { useAdminSession } from "@/components/admin/admin-session";
import { DateInput } from "@/components/admin/date-input";
import {
  deleteAdminClient,
  EMPTY_CLIENT_FILTERS,
  getAdminClientStats,
  listAdminClients,
  listOnlineClientIds,
  openClientAccount,
  updateAdminClient,
  type AdminClient,
  type AdminClientFilters,
  type AdminClientUpdate,
} from "@/lib/api/admin-clients";
import { pmFonts } from "../products/fonts";
import { Modal } from "../products/modal";
import { Pager } from "../orders/pager";
import { ClientEditModal } from "./client-edit-modal";
import "../products/products-table.css";
import "../products/marques/brands.css";
import "../products/categories/categories.css";
import "../orders/orders.css";
import "./clients.css";

const DEFAULT_PAGE_SIZE = 20;

type SortKey = "lastName" | "email" | "company" | "createdAt" | "lastVisitAt";
type Flag = "isActive" | "newsletter" | "partnerOffers";

const FLAGS: Array<{ key: Flag; short: string; label: string }> = [
  { key: "isActive", short: "Actif", label: "Compte activé" },
  { key: "newsletter", short: "News", label: "Newsletter" },
  { key: "partnerOffers", short: "Offres", label: "Offres partenaires" },
];

const formatDate = (value: string | null) => (value ? new Date(value).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");
const euro = (value: number) => value.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const nameOf = (client: AdminClient) => `${client.firstName} ${client.lastName}`.trim() || client.email;

export default function AdminClientsPage() {
  const router = useRouter();
  const { can } = useAdminSession();
  const canEdit = can("clients.edit");
  const queryClient = useQueryClient();

  const [filters, setFilters] = useState<AdminClientFilters>(EMPTY_CLIENT_FILTERS);
  const [applied, setApplied] = useState<AdminClientFilters>(EMPTY_CLIENT_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [sort, setSort] = useState<{ by: SortKey; dir: "asc" | "desc" }>({ by: "createdAt", dir: "desc" });
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState<AdminClient | null>(null);
  const [toDelete, setToDelete] = useState<AdminClient[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Typing is sent once it pauses.
  useEffect(() => {
    if (filters === applied) return;
    const timeout = window.setTimeout(() => {
      setApplied(filters);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [filters, applied]);

  const list = useQuery({
    queryKey: ["admin-clients", applied, page, pageSize, sort],
    queryFn: () => listAdminClients({ page, limit: pageSize, filters: applied, sortBy: sort.by, sortDir: sort.dir }),
    placeholderData: keepPreviousData,
  });
  const statsQuery = useQuery({ queryKey: ["admin-clients-stats"], queryFn: getAdminClientStats });
  const online = useQuery({ queryKey: ["admin-clients-online"], queryFn: listOnlineClientIds, refetchInterval: 10_000 });
  const onlineIds = useMemo(() => new Set(online.data), [online.data]);

  const clients = list.data?.data ?? [];
  const total = list.data?.meta.total ?? 0;
  const totalPages = Math.max(1, list.data?.meta.totalPages ?? 1);
  const stats = statsQuery.data;
  // Only the rows on screen can stay selected.
  const selected = clients.filter((client) => picked.includes(client.id));
  const allSelected = clients.length > 0 && selected.length === clients.length;
  const filtering = Object.values(filters).some(Boolean);
  const extraFilters = (Object.keys(filters) as Array<keyof AdminClientFilters>).filter((key) => key !== "search" && filters[key]).length;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-clients"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-clients-stats"] });
  };
  const fail = (fallback: string) => (reason: unknown) => setError(reason instanceof Error ? reason.message : fallback);

  const patch = useMutation({
    mutationFn: ({ ids, payload }: { ids: string[]; payload: AdminClientUpdate }) => Promise.all(ids.map((id) => updateAdminClient(id, payload))),
    onSuccess: refresh,
    onError: fail("Modification impossible."),
  });
  const remove = useMutation({
    mutationFn: (ids: string[]) => Promise.all(ids.map((id) => deleteAdminClient(id))),
    onSuccess: (_result, ids) => {
      setToDelete([]);
      setPicked([]);
      // The last rows of the last page are gone: show the page before.
      if (page > 1 && ids.length >= clients.length) setPage(page - 1);
      refresh();
    },
    onError: (reason) => {
      setToDelete([]);
      fail("Suppression impossible.")(reason);
      refresh();
    },
  });

  const setFilter = (key: keyof AdminClientFilters, value: string) => setFilters((current) => ({ ...current, [key]: value }));
  const goToPage = (next: number) => {
    setPicked([]);
    setPage(next);
  };
  const sortBy = (by: SortKey) => {
    setPage(1);
    setSort((current) => ({ by, dir: current.by === by && current.dir === "desc" ? "asc" : "desc" }));
  };
  const heading = (label: string, by: SortKey) => (
    <button
      type="button"
      className="or-sort"
      aria-pressed={sort.by === by}
      aria-label={sort.by === by ? `${label}, tri ${sort.dir === "asc" ? "croissant" : "décroissant"}` : `Trier par ${label}`}
      onClick={() => sortBy(by)}
    >
      {label}
      {sort.by === by ? sort.dir === "asc" ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" /> : null}
    </button>
  );

  const textFilter = (key: keyof AdminClientFilters, label: string) => (
    <label className="br-field">
      <span className="br-field-title">{label}</span>
      <input type="text" className="pm-input" value={filters[key]} onChange={(event) => setFilter(key, event.target.value)} />
    </label>
  );
  const choiceFilter = (key: keyof AdminClientFilters, label: string, options: Array<[string, string]> = [["true", "Oui"], ["false", "Non"]]) => (
    <label className="br-field">
      <span className="br-field-title">{label}</span>
      <select className="pm-input" value={filters[key]} onChange={(event) => setFilter(key, event.target.value)}>
        <option value="">Tous</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>{text}</option>
        ))}
      </select>
    </label>
  );

  const figures = [
    { label: "Clients", value: stats ? stats.total.toLocaleString("fr-FR") : "…", note: stats ? `${stats.femalePercent} % de clientes` : "" },
    { label: "Âge moyen", value: stats ? (stats.averageAge !== null ? `${stats.averageAge} ans` : "n/d") : "…", note: "" },
    { label: "Commandes par client", value: stats ? stats.ordersPerCustomer.toLocaleString("fr-FR") : "…", note: "" },
    { label: "Inscrits newsletter", value: stats ? stats.newsletterRegistrations.toLocaleString("fr-FR") : "…", note: "" },
  ];

  return (
    <div className={`pm br or cl ${pmFonts}`}>
      <header className="br-head">
        <div>
          <h1>Clients</h1>
          <p>
            {total.toLocaleString("fr-FR")} client{total > 1 ? "s" : ""}
            {filtering ? " pour cette recherche" : ""}
          </p>
        </div>
        <button type="button" className="ct-quiet" onClick={refresh} disabled={list.isFetching}>
          <RefreshCw className={list.isFetching ? "pm-spin" : undefined} aria-hidden="true" /> Actualiser
        </button>
      </header>

      <dl className="cl-figures">
        {figures.map((figure) => (
          <div key={figure.label}>
            <dt>{figure.label}</dt>
            <dd>{figure.value}</dd>
            {figure.note ? <dd className="cl-note">{figure.note}</dd> : null}
          </div>
        ))}
      </dl>

      {error ? (
        <div className="pm-alert cl-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="pm-icon-btn" aria-label="Fermer" onClick={() => setError(null)}>
            <X aria-hidden="true" />
          </button>
        </div>
      ) : null}
      {list.error ? <p className="pm-alert" role="alert">{list.error.message}</p> : null}

      <div className="br-bar">
        <label className="br-search">
          <span className="visually-hidden">Rechercher un client</span>
          <Search aria-hidden="true" />
          <input type="search" className="pm-input" placeholder="Nom, e-mail, société" value={filters.search} onChange={(event) => setFilter("search", event.target.value)} />
        </label>
        <button type="button" className="br-sort" aria-expanded={showFilters} onClick={() => setShowFilters((value) => !value)}>
          <SlidersHorizontal aria-hidden="true" />
          Filtres{extraFilters ? ` (${extraFilters})` : ""}
        </button>
        {filtering ? (
          <button type="button" className="ct-quiet" onClick={() => { setFilters(EMPTY_CLIENT_FILTERS); goToPage(1); }}>
            <X aria-hidden="true" /> Effacer
          </button>
        ) : null}
      </div>

      {showFilters ? (
        <div className="or-filters">
          {choiceFilter("titre", "Titre", [["M", "M."], ["Mme", "Mme"], ["Autre", "Autre"]])}
          {textFilter("firstName", "Prénom")}
          {textFilter("lastName", "Nom")}
          {textFilter("email", "E-mail")}
          {textFilter("company", "Société")}
          {choiceFilter("isActive", "Compte activé")}
          {choiceFilter("newsletter", "Newsletter")}
          {choiceFilter("partnerOffers", "Offres partenaires")}
          <div className="br-field"><DateInput label="Inscrit du" value={filters.createdFrom} onChange={(value) => setFilter("createdFrom", value)} /></div>
          <div className="br-field"><DateInput label="Au" value={filters.createdTo} onChange={(value) => setFilter("createdTo", value)} /></div>
        </div>
      ) : null}

      {selected.length > 0 && canEdit ? (
        <div className="cl-selection" role="region" aria-label="Actions sur la sélection">
          <strong>{selected.length} sélectionné{selected.length > 1 ? "s" : ""}</strong>
          <button type="button" className="ct-quiet" disabled={patch.isPending} onClick={() => patch.mutate({ ids: selected.map((client) => client.id), payload: { isActive: true } })}>Activer</button>
          <button type="button" className="ct-quiet" disabled={patch.isPending} onClick={() => patch.mutate({ ids: selected.map((client) => client.id), payload: { isActive: false } })}>Désactiver</button>
          <button type="button" className="ct-quiet cl-danger" onClick={() => setToDelete(selected)}>
            <Trash2 aria-hidden="true" /> Supprimer
          </button>
        </div>
      ) : null}

      <section className="ct-sheet or-sheet" aria-label="Liste des clients" aria-busy={list.isFetching}>
        <div className="ct-top cl-row">
          <input type="checkbox" aria-label="Sélectionner tous les clients de cette page" disabled={!canEdit || clients.length === 0} checked={allSelected} onChange={(event) => setPicked(event.target.checked ? clients.map((client) => client.id) : [])} />
          <span className="cl-sorts">{heading("Nom", "lastName")}{heading("E-mail", "email")}</span>
          <span>{heading("Société", "company")}</span>
          <span className="or-right">Ventes</span>
          <span>Préférences</span>
          <span>{heading("Inscription", "createdAt")}</span>
          <span>{heading("Présence", "lastVisitAt")}</span>
          <span />
        </div>
        <ul>
          {list.isLoading
            ? Array.from({ length: 6 }, (_, index) => <li key={index} className="ct-row is-skeleton" />)
            : clients.map((client) => {
                const isOnline = onlineIds.has(client.id);
                const href = `/admin_ben/clients/${client.id}`;
                return (
                  <li
                    key={client.id}
                    className={["ct-row cl-row is-link", picked.includes(client.id) && "is-picked"].filter(Boolean).join(" ")}
                    onClick={(event) => {
                      // A click on the row opens the client; links, buttons and fields keep their own action.
                      if ((event.target as HTMLElement).closest("button, a, input, [role^=menu]")) return;
                      router.push(href);
                    }}
                  >
                    <input type="checkbox" aria-label={`Sélectionner ${client.email}`} disabled={!canEdit} checked={picked.includes(client.id)} onChange={(event) => setPicked((current) => (event.target.checked ? [...current, client.id] : current.filter((id) => id !== client.id)))} />
                    <span className="cl-who">
                      <span className="cl-avatar" data-online={isOnline || undefined} aria-hidden="true">
                        {`${client.firstName?.[0] ?? ""}${client.lastName?.[0] ?? ""}`.toUpperCase() || "?"}
                      </span>
                      <span>
                        <Link href={href}>
                          {client.Titre === "Autre" ? "" : client.Titre === "M" ? "M. " : "Mme "}
                          {nameOf(client)}
                        </Link>
                        <small title={client.email}>{client.email}</small>
                        {client.phoneNumber ? <a href={`tel:${client.phoneNumber.replace(/\s/g, "")}`}>{client.phoneNumber}</a> : null}
                      </span>
                    </span>
                    <span className="or-clip">{client.company || "—"}</span>
                    <span className="or-right">
                      {client.sales > 0 ? <b className="cl-sales">{euro(client.sales)}</b> : "—"}
                    </span>
                    <span className="cl-flags">
                      {FLAGS.map((flag) => (
                        <button
                          key={flag.key}
                          type="button"
                          aria-pressed={client[flag.key]}
                          aria-label={flag.label}
                          title={canEdit ? `${flag.label} : cliquer pour ${client[flag.key] ? "désactiver" : "activer"}` : flag.label}
                          disabled={!canEdit || patch.isPending}
                          onClick={() => patch.mutate({ ids: [client.id], payload: { [flag.key]: !client[flag.key] } })}
                        >
                          {flag.short}
                        </button>
                      ))}
                    </span>
                    <span className="cl-date">{formatDate(client.createdAt)}</span>
                    <span>
                      <em className="cl-presence" data-online={isOnline || undefined}>{isOnline ? "En ligne" : "Hors ligne"}</em>
                      {!isOnline && client.lastVisitAt ? <small>{formatDate(client.lastVisitAt)}</small> : null}
                    </span>
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger asChild>
                        <button type="button" className="pm-icon-btn" aria-label={`Actions pour ${nameOf(client)}`}>
                          <MoreHorizontal aria-hidden="true" />
                        </button>
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content className={`pm pm-menu cl-menu ${pmFonts}`} align="end" sideOffset={4}>
                          <DropdownMenu.Item onSelect={() => router.push(href)}>
                            <Eye aria-hidden="true" /> Voir la fiche
                          </DropdownMenu.Item>
                          {canEdit ? (
                            <>
                              <DropdownMenu.Item onSelect={() => setEditing(client)}>
                                <Pencil aria-hidden="true" /> Modifier
                              </DropdownMenu.Item>
                              <DropdownMenu.Item disabled={!client.isActive} onSelect={() => void openClientAccount(client.id).catch(fail("Connexion au compte impossible."))}>
                                <ExternalLink aria-hidden="true" /> Se connecter en tant que ce client
                              </DropdownMenu.Item>
                              <DropdownMenu.Item disabled={!client.isActive} onSelect={() => window.open(`/admin_ben/remote/${client.id}`, `assist-${client.id}`)}>
                                <Monitor aria-hidden="true" /> Assistance à distance
                              </DropdownMenu.Item>
                              <DropdownMenu.Item className="is-danger" onSelect={() => setToDelete([client])}>
                                <Trash2 aria-hidden="true" /> Supprimer
                              </DropdownMenu.Item>
                            </>
                          ) : null}
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </li>
                );
              })}
        </ul>
        {!list.isLoading && !list.error && clients.length === 0 ? (
          <p className="ct-none" role="status">{filtering ? "Aucun client ne correspond à la recherche." : "Aucun client pour l’instant."}</p>
        ) : null}
      </section>

      <Pager
        page={page}
        totalPages={totalPages}
        total={total}
        pageSize={pageSize}
        onChange={goToPage}
        onPageSize={(size) => {
          setPageSize(size);
          goToPage(1);
        }}
      />

      <ClientEditModal client={editing} onClose={() => setEditing(null)} onSaved={refresh} />

      {toDelete.length > 0 ? (
        <Modal
          title={`Supprimer ${toDelete.length} client${toDelete.length > 1 ? "s" : ""} ?`}
          className="br-xfer"
          busy={remove.isPending}
          onClose={() => setToDelete([])}
          footer={
            <>
              <button type="button" className="pm-btn br-cancel" disabled={remove.isPending} onClick={() => setToDelete([])}>Annuler</button>
              <button type="button" className="pm-btn is-destroy" disabled={remove.isPending} onClick={() => remove.mutate(toDelete.map((client) => client.id))}>
                {remove.isPending ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                Supprimer définitivement
              </button>
            </>
          }
        >
          <p><strong>Cette action est irréversible.</strong> Les commandes passées restent conservées, mais ne seront plus rattachées à un compte client.</p>
          <ul className="or-doomed">
            {toDelete.map((client) => (
              <li key={client.id}>{nameOf(client)} · {client.email}</li>
            ))}
          </ul>
        </Modal>
      ) : null}
    </div>
  );
}
