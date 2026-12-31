"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DropdownMenu } from "radix-ui";
import { ArrowDownUp, Check, ChevronDown, ChevronLeft, ClipboardCopy, Copy, Download, Eye, EyeOff, Layers, LayoutGrid, List, Loader2, MoreHorizontal, Pencil, Plus, Printer, Search, Trash2, X } from "lucide-react";
import { CouponTicket, FigureStrip, TicketWall } from "@/components/admin/coupon-ticket";
import { deleteCoupon, getCoupons, updateCoupon, type Coupon } from "@/lib/api/coupons";
import {
  STATUS_LABELS,
  conditionsOf,
  countByStatus,
  couponStatus,
  couponsToCsv,
  formatDiscount,
  formatValidity,
  ticketFace,
  type CouponStatus,
} from "@/lib/coupon-utils";
import { printCoupons } from "@/lib/coupon-print";
import { BULK_HANDOFF_KEY, COUPONS_URL } from "./coupon-editor";
import { pmFonts } from "../fonts";
import { Modal } from "../modal";
import "../products-table.css";
import "../marques/brands.css";
import "../categories/categories.css";
import "./coupons.css";

type Filter = "all" | CouponStatus;
type Sort = "recent" | "code" | "used" | "ending";
type Kind = "single" | "lots";
type View = "tickets" | "table";

const KINDS: Array<{ id: Kind; label: string }> = [
  { id: "single", label: "Codes uniques" },
  { id: "lots", label: "Codes en lot" },
];

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "Tous" },
  { id: "active", label: "Actifs" },
  { id: "scheduled", label: "Programmés" },
  { id: "expired", label: "Expirés" },
  { id: "exhausted", label: "Épuisés" },
  { id: "disabled", label: "Désactivés" },
];

const SORTS: Array<{ label: string; value: Sort }> = [
  { label: "Plus récents", value: "recent" },
  { label: "Code (A → Z)", value: "code" },
  { label: "Plus utilisés", value: "used" },
  { label: "Fin la plus proche", value: "ending" },
];

/** Whole euros for the big figures: the cents of a total are noise. */
const euros = (value: number) => `${Math.round(value).toLocaleString("fr-FR")} €`;

/** "Newsletter (2026-12-01 09:30)" is the label the server gives a batch: the name, and when it was made. */
function splitBatch(label: string): { title: string; day: string | null } {
  const match = /^(.*) \((\d{4})-(\d{2})-(\d{2}) \d{2}:\d{2}\)$/.exec(label);
  return match ? { title: match[1], day: `${match[4]}/${match[3]}/${match[2]}` } : { title: label, day: null };
}

const loadMessage = (error: unknown) => (error instanceof Error ? error.message : "Impossible de charger les codes promo.");

function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("Copie impossible : autorisez l’accès au presse-papiers.");
  }
}

