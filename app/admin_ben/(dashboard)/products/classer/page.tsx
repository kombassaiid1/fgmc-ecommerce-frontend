"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Check,
  ChevronsUpDown,
  GripVertical,
  LayoutGrid,
  List,
  Loader2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { Popover } from "radix-ui";
import { toast } from "sonner";

import { getCategories, type Category } from "@/lib/api/categories";
import { getCategoryOrder, saveCategoryOrder, type CategoryOrderItem } from "@/lib/api/products";
import { pmFonts } from "../fonts";
import { Modal } from "../modal";
import "../products-table.css";
import "../marques/brands.css";
import "../categories/categories.css";
import "./classer.css";

type Choice = { category: Category; depth: number; path: string };
type View = "list" | "grid";
/** An action that would throw away the unsaved order, waiting for a yes. */
type Pending = { kind: "open"; id: string } | { kind: "sync" } | null;

const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const many = (count: number, word: string) => `${count.toLocaleString("fr-FR")} ${word}${count > 1 ? "s" : ""}`;
const messageOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

function money(value: string) {
  const number = Number(value);
  return Number.isFinite(number)
    ? `${number.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
    : "—";
}

/** Every category in the shop's order, children after their parent, each with the path leading to it. */
function inTreeOrder(categories: Category[]): Choice[] {
  const byParent = new Map<string, Category[]>();
  for (const category of categories) {
    const key = category.parentCategoryId ?? "";
    byParent.set(key, [...(byParent.get(key) ?? []), category]);
  }
  const last = Number.MAX_SAFE_INTEGER;
  const seen = new Set<string>();
  const walk = (parent: string, depth: number, path: string): Choice[] =>
    [...(byParent.get(parent) ?? [])]
      .sort((a, b) => (a.position ?? last) - (b.position ?? last) || a.title.localeCompare(b.title, "fr"))
      .flatMap((category) => {
        if (seen.has(category.id)) return [];
        seen.add(category.id);
        return [
          { category, depth, path },
          ...walk(category.id, depth + 1, path ? `${path} › ${category.title}` : category.title),
        ];
      });
  return walk("", 0, "");
}

function Thumb({ image }: { image: string | null | undefined }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className="cl-thumb" aria-hidden="true">
      {image && broken !== image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" loading="lazy" draggable={false} onError={() => setBroken(image)} />
      ) : null}
    </span>
  );
}

function CategoryPicker({ choices, value, disabled, onChoose }: { choices: Choice[]; value: string; disabled: boolean; onChoose: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = choices.find((choice) => choice.category.id === value);
  const wanted = plain(query.trim());
  const results = wanted ? choices.filter((choice) => plain(`${choice.path} ${choice.category.title}`).includes(wanted)) : choices;

  const choose = (id: string) => {
    setOpen(false);
    setQuery("");
    onChoose(id);
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" className="cl-picker" disabled={disabled}>
          <span>
            <small>{current ? current.path || "Rayon principal" : "Catégorie à classer"}</small>
            <strong>{current ? current.category.title : "Choisir une catégorie"}</strong>
          </span>
          <ChevronsUpDown aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className={`pm cl-pop ${pmFonts}`} align="start" sideOffset={6}>
          <label className="br-search">
            <span className="visually-hidden">Rechercher une catégorie</span>
            <Search aria-hidden="true" />
            <input
              type="search"
              className="pm-input"
              placeholder="Rechercher une catégorie"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && results[0]) choose(results[0].category.id);
              }}
            />
          </label>
          <ul>
            {results.map(({ category, depth, path }) => (
              <li key={category.id}>
                <button
                  type="button"
                  aria-current={category.id === value}
                  style={{ paddingLeft: wanted ? 10 : 10 + depth * 16 }}
                  onClick={() => choose(category.id)}
                >
                  <span>
                    {category.title}
                    {wanted && path ? <small>{path}</small> : null}
                  </span>
                  <em>{(category._count?.products ?? 0).toLocaleString("fr-FR")}</em>
                </button>
              </li>
            ))}
          </ul>
          {results.length === 0 ? <p role="status">Aucune catégorie ne correspond.</p> : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export default function ClassProductsPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [original, setOriginal] = useState<CategoryOrderItem[]>([]);
  const [rows, setRows] = useState<CategoryOrderItem[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingRows, setLoadingRows] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<View>("list");
  const [pending, setPending] = useState<Pending>(null);
  // The product being dragged, and where it would land.
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null);
  const pointerY = useRef(0);
  // Only the category asked for last may fill the list.
  const request = useRef(0);

  useEffect(() => {
    let active = true;
    getCategories()
      .then((data) => {
        if (active) setCategories(data);
      })
      .catch((failure) => {
        if (active) setError(messageOf(failure, "Impossible de charger les catégories."));
      })
      .finally(() => {
        if (active) setLoadingCategories(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const choices = useMemo(() => inTreeOrder(categories), [categories]);

  // The order as it will be saved: a product's place in the list is its position.
  const moved = useMemo(() => {
    const before = new Map(original.map((row, index) => [row.id, index]));
    return new Set(rows.filter((row, index) => before.get(row.id) !== index).map((row) => row.id));
  }, [original, rows]);
  const orderChanged = moved.size > 0;
  // Saving also tidies positions that have gaps or were never set, even when the order was not changed.
  const needsSave = orderChanged || rows.some((row, index) => row.position !== index);
  const busy = saving || syncing || loadingRows;

  // Leaving or reloading the page with an unsaved order asks first.
  useEffect(() => {
    if (!orderChanged) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [orderChanged]);

  // Scrolls while a product is held near the top or bottom of the window; Escape lets go.
  useEffect(() => {
    if (!drag) return;
    let frame = 0;
    const scroll = () => {
      const y = pointerY.current;
      if (y < 90) window.scrollBy(0, -12);
      else if (y > window.innerHeight - 90) window.scrollBy(0, 12);
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrag(null);
        setDrop(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
    };
  }, [drag]);

  const load = async (id: string) => {
    const mine = ++request.current;
    setLoadingRows(true);
    setError(null);
    setDrafts({});
    try {
      const data = await getCategoryOrder(id);
      if (mine !== request.current) return;
      setOriginal(data.items);
      // Saved order first; products never ranked follow, in the order the server gave them.
      setRows(data.items);
    } catch (failure) {
      if (mine !== request.current) return;
      setError(messageOf(failure, "Impossible de charger les produits."));
      setOriginal([]);
      setRows([]);
    } finally {
      if (mine === request.current) setLoadingRows(false);
    }
  };

  const openCategory = (id: string) => {
    setPending(null);
    setCategoryId(id);
    setFilter("");
    setOriginal([]);
    setRows([]);
    void load(id);
  };

  const choose = (id: string) => {
    if (id === categoryId) return;
    if (orderChanged) setPending({ kind: "open", id });
    else openCategory(id);
  };

  const move = (from: number, to: number) => {
    const target = Math.max(0, Math.min(rows.length - 1, to));
    if (from < 0 || from === target) return;
    const next = [...rows];
    const [item] = next.splice(from, 1);
    next.splice(target, 0, item);
    setRows(next);
  };

  const commitPosition = (id: string, index: number) => {
    const draft = drafts[id];
    if (draft === undefined) return;
    setDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    if (/^\d+$/.test(draft.trim())) move(index, Number(draft) - 1);
  };

  const dropAt = (x: number, y: number, id: string) => {
    const item = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-product]");
    const target = item?.dataset.product;
    if (!item || !target || target === id) return null;
    const box = item.getBoundingClientRect();
    // Rows stack downwards; cards run from left to right.
    return { id: target, after: view === "list" ? y > box.top + box.height / 2 : x > box.left + box.width / 2 };
  };

  const endDrag = () => {
    setDrag(null);
    setDrop(null);
  };

  const finishDrag = () => {
    if (drag && drop) {
      const from = rows.findIndex((row) => row.id === drag);
      let to = rows.findIndex((row) => row.id === drop.id) + (drop.after ? 1 : 0);
      // The index it ends up at once it is taken out of the list.
      if (from < to) to -= 1;
      move(from, to);
    }
    endDrag();
  };

  const save = async () => {
    if (!categoryId || busy || !needsSave) return;
    setSaving(true);
    try {
      await saveCategoryOrder(categoryId, rows.map((row) => row.id));
      toast.success(`Ordre enregistré pour ${many(rows.length, "produit")}.`);
      await load(categoryId);
    } catch (failure) {
      toast.error(messageOf(failure, "L’ordre n’a pas pu être enregistré."));
    } finally {
      setSaving(false);
    }
  };

  const syncFromPrestaShop = async () => {
    setPending(null);
    if (!categoryId || syncing) return;
    setSyncing(true);
    setSyncProgress({ done: 0, total: 0 });
    let offset = 0;
    let updated = 0;
    try {
      for (;;) {
        const response = await fetch("/frontend-api/admin/prestashop-integration/products/sync-positions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ offset, limit: 100, categoryId }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Synchronisation impossible.");
        offset += data.processed;
        updated += data.updated;
        setSyncProgress({ done: offset, total: data.total });
        if (!data.hasMore || data.processed === 0) break;
      }
      toast.success(`Positions PrestaShop synchronisées : ${updated} produit(s) mis à jour sur ${offset}.`);
      await load(categoryId);
    } catch (failure) {
      toast.error(messageOf(failure, "Synchronisation impossible."));
    } finally {
      setSyncing(false);
    }
  };

  const wanted = plain(filter.trim());
  const shown = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => !wanted || plain(`${row.title} ${row.reference}`).includes(wanted));
  const offline = rows.filter((row) => row.status !== "PUBLIC").length;

  const itemClass = (base: string, id: string) =>
    [
      base,
      moved.has(id) && "is-moved",
      drag === id && "is-dragged",
      drop?.id === id && (drop.after ? "is-drop-after" : "is-drop-before"),
    ].filter(Boolean).join(" ");

  const grip = (row: CategoryOrderItem, index: number) => (
    <button
      type="button"
      className="ct-grip"
      disabled={busy}
      aria-label={`Déplacer ${row.title} (flèches)`}
      title="Glisser pour changer la position"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        pointerY.current = event.clientY;
        setDrag(row.id);
      }}
      onPointerMove={(event) => {
        if (drag !== row.id) return;
        pointerY.current = event.clientY;
        setDrop(dropAt(event.clientX, event.clientY, drag));
      }}
      onPointerUp={finishDrag}
      onPointerCancel={endDrag}
      onKeyDown={(event) => {
        const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        move(index, index + step);
      }}
    >
      <GripVertical aria-hidden="true" />
    </button>
  );

  const position = (row: CategoryOrderItem, index: number) => (
    <input
      className="cl-pos"
      inputMode="numeric"
      aria-label={`Position de ${row.title}`}
      value={drafts[row.id] ?? String(index + 1)}
      disabled={busy}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setDrafts((current) => ({ ...current, [row.id]: event.target.value }))}
      onBlur={() => commitPosition(row.id, index)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );

  const jumps = (row: CategoryOrderItem, index: number) => (
    <span className="cl-jumps">
      <button type="button" className="pm-icon-btn" aria-label={`Mettre ${row.title} en premier`} title="En premier" disabled={busy || index === 0} onClick={() => move(index, 0)}>
        <ArrowUpToLine aria-hidden="true" />
      </button>
      <button type="button" className="pm-icon-btn" aria-label={`Mettre ${row.title} en dernier`} title="En dernier" disabled={busy || index === rows.length - 1} onClick={() => move(index, rows.length - 1)}>
        <ArrowDownToLine aria-hidden="true" />
      </button>
    </span>
  );

  const name = (row: CategoryOrderItem) => (
    <Link className="cl-name" href={`/admin_ben/products/add_product?id=${row.id}`} title={row.title}>
      {row.title}
    </Link>
  );

  return (
    <div className={`pm br cl ${pmFonts}`}>
      <header className="br-head">
        <div>
          <h1>Classer les produits</h1>
          <p>L’ordre choisi ici est celui de la boutique.</p>
        </div>
        {categoryId ? (
          <button type="button" className="ct-quiet" disabled={busy} onClick={() => setPending({ kind: "sync" })}>
            <RefreshCw className={syncing ? "pm-spin" : undefined} aria-hidden="true" />
            {syncing && syncProgress.total > 0 ? `${syncProgress.done} / ${syncProgress.total}` : "Reprendre l’ordre PrestaShop"}
          </button>
        ) : null}
      </header>

      <div className="br-bar">
        <CategoryPicker choices={choices} value={categoryId} disabled={loadingCategories || saving || syncing} onChoose={choose} />
        {categoryId ? (
          <>
            <label className="br-search">
              <span className="visually-hidden">Trouver un produit</span>
              <Search aria-hidden="true" />
              <input type="search" className="pm-input" placeholder="Trouver un nom ou une référence" value={filter} onChange={(event) => setFilter(event.target.value)} />
              {filter ? (
                <button type="button" className="br-search-clear" aria-label="Effacer la recherche" onClick={() => setFilter("")}>
                  <X aria-hidden="true" />
                </button>
              ) : null}
            </label>
            <div className="br-filters cl-views" role="group" aria-label="Affichage">
              <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
                <List aria-hidden="true" /> Liste
              </button>
              <button type="button" aria-pressed={view === "grid"} onClick={() => setView("grid")}>
                <LayoutGrid aria-hidden="true" /> Vitrine
              </button>
            </div>
          </>
        ) : null}
      </div>

      {error ? <p className="pm-alert" role="alert">{error}</p> : null}

      {!categoryId ? (
        <section className="cl-start" aria-label="Rayons principaux">
          {loadingCategories ? <p role="status">Chargement…</p> : null}
          {choices.filter((choice) => choice.depth === 0).map(({ category }) => (
            <button key={category.id} type="button" onClick={() => choose(category.id)}>
              <strong>{category.title}</strong>
              <small>{many(category._count?.products ?? 0, "produit")}</small>
            </button>
          ))}
        </section>
      ) : loadingRows && rows.length === 0 ? (
        <section className="ct-sheet" aria-busy="true" aria-label="Chargement des produits">
          <ul>
            {Array.from({ length: 6 }, (_, index) => (
              <li key={index} className="ct-row is-skeleton" />
            ))}
          </ul>
        </section>
      ) : (
        <>
          <p className="cl-summary" aria-live="polite">
            {many(rows.length, "produit")}
            {offline > 0 ? ` · ${offline.toLocaleString("fr-FR")} hors ligne` : ""}
            {wanted ? ` · ${many(shown.length, "trouvé")}` : ""}
          </p>

          {shown.length === 0 ? (
            <p className="ct-none ct-sheet" role="status">
              {rows.length === 0 ? "Cette catégorie ne contient aucun produit." : "Aucun produit ne correspond."}
            </p>
          ) : view === "list" ? (
            <section className="ct-sheet" aria-label="Produits">
              <ul>
                {shown.map(({ row, index }) => (
                  <li key={row.id} data-product={row.id} className={itemClass("ct-row cl-row", row.id)}>
                    {grip(row, index)}
                    {position(row, index)}
                    <Thumb image={row.image} />
                    <span className="cl-what">
                      {name(row)}
                      <small>{row.reference || "Sans référence"}</small>
                    </span>
                    {row.status === "PUBLIC" ? null : <em className="cl-off">Hors ligne</em>}
                    <span className="cl-price">{money(row.price)}</span>
                    {jumps(row, index)}
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <ul className="cl-grid" aria-label="Produits">
              {shown.map(({ row, index }) => (
                <li key={row.id} data-product={row.id} className={itemClass("cl-card", row.id)}>
                  <div className="cl-card-top">
                    {grip(row, index)}
                    {position(row, index)}
                    {jumps(row, index)}
                  </div>
                  <Thumb image={row.image} />
                  {name(row)}
                  <span className="cl-price">
                    {money(row.price)}
                    {row.status === "PUBLIC" ? null : <em className="cl-off">Hors ligne</em>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {/* Stays in reach however far down the list you are. */}
      {categoryId && needsSave && !loadingRows && rows.length > 0 ? (
        <div className="cl-savebar" role="region" aria-label="Enregistrer l’ordre">
          <span aria-live="polite">
            {orderChanged ? many(moved.size, "position") + " à enregistrer" : "Positions à remettre en ordre"}
          </span>
          {orderChanged ? (
            <button type="button" className="cl-undo" disabled={busy} onClick={() => { setRows(original); setDrafts({}); }}>
              Annuler
            </button>
          ) : null}
          <button type="button" className="cl-save" disabled={busy} onClick={() => void save()}>
            {saving ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
            Enregistrer l’ordre
          </button>
        </div>
      ) : null}

      {pending ? (
        <Modal
          title={pending.kind === "sync" ? "Reprendre l’ordre de PrestaShop ?" : "Quitter sans enregistrer ?"}
          className="br-xfer"
          onClose={() => setPending(null)}
          footer={
            <>
              <button type="button" className="pm-btn br-cancel" onClick={() => setPending(null)}>Rester</button>
              <button type="button" className="pm-btn br-save" onClick={() => (pending.kind === "sync" ? void syncFromPrestaShop() : openCategory(pending.id))}>
                {pending.kind === "sync" ? "Synchroniser" : "Abandonner l’ordre"}
              </button>
            </>
          }
        >
          <p>
            {pending.kind === "sync"
              ? "L’ordre de PrestaShop remplacera celui de cette catégorie, y compris vos changements non enregistrés."
              : "Les changements d’ordre de cette catégorie seront perdus."}
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
