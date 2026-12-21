"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Badge,
  ButtonGroup,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  ActionList,
  Divider,
  Icon,
  IndexTable,
  InlineStack,
  Modal,
  Popover,
  ProgressBar,
  Select,
  Text,
  TextField,
  useIndexResourceState,
  type IndexTableProps,
} from "@shopify/polaris";
import { AppsIcon, PrintIcon, ChevronLeftIcon, ListBulletedIcon, ClipboardIcon, DeleteIcon, DuplicateIcon, EditIcon, HideIcon, ImportIcon, MenuHorizontalIcon, PlusIcon, SearchIcon, ViewIcon } from "@shopify/polaris-icons";

import { CouponKindTabs } from "@/components/admin/coupon-kind-tabs";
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

const BADGE_TONE: Record<CouponStatus, "success" | "info" | "critical" | "warning" | undefined> = {
  active: "success",
  scheduled: "info",
  expired: "critical",
  exhausted: "warning",
  disabled: undefined,
};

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
  /** The coupon whose "more actions" menu is open. */
  const [menuFor, setMenuFor] = useState<string | null>(null);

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

  const { selectedResources, allResourcesSelected, handleSelectionChange, clearSelection } = useIndexResourceState(visible, {
    resourceIDResolver: (coupon) => coupon.id,
  });
  const selectedCoupons = coupons.filter((coupon) => selectedResources.includes(coupon.id));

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

  const statusOptions = FILTERS.map((entry) => ({
    label: `${entry.label} (${entry.id === "all" ? inBatch.length : counts[entry.id]})`,
    value: entry.id,
  }));
  const batchOptions = [{ label: `Tous les lots (${kindCounts.lots})`, value: "" }, ...batches.map((entry) => ({ label: `${entry.name} · ${entry.size}`, value: entry.name }))];

  const promotedBulkActions: IndexTableProps["promotedBulkActions"] = [
    { content: "Activer", onAction: () => void setActive(selectedCoupons, true) },
    { content: "Désactiver", onAction: () => void setActive(selectedCoupons, false) },
    { content: "Imprimer", onAction: () => printList(selectedCoupons, "Codes promo") },
    { content: "Exporter en CSV", onAction: () => exportCsv(selectedCoupons) },
  ];
  // A section, because only the items of an action list can be marked destructive.
  const bulkActions: IndexTableProps["bulkActions"] = [
    { items: [{ content: "Supprimer", icon: DeleteIcon, destructive: true, onAction: () => setToDelete(selectedCoupons) }] },
  ];

  const duplicateOf = (coupon: Coupon) => {
    setMenuFor(null);
    goTo(`/new?from=${encodeURIComponent(coupon.id)}`);
  };

  /** The "more actions" menu of a coupon, in the table and on its ticket. */
  const rowMenu = (coupon: Coupon) => (
    <Popover
      active={menuFor === coupon.id}
      onClose={() => setMenuFor(null)}
      activator={
        <Button
          variant="tertiary"
          icon={MenuHorizontalIcon}
          accessibilityLabel={`Plus d’actions pour le code ${coupon.code}`}
          onClick={() => setMenuFor(menuFor === coupon.id ? null : coupon.id)}
        />
      }
    >
      <ActionList
        actionRole="menuitem"
        items={[
          { content: "Modifier", icon: EditIcon, onAction: () => { setMenuFor(null); goTo(`/${encodeURIComponent(coupon.id)}`); } },
          { content: "Copier le code", icon: ClipboardIcon, onAction: () => { setMenuFor(null); void copy(coupon.code, "Code copié."); } },
          { content: "Dupliquer", icon: DuplicateIcon, onAction: () => duplicateOf(coupon) },
          {
            content: coupon.isActive ? "Désactiver" : "Activer",
            icon: coupon.isActive ? HideIcon : ViewIcon,
            onAction: () => { setMenuFor(null); void setActive([coupon], !coupon.isActive); },
          },
          { content: "Supprimer", icon: DeleteIcon, destructive: true, onAction: () => { setMenuFor(null); setToDelete([coupon]); } },
        ]}
      />
    </Popover>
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
    <BlockStack gap="500">
      <Card>
        <InlineStack align="space-between" blockAlign="start" gap="300">
          <BlockStack gap="100">
            <Text as="h1" variant="headingLg">
              Codes promo
            </Text>
            <Text as="p" tone="subdued">
              Créez des remises, limitez-les à des produits ou des clients, et suivez ce qu’elles rapportent.
            </Text>
          </BlockStack>
          <InlineStack gap="200">
            <Button onClick={() => exportCsv(visible)} icon={ImportIcon} disabled={visible.length === 0}>
              Exporter
            </Button>
            <Button variant={kind === "lots" ? "primary" : undefined} icon={kind === "lots" ? PlusIcon : undefined} onClick={() => goTo("/lot")}>
              Générer en lot
            </Button>
            <Button variant={kind === "single" ? "primary" : undefined} icon={kind === "single" ? PlusIcon : undefined} onClick={() => goTo("/new")}>
              Nouveau code promo
            </Button>
          </InlineStack>
        </InlineStack>
      </Card>

      {error ? (
        <Banner tone="critical" title="Impossible de charger les codes promo" action={{ content: "Réessayer", onAction: () => void load() }}>
          <p>{error}</p>
        </Banner>
      ) : null}

      {lastBulk.length > 0 ? (
        <Banner tone="success" title={`${lastBulk.length} codes générés`} onDismiss={() => setLastBulk([])}>
          <BlockStack gap="200">
            <p>Copiez-les ou téléchargez-les maintenant pour les distribuer. Ils restent disponibles dans la liste.</p>
            <InlineStack gap="200">
              <Button onClick={() => void copy(lastBulk.map((coupon) => coupon.code).join("\n"), "Codes copiés.")}>Copier les codes</Button>
              <Button icon={PrintIcon} onClick={() => printList(lastBulk, splitBatch(lastBulk[0]?.batch ?? "Lot de codes promo").title)}>
                Imprimer les codes
              </Button>
              <Button onClick={() => exportCsv(lastBulk)}>Télécharger en CSV</Button>
            </InlineStack>
          </BlockStack>
        </Banner>
      ) : null}

      <FigureStrip
        figures={[
          { label: coupons.length > 0 ? `codes actifs sur ${String(coupons.length)}` : "codes actifs", value: loading ? "—" : String(activeEverywhere) },
          { label: "commandes passées avec un code", value: loading ? "—" : String(totals.uses) },
          { label: "de remises accordées", value: loading ? "—" : euros(totals.discount) },
          { label: "de chiffre d’affaires généré", value: loading ? "—" : euros(totals.revenue) },
        ]}
      />

      <Card padding="0">
        <CouponKindTabs
          label="Type de codes promo"
          tabs={KINDS.map((entry) => ({ id: entry.id, label: entry.label, count: kindCounts[entry.id] }))}
          selected={kind}
          onSelect={(id) => {
            setKind(id);
            setBatch("");
            setFilter("all");
            clearSelection();
          }}
        />
        <Divider />
        <Box padding="300">
          <InlineStack gap="300" blockAlign="end" wrap>
            <Box minWidth="220px">
              <TextField
                label="Rechercher"
                labelHidden
                placeholder="Code, nom ou note…"
                prefix={<Icon source={SearchIcon} />}
                value={search}
                onChange={setSearch}
                clearButton
                onClearButtonClick={() => setSearch("")}
                autoComplete="off"
              />
            </Box>
            {kind === "lots" && batches.length > 0 ? (
              <Box minWidth="240px">
                <Select
                  label="Lot"
                  labelInline
                  options={batchOptions}
                  value={batch}
                  onChange={(value) => {
                    setBatch(value);
                    clearSelection();
                  }}
                />
              </Box>
            ) : null}
            <Box minWidth="170px">
              <Select
                label="Statut"
                labelInline
                options={statusOptions}
                value={filter}
                onChange={(value) => {
                  setFilter(value as Filter);
                  clearSelection();
                }}
              />
            </Box>
            <Box minWidth="190px">
              <Select label="Trier par" labelInline options={SORTS} value={sort} onChange={(value) => setSort(value as Sort)} />
            </Box>
            {kind === "single" ? (
              <ButtonGroup variant="segmented">
                <Button pressed={view === "tickets"} icon={AppsIcon} accessibilityLabel="Afficher en tickets" onClick={() => setView("tickets")} />
                <Button pressed={view === "table"} icon={ListBulletedIcon} accessibilityLabel="Afficher en tableau" onClick={() => setView("table")} />
              </ButtonGroup>
            ) : null}
            {kind === "lots" && batch ? (
              <>
                <Button icon={ChevronLeftIcon} onClick={() => { setBatch(""); clearSelection(); }}>
                  Tous les lots
                </Button>
                <Button icon={PrintIcon} onClick={() => printList(visible, splitBatch(batch).title)} disabled={visible.length === 0}>
                  Imprimer ce lot ({String(visible.length)})
                </Button>
              </>
            ) : null}
          </InlineStack>
        </Box>

        {loading && coupons.length === 0 ? (
          <Box padding="800">
            <Text as="p" tone="subdued" alignment="center">
              Chargement des codes promo…
            </Text>
          </Box>
        ) : noCouponAtAll ? (
          <Box padding="800">
            <BlockStack gap="300" inlineAlign="center">
              <Text as="h2" variant="headingMd">
                {kind === "lots" ? "Aucun lot de codes pour l’instant" : "Aucun code promo pour l’instant"}
              </Text>
              <Text as="p" tone="subdued" alignment="center">
                {kind === "lots"
                  ? "Générez des centaines de codes uniques en une fois, par exemple pour une campagne e-mail, un partenaire ou des cartes cadeaux."
                  : "Offrez une remise de bienvenue, une livraison gratuite dès un montant, ou un code réservé à vos meilleurs clients."}
              </Text>
              {kind === "lots" ? (
                <Button variant="primary" onClick={() => goTo("/lot")}>
                  Générer un lot
                </Button>
              ) : (
                <Button variant="primary" icon={PlusIcon} onClick={() => goTo("/new")}>
                  Créer mon premier code promo
                </Button>
              )}
            </BlockStack>
          </Box>
        ) : kind === "lots" && !batch ? (
          pads.length === 0 ? (
            <Box padding="600">
              <Text as="p" tone="subdued" alignment="center">
                Aucun lot ne correspond à ces filtres.
              </Text>
            </Box>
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
                    <Button
                      variant="tertiary"
                      icon={PrintIcon}
                      accessibilityLabel={`Imprimer les ${String(pad.count)} codes du lot ${splitBatch(pad.name).title}`}
                      onClick={() => printList(coupons.filter((coupon) => coupon.batch === pad.name), splitBatch(pad.name).title)}
                    />
                  }
                  onOpen={() => { setBatch(pad.name); clearSelection(); }}
                  openLabel={`Voir les ${String(pad.count)} codes du lot ${pad.name}`}
                />
              ))}
            </TicketWall>
          )
        ) : kind === "single" && view === "tickets" ? (
          visible.length === 0 ? (
            <Box padding="600">
              <Text as="p" tone="subdued" alignment="center">
                Aucun code ne correspond à ces filtres.
              </Text>
            </Box>
          ) : (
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
                        <Button variant="tertiary" icon={ClipboardIcon} accessibilityLabel={`Copier le code ${coupon.code}`} onClick={() => void copy(coupon.code, "Code copié.")} />
                        {rowMenu(coupon)}
                      </>
                    }
                  />
                );
              })}
            </TicketWall>
          )
        ) : (
          <IndexTable
            selectable
            loading={loading}
            resourceName={{ singular: "code promo", plural: "codes promo" }}
            itemCount={visible.length}
            selectedItemsCount={allResourcesSelected ? "All" : selectedResources.length}
            onSelectionChange={handleSelectionChange}
            promotedBulkActions={promotedBulkActions}
            bulkActions={bulkActions}
            emptyState={
              <Box padding="400">
                <Text as="p" tone="subdued" alignment="center">
                  Aucun code ne correspond à ces filtres.
                </Text>
              </Box>
            }
            headings={[
              { title: "Code" },
              { title: "Remise et conditions" },
              { title: "Utilisation" },
              { title: "Statut et validité" },
              { title: "Actions", alignment: "end" },
            ]}
          >
            {visible.map((coupon, index) => {
              const status = couponStatus(coupon, now);
              const conditions = conditionsOf(coupon);
              return (
                <IndexTable.Row
                  id={coupon.id}
                  key={coupon.id}
                  position={index}
                  selected={selectedResources.includes(coupon.id)}
                  onClick={() => goTo(`/${encodeURIComponent(coupon.id)}`)}
                >
                  <IndexTable.Cell>
                    <BlockStack gap="050">
                      {/* A click on the code copies it; a click elsewhere on the row opens the editor. */}
                      <span onClick={(event) => event.stopPropagation()} style={{ alignSelf: "flex-start" }}>
                        <button
                          type="button"
                          title="Cliquer pour copier le code"
                          aria-label={`Copier le code ${coupon.code}`}
                          onClick={() => void copy(coupon.code, `Code ${coupon.code} copié.`)}
                          style={{ background: "none", border: 0, padding: 0, color: "inherit", fontSize: "inherit", cursor: "copy", fontFamily: "var(--p-font-family-mono)", fontWeight: 600, borderBottom: "1px dashed var(--p-color-border)" }}
                        >
                          {coupon.code}
                        </button>
                      </span>
                      {coupon.name ? (
                        <Text as="span" tone="subdued" variant="bodySm">
                          {coupon.name}
                        </Text>
                      ) : null}
                      {kind === "lots" && coupon.batch ? (
                        <Text as="span" tone="subdued" variant="bodyXs">
                          Lot : {coupon.batch}
                        </Text>
                      ) : null}
                    </BlockStack>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <BlockStack gap="050">
                      <Text as="span" fontWeight="medium">
                        {formatDiscount(coupon)}
                      </Text>
                      <div style={{ maxWidth: 240, whiteSpace: "normal" }}>
                        <Text as="span" tone="subdued" variant="bodySm">
                          {conditions.length > 0 ? conditions.join(" · ") : "Sans condition"}
                        </Text>
                      </div>
                    </BlockStack>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <Box minWidth="110px">
                      <BlockStack gap="100">
                        <Text as="span">{coupon.maxUses != null ? `${String(coupon.usedCount)} / ${String(coupon.maxUses)}` : `${String(coupon.usedCount)} · illimité`}</Text>
                        {coupon.maxUses != null ? (
                          <ProgressBar
                            progress={Math.min(100, (coupon.usedCount / coupon.maxUses) * 100)}
                            size="small"
                            tone={coupon.usedCount >= coupon.maxUses ? "critical" : "primary"}
                          />
                        ) : null}
                      </BlockStack>
                    </Box>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <BlockStack gap="100" inlineAlign="start">
                      <Badge tone={BADGE_TONE[status]}>{STATUS_LABELS[status]}</Badge>
                      <Text as="span" tone="subdued" variant="bodySm">
                        {formatValidity(coupon)}
                      </Text>
                    </BlockStack>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    {/* The row opens the editor on click: the buttons must not. */}
                    <div onClick={(event) => event.stopPropagation()}>
                      <InlineStack gap="100" align="end" blockAlign="center" wrap={false}>
                        <Button icon={EditIcon} accessibilityLabel={`Modifier le code ${coupon.code}`} onClick={() => goTo(`/${encodeURIComponent(coupon.id)}`)} />
                        {rowMenu(coupon)}
                      </InlineStack>
                    </div>
                  </IndexTable.Cell>
                </IndexTable.Row>
              );
            })}
          </IndexTable>
        )}
      </Card>


      <Modal
        open={toDelete.length > 0}
        onClose={() => (deleting ? undefined : setToDelete([]))}
        title={toDelete.length > 1 ? `Supprimer ${String(toDelete.length)} codes promo ?` : `Supprimer le code ${toDelete[0]?.code ?? ""} ?`}
        primaryAction={{ content: "Supprimer", destructive: true, onAction: () => void confirmDelete(), loading: deleting }}
        secondaryActions={[{ content: "Annuler", onAction: () => setToDelete([]), disabled: deleting }]}
      >
        <Modal.Section>
          <BlockStack gap="200">
            <Text as="p">Les clients ne pourront plus l’utiliser. Cette action est définitive.</Text>
            <Text as="p" tone="subdued">
              Les commandes déjà passées avec {toDelete.length > 1 ? "ces codes" : "ce code"} ne sont pas modifiées. Pour suspendre un code sans le perdre, désactivez-le.
            </Text>
          </BlockStack>
        </Modal.Section>
      </Modal>
    </BlockStack>
  );
}