function sorted(coupons: Coupon[], sort: Sort): Coupon[] {
  const list = [...coupons];
  if (sort === "code") return list.sort((a, b) => a.code.localeCompare(b.code, "fr"));
  if (sort === "used") return list.sort((a, b) => b.usedCount - a.usedCount);
  if (sort === "ending") {
    // Coupons without an end date go last.
    const end = (coupon: Coupon) => (coupon.validUntil ? new Date(coupon.validUntil).getTime() : Number.POSITIVE_INFINITY);
    return list.sort((a, b) => end(a) - end(b));
  }
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export default function AdminCouponsPage() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** Which list is shown: codes made one at a time, or codes generated in batches. */
  const [kind, setKind] = useState<Kind>("single");
  /** Within the "lots" list: one batch, or all of them. */
  const [batch, setBatch] = useState("");
  const [view, setView] = useState<View>("tickets");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("recent");

  const router = useRouter();
  const [toDelete, setToDelete] = useState<Coupon[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [lastBulk, setLastBulk] = useState<Coupon[]>([]);

  /** Reads the list again after a change. */
  const load = useCallback(async () => {
    try {
      setCoupons(await getCoupons());
      setError(null);
    } catch (loadError) {
      setError(loadMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  // The first read, as a chain the effect only starts: nothing is set until the answer comes.
  useEffect(() => {
    let cancelled = false;
    getCoupons()
      .then((list) => {
        if (cancelled) return;
        setCoupons(list);
        setError(null);
        // Coming back from "Générer en lot": show the new codes with the copy / download banner, in the lots tab.
        try {
          const raw = sessionStorage.getItem(BULK_HANDOFF_KEY);
          sessionStorage.removeItem(BULK_HANDOFF_KEY);
          const created = raw ? (JSON.parse(raw) as Coupon[]) : [];
          if (created.length > 0) {
            setLastBulk(created);
            setKind("lots");
          }
        } catch {
          // Nothing to show.
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(loadMessage(loadError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const now = useMemo(() => new Date(), [coupons]); // eslint-disable-line react-hooks/exhaustive-deps -- the clock is read again when the list is
  const ofKind = useMemo(() => coupons.filter((coupon) => (kind === "lots" ? Boolean(coupon.batch) : !coupon.batch)), [coupons, kind]);
  const kindCounts = useMemo(() => ({ single: coupons.filter((coupon) => !coupon.batch).length, lots: coupons.filter((coupon) => coupon.batch).length }), [coupons]);
  /** The batches that exist, newest first (the list is already sorted by creation date). */
  const batches = useMemo(() => {
    const seen = new Map<string, number>();
    for (const coupon of coupons) if (coupon.batch) seen.set(coupon.batch, (seen.get(coupon.batch) ?? 0) + 1);
    return [...seen.entries()].map(([name, size]) => ({ name, size }));
  }, [coupons]);
  const inBatch = useMemo(() => (batch ? ofKind.filter((coupon) => coupon.batch === batch) : ofKind), [ofKind, batch]);
  const counts = useMemo(() => countByStatus(inBatch, now), [inBatch, now]);
  const activeEverywhere = useMemo(() => countByStatus(coupons, now).active, [coupons, now]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matching = inBatch.filter((coupon) => {
      if (filter !== "all" && couponStatus(coupon, now) !== filter) return false;
      if (!query) return true;
      return coupon.code.toLowerCase().includes(query) || (coupon.name ?? "").toLowerCase().includes(query) || (coupon.description ?? "").toLowerCase().includes(query) || (coupon.batch ?? "").toLowerCase().includes(query);
    });
    return sorted(matching, sort);
  }, [inBatch, filter, search, sort, now]);

  const totals = useMemo(
    () => ({
      uses: coupons.reduce((sum, coupon) => sum + coupon.usedCount, 0),
      discount: coupons.reduce((sum, coupon) => sum + coupon.stats.discountTotal, 0),
      revenue: coupons.reduce((sum, coupon) => sum + coupon.stats.revenue, 0),
    }),
    [coupons],
  );

  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const clearSelection = useCallback(() => setPicked(new Set()), []);
  // Only what is on screen can be acted on.
  const selectedCoupons = visible.filter((coupon) => picked.has(coupon.id));
  const allPicked = visible.length > 0 && selectedCoupons.length === visible.length;
  const togglePick = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const goTo = (path: string) => router.push(`${COUPONS_URL}${path}`);

  /** Switches several coupons on or off, and says how many could not be changed. */
  const setActive = async (targets: Coupon[], isActive: boolean) => {
    const changing = targets.filter((coupon) => coupon.isActive !== isActive);
    if (changing.length === 0) return;
    const results = await Promise.allSettled(changing.map((coupon) => updateCoupon(coupon.id, { isActive })));
    const failed = results.filter((result) => result.status === "rejected").length;
    if (failed > 0) toast.error(`${failed} code${failed > 1 ? "s" : ""} n’${failed > 1 ? "ont" : "a"} pas pu être modifié${failed > 1 ? "s" : ""}.`);
    else toast.success(isActive ? "Codes activés." : "Codes désactivés.");
    clearSelection();
    await load();
  };

  const confirmDelete = async () => {
    setDeleting(true);
    const results = await Promise.allSettled(toDelete.map((coupon) => deleteCoupon(coupon.id)));
    const failed = results.filter((result) => result.status === "rejected").length;
    if (failed > 0) toast.error(`${failed} code${failed > 1 ? "s" : ""} n’${failed > 1 ? "ont" : "a"} pas pu être supprimé${failed > 1 ? "s" : ""}.`);
    else toast.success(toDelete.length > 1 ? "Codes supprimés." : "Code supprimé.");
    setDeleting(false);
    setToDelete([]);
    clearSelection();
    await load();
  };

  /** Opens a sheet of cut-out tickets in a new window and prints it. */
  const printList = (targets: Coupon[], title: string) => {
    if (targets.length === 0) return;
    if (!printCoupons(targets, { title })) toast.error("Impression impossible : autorisez les fenêtres pop-up pour ce site.");
  };

  const exportCsv = (targets: Coupon[]) => download(`codes-promo-${new Date().toISOString().slice(0, 10)}.csv`, couponsToCsv(targets), "text/csv;charset=utf-8");

  const batchOptions = [{ name: "", label: `Tous les lots (${kindCounts.lots})` }, ...batches.map((entry) => ({ name: entry.name, label: `${entry.name} · ${entry.size}` }))];
  const currentSort = SORTS.find((entry) => entry.value === sort) ?? SORTS[0];

  /** The "more actions" menu of a coupon, in the table and on its ticket. */
  const rowMenu = (coupon: Coupon) => (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="pm-icon-btn" aria-label={`Plus d’actions pour le code ${coupon.code}`}>
          <MoreHorizontal aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={`pm pm-menu cp-menu ${pmFonts}`} align="end" sideOffset={4}>
          <DropdownMenu.Item onSelect={() => goTo(`/${encodeURIComponent(coupon.id)}`)}>
            <Pencil aria-hidden="true" /> Modifier
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => void copy(coupon.code, "Code copié.")}>
            <ClipboardCopy aria-hidden="true" /> Copier le code
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => goTo(`/new?from=${encodeURIComponent(coupon.id)}`)}>
            <Copy aria-hidden="true" /> Dupliquer
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => void setActive([coupon], !coupon.isActive)}>
            {coupon.isActive ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            {coupon.isActive ? "Désactiver" : "Activer"}
          </DropdownMenu.Item>
          <DropdownMenu.Item className="is-danger" onSelect={() => setToDelete([coupon])}>
            <Trash2 aria-hidden="true" /> Supprimer
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );

  /** One pad per batch, for the "lots" tab. */
  const pads = useMemo(() => {
    const groups = new Map<string, Coupon[]>();
    for (const coupon of visible) if (coupon.batch) groups.set(coupon.batch, [...(groups.get(coupon.batch) ?? []), coupon]);
    return [...groups.entries()].map(([name, list]) => {
      const first = list[0];
      const limited = list.every((coupon) => coupon.maxUses != null);
      const states = countByStatus(list, now);
      return {
        name,
        first,
        count: list.length,
        used: list.reduce((sum, coupon) => sum + coupon.usedCount, 0),
        capacity: limited ? list.reduce((sum, coupon) => sum + (coupon.maxUses ?? 0), 0) : null,
        active: states.active,
      };
    });
  }, [visible, now]);

  const noCouponAtAll = !loading && !error && ofKind.length === 0 && filter === "all" && !batch && !search.trim();

  return (
    <div className={`pm br cp ${pmFonts}`}>
      <header className="br-head">
        <div>
          <h1>Codes promo</h1>
          <p>Créez des remises, ciblez-les, et suivez ce qu’elles rapportent.</p>
        </div>
        <div className="ct-head-actions">
          <button type="button" className="ct-quiet" onClick={() => exportCsv(visible)} disabled={visible.length === 0}>
            <Download aria-hidden="true" /> Exporter
          </button>
          <button type="button" className="ct-quiet" onClick={() => goTo("/lot")}>
            <Layers aria-hidden="true" /> Générer en lot
          </button>
          <button type="button" className="br-new" onClick={() => goTo("/new")}>
            <span aria-hidden="true">
              <Plus />
            </span>
            Nouveau code
          </button>
        </div>
      </header>

      {error ? (
        <p className="pm-alert" role="alert">
          {error} <button type="button" className="ct-quiet" onClick={() => void load()}>Réessayer</button>
        </p>
      ) : null}

      {lastBulk.length > 0 ? (
        <section className="cp-fresh" aria-label="Codes générés">
          <div>
            <strong>{lastBulk.length} codes générés</strong>
            <span>Copiez-les ou téléchargez-les pour les distribuer. Ils restent dans la liste.</span>
          </div>
          <button type="button" className="ct-quiet" onClick={() => void copy(lastBulk.map((coupon) => coupon.code).join("\n"), "Codes copiés.")}>
            <ClipboardCopy aria-hidden="true" /> Copier
          </button>
          <button type="button" className="ct-quiet" onClick={() => printList(lastBulk, splitBatch(lastBulk[0]?.batch ?? "Lot de codes promo").title)}>
            <Printer aria-hidden="true" /> Imprimer
          </button>
          <button type="button" className="ct-quiet" onClick={() => exportCsv(lastBulk)}>
            <Download aria-hidden="true" /> CSV
          </button>
          <button type="button" className="pm-icon-btn" aria-label="Fermer" onClick={() => setLastBulk([])}>
            <X aria-hidden="true" />
          </button>
        </section>
      ) : null}

      <FigureStrip
        figures={[
          { label: coupons.length > 0 ? `codes actifs sur ${String(coupons.length)}` : "codes actifs", value: loading ? "—" : String(activeEverywhere) },
          { label: "commandes passées avec un code", value: loading ? "—" : String(totals.uses) },
          { label: "de remises accordées", value: loading ? "—" : euros(totals.discount) },
          { label: "de chiffre d’affaires généré", value: loading ? "—" : euros(totals.revenue) },
        ]}
      />

      <div className="br-bar cp-bar">
        <div className="br-filters" role="group" aria-label="Type de codes promo">
          {KINDS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              aria-pressed={kind === entry.id}
              onClick={() => {
                setKind(entry.id);
                setBatch("");
                setFilter("all");
                clearSelection();
              }}
            >
              {entry.label}
              <span>{kindCounts[entry.id]}</span>
            </button>
          ))}
        </div>

        <label className="br-search">
          <span className="visually-hidden">Rechercher un code</span>
          <Search aria-hidden="true" />
          <input type="search" className="pm-input" placeholder="Code, nom ou note" value={search} onChange={(event) => setSearch(event.target.value)} />
          {search ? (
            <button type="button" className="br-search-clear" aria-label="Effacer la recherche" onClick={() => setSearch("")}>
              <X aria-hidden="true" />
            </button>
          ) : null}
        </label>

        {kind === "lots" && batches.length > 0 ? (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button type="button" className="br-sort cp-batch">
                <Layers aria-hidden="true" />
                <span>{batch ? splitBatch(batch).title : "Tous les lots"}</span>
                <ChevronDown className="br-sort-chevron" aria-hidden="true" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className={`pm pm-menu br-sort-menu cp-batches ${pmFonts}`} align="end" sideOffset={6}>
                <DropdownMenu.RadioGroup value={batch} onValueChange={(value) => { setBatch(value); clearSelection(); }}>
                  {batchOptions.map((option) => (
                    <DropdownMenu.RadioItem key={option.name} value={option.name}>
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
        ) : null}

        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button type="button" className="br-sort" aria-label={`Trier : ${currentSort.label}`}>
              <ArrowDownUp aria-hidden="true" />
              {currentSort.label}
              <ChevronDown className="br-sort-chevron" aria-hidden="true" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className={`pm pm-menu br-sort-menu ${pmFonts}`} align="end" sideOffset={6}>
              <DropdownMenu.RadioGroup value={sort} onValueChange={(value) => setSort(value as Sort)}>
                {SORTS.map((option) => (
                  <DropdownMenu.RadioItem key={option.value} value={option.value}>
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

        {kind === "single" ? (
          <div className="cp-views" role="group" aria-label="Affichage">
            <button type="button" className="pm-icon-btn" aria-label="Afficher en tickets" aria-pressed={view === "tickets"} onClick={() => { setView("tickets"); clearSelection(); }}>
              <LayoutGrid aria-hidden="true" />
            </button>
            <button type="button" className="pm-icon-btn" aria-label="Afficher en tableau" aria-pressed={view === "table"} onClick={() => setView("table")}>
              <List aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      <div className="cp-status">
        {FILTERS.map((entry) => {
          const count = entry.id === "all" ? inBatch.length : counts[entry.id];
          // A state nobody is in is not offered, unless it is the one being looked at.
          if (count === 0 && entry.id !== "all" && filter !== entry.id) return null;
          return (
            <button key={entry.id} type="button" data-status={entry.id} aria-pressed={filter === entry.id} onClick={() => { setFilter(entry.id); clearSelection(); }}>
              {entry.label} <span>{count}</span>
            </button>
          );
        })}
        {kind === "lots" && batch ? (
          <span className="cp-status-end">
            <button type="button" onClick={() => { setBatch(""); clearSelection(); }}>
              <ChevronLeft aria-hidden="true" /> Tous les lots
            </button>
            <button type="button" onClick={() => printList(visible, splitBatch(batch).title)} disabled={visible.length === 0}>
              <Printer aria-hidden="true" /> Imprimer ce lot ({visible.length})
            </button>
          </span>
        ) : null}
      </div>

      {loading && coupons.length === 0 ? (
        <p className="ct-none ct-sheet" role="status">
          Chargement des codes promo…
        </p>
      ) : noCouponAtAll ? (
        <section className="ct-sheet cp-empty">
          <h2>{kind === "lots" ? "Aucun lot de codes pour l’instant" : "Aucun code promo pour l’instant"}</h2>
          <p>
            {kind === "lots"
              ? "Générez des centaines de codes uniques en une fois, pour une campagne e-mail, un partenaire ou des cartes cadeaux."
              : "Offrez une remise de bienvenue, une livraison gratuite dès un montant, ou un code réservé à vos meilleurs clients."}
          </p>
          <button type="button" className="br-new" onClick={() => goTo(kind === "lots" ? "/lot" : "/new")}>
            <span aria-hidden="true">
              <Plus />
            </span>
            {kind === "lots" ? "Générer un lot" : "Créer mon premier code"}
          </button>
        </section>
      ) : kind === "lots" && !batch ? (
        pads.length === 0 ? (
          <p className="ct-none ct-sheet" role="status">
            Aucun lot ne correspond à ces filtres.
          </p>
        ) : (
          <TicketWall>
              {pads.map((pad, index) => (
                <CouponTicket
                  key={pad.name}
                  stacked
                  index={index}
                  face={{ big: `×${String(pad.count)}`, unit: "", caption: "codes" }}
                  code={splitBatch(pad.name).title}
                  name={`${formatDiscount(pad.first)}${splitBatch(pad.name).day ? ` · généré le ${splitBatch(pad.name).day}` : ""}`}
                  conditions={[`${String(pad.active)} actif${pad.active > 1 ? "s" : ""}`, ...conditionsOf(pad.first)].slice(0, 5)}
                  status={pad.active > 0 ? "active" : "disabled"}
                  statusLabel={pad.active > 0 ? "En cours" : "Aucun actif"}
                  used={pad.used}
                  max={pad.capacity}
                  usageLabel={pad.used === 1 ? "utilisation au total" : "utilisations au total"}
                  validity={formatValidity(pad.first)}
                  tools={
                    <button
                      type="button"
                      className="pm-icon-btn"
                      aria-label={`Imprimer les ${String(pad.count)} codes du lot ${splitBatch(pad.name).title}`}
                      title="Imprimer le lot"
                      onClick={() => printList(coupons.filter((coupon) => coupon.batch === pad.name), splitBatch(pad.name).title)}
                    >
                      <Printer aria-hidden="true" />
                    </button>
                  }
                  onOpen={() => { setBatch(pad.name); clearSelection(); }}
                  openLabel={`Voir les ${String(pad.count)} codes du lot ${pad.name}`}
                />
              ))}
            </TicketWall>
        )
      ) : visible.length === 0 ? (
        <p className="ct-none ct-sheet" role="status">
          Aucun code ne correspond à ces filtres.
        </p>
      ) : kind === "single" && view === "tickets" ? (
        <TicketWall>
              {visible.map((coupon, index) => {
                const status = couponStatus(coupon, now);
                return (
                  <CouponTicket
                    key={coupon.id}
                    index={index}
                    face={ticketFace(coupon.discountType, coupon.discountValue)}
                    code={coupon.code}
                    name={coupon.name}
                    conditions={conditionsOf(coupon)}
                    status={status}
                    statusLabel={STATUS_LABELS[status]}
                    used={coupon.usedCount}
                    max={coupon.maxUses}
                    validity={formatValidity(coupon)}
                    onOpen={() => goTo(`/${encodeURIComponent(coupon.id)}`)}
                    openLabel={`Modifier le code ${coupon.code}`}
                    tools={
                      <>
                        <button type="button" className="pm-icon-btn" aria-label={`Copier le code ${coupon.code}`} title="Copier le code" onClick={() => void copy(coupon.code, "Code copié.")}>
                          <ClipboardCopy aria-hidden="true" />
                        </button>
                        {rowMenu(coupon)}
                      </>
                    }
                  />
                );
              })}
            </TicketWall>
      ) : (
        <section className="ct-sheet cp-table" aria-label="Codes">
          <div className="ct-top cp-row">
            <input type="checkbox" checked={allPicked} aria-label="Tout sélectionner" onChange={() => setPicked(allPicked ? new Set() : new Set(visible.map((coupon) => coupon.id)))} />
            <span>Code</span>
            <span>Remise et conditions</span>
            <span>Utilisation</span>
            <span>Statut et validité</span>
            <span />
          </div>
          <ul>
            {visible.map((coupon) => {
              const status = couponStatus(coupon, now);
              const conditions = conditionsOf(coupon);
              return (
                <li key={coupon.id} className={picked.has(coupon.id) ? "ct-row cp-row is-picked" : "ct-row cp-row"}>
                  <input type="checkbox" checked={picked.has(coupon.id)} aria-label={`Sélectionner ${coupon.code}`} onChange={() => togglePick(coupon.id)} />
                  <span>
                    <button type="button" className="cp-code" title="Copier le code" onClick={() => void copy(coupon.code, `Code ${coupon.code} copié.`)}>
                      {coupon.code}
                    </button>
                    {coupon.name ? <small>{coupon.name}</small> : null}
                    {kind === "lots" && coupon.batch ? <small>Lot : {splitBatch(coupon.batch).title}</small> : null}
                  </span>
                  <span>
                    <strong>{formatDiscount(coupon)}</strong>
                    <small>{conditions.length > 0 ? conditions.join(" · ") : "Sans condition"}</small>
                  </span>
                  <span>
                    {coupon.maxUses != null ? `${coupon.usedCount} / ${coupon.maxUses}` : `${coupon.usedCount} · illimité`}
                    {coupon.maxUses != null ? <progress value={Math.min(coupon.usedCount, coupon.maxUses)} max={coupon.maxUses || 1} aria-label="Utilisation" /> : null}
                  </span>
                  <span>
                    <em data-status={status}>{STATUS_LABELS[status]}</em>
                    <small>{formatValidity(coupon)}</small>
                  </span>
                  <span className="cp-actions">
                    <button type="button" className="pm-icon-btn" aria-label={`Modifier le code ${coupon.code}`} title="Modifier" onClick={() => goTo(`/${encodeURIComponent(coupon.id)}`)}>
                      <Pencil aria-hidden="true" />
                    </button>
                    {rowMenu(coupon)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {selectedCoupons.length > 0 ? (
        <div className="cp-bulk" role="region" aria-label="Actions sur la sélection">
          <span aria-live="polite">{selectedCoupons.length} sélectionné{selectedCoupons.length > 1 ? "s" : ""}</span>
          <button type="button" onClick={() => void setActive(selectedCoupons, true)}>Activer</button>
          <button type="button" onClick={() => void setActive(selectedCoupons, false)}>Désactiver</button>
          <button type="button" onClick={() => printList(selectedCoupons, "Codes promo")}>Imprimer</button>
          <button type="button" onClick={() => exportCsv(selectedCoupons)}>CSV</button>
          <button type="button" className="is-danger" onClick={() => setToDelete(selectedCoupons)}>Supprimer</button>
        </div>
      ) : null}

      {toDelete.length > 0 ? (
        <Modal
          title={toDelete.length > 1 ? `Supprimer ${toDelete.length} codes promo ?` : `Supprimer le code ${toDelete[0].code} ?`}
          className="br-xfer"
          busy={deleting}
          onClose={() => setToDelete([])}
          footer={
            <>
              <button type="button" className="pm-btn br-cancel" disabled={deleting} onClick={() => setToDelete([])}>Annuler</button>
              <button type="button" className="pm-btn is-destroy" disabled={deleting} onClick={() => void confirmDelete()}>
                {deleting ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                Supprimer
              </button>
            </>
          }
        >
          <p>Les clients ne pourront plus {toDelete.length > 1 ? "les" : "l’"} utiliser. Cette action est définitive.</p>
          <p>Les commandes déjà passées ne sont pas modifiées. Pour suspendre un code sans le perdre, désactivez-le.</p>
        </Modal>
      ) : null}
    </div>
  );
}
