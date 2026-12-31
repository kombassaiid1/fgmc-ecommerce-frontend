"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Check,
  ChevronRight,
  ExternalLink,
  FolderPlus,
  GripVertical,
  ImagePlus,
  Loader2,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { MediaPickerDialog } from "@/components/admin/media-picker-dialog";
import { getAttributes, type Attribute } from "@/lib/api/attributes";
import {
  createCategory,
  deleteCategory,
  deleteSelectedCategories,
  getCategories,
  reorderCategories,
  updateCategory,
  type Category,
} from "@/lib/api/categories";
import { pmFonts } from "../fonts";
import { Modal } from "../modal";
import "../products-table.css";
import "../marques/brands.css";
import "./categories.css";

export const CATEGORIES_BASE_PATH = "/admin_ben/products/categories";

type CategoryForm = {
  id?: string;
  title: string;
  slug: string;
  description: string;
  image: string;
  parentCategoryId: string;
  showSubcategories: boolean;
  showStock: boolean;
  showSwatchFilter: boolean;
  swatchGroupAttributeId: string;
  swatchColorAttributeId: string;
};

const EMPTY_FORM: CategoryForm = {
  title: "",
  slug: "",
  description: "",
  image: "",
  parentCategoryId: "",
  showSubcategories: false,
  showStock: false,
  showSwatchFilter: false,
  swatchGroupAttributeId: "",
  swatchColorAttributeId: "",
};

type Filter = "all" | "noimage" | "empty";
type Tree = Map<string | null, Category[]>;

const isEmpty = (category: Category) => !category._count?.products && !category._count?.subcategories;
const FILTERS: { value: Filter; label: string; keeps: (category: Category) => boolean }[] = [
  { value: "all", label: "Toutes", keeps: () => true },
  { value: "noimage", label: "Sans image", keeps: (category) => !category.image },
  { value: "empty", label: "Vides", keeps: isEmpty },
];
/** Rows shown at once in the flat list of a search or a filter. */
const PAGE = 100;

const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const slugify = (value: string) =>
  plain(value).trim().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-");
const many = (count: number, word: string) => `${count.toLocaleString("fr-FR")} ${word}${count > 1 ? "s" : ""}`;
const messageOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);
const shopHref = (category: Category) => `/${encodeURIComponent(category.slug)}`;

/** Children by parent, in the shop's order. A category whose parent is gone counts as a root. */
function buildTree(categories: Category[]): Tree {
  const ids = new Set(categories.map((category) => category.id));
  const tree: Tree = new Map();
  for (const category of categories) {
    const parent = category.parentCategoryId && ids.has(category.parentCategoryId) ? category.parentCategoryId : null;
    const siblings = tree.get(parent);
    if (siblings) siblings.push(category);
    else tree.set(parent, [category]);
  }
  const last = Number.MAX_SAFE_INTEGER;
  tree.forEach((siblings) =>
    siblings.sort((a, b) => (a.position ?? last) - (b.position ?? last) || a.title.localeCompare(b.title, "fr")),
  );
  return tree;
}

/** Every category under `root` (the whole tree for null), parents before children. */
function descendants(tree: Tree, root: string | null, seen = new Set<string>()): Category[] {
  return (tree.get(root) ?? []).flatMap((category) => {
    if (seen.has(category.id)) return [];
    seen.add(category.id);
    return [category, ...descendants(tree, category.id, seen)];
  });
}

/** The category's ancestors, from the root down. */
function ancestors(byId: Map<string, Category>, id: string | null | undefined): Category[] {
  const path: Category[] = [];
  const seen = new Set<string>();
  let cursor = id ? byId.get(id)?.parentCategoryId : null;
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const parent = byId.get(cursor);
    if (!parent) break;
    path.unshift(parent);
    cursor = parent.parentCategoryId;
  }
  return path;
}

function Thumb({ image, title }: { image: string | null; title: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className="ct-thumb" aria-hidden="true">
      {image && broken !== image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" loading="lazy" onError={() => setBroken(image)} />
      ) : (
        title.trim().slice(0, 2).toUpperCase()
      )}
    </span>
  );
}

export default function CategoriesManager({ parentId }: { parentId?: string }) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // null = the editor is closed.
  const [form, setForm] = useState<CategoryForm | null>(null);
  const [slugEdited, setSlugEdited] = useState(false);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [toDelete, setToDelete] = useState<Category[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const [confirmSync, setConfirmSync] = useState(false);
  // The row being dragged, and where it would land.
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null);
  const pointerY = useRef(0);
  const ordering = useRef(false);

  useEffect(() => {
    let active = true;
    getCategories()
      .then((data) => {
        if (!active) return;
        setCategories(data);
        setLoadError(null);
      })
      .catch((error) => {
        if (active) setLoadError(messageOf(error, "Impossible de charger les catégories."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [version]);

  // Attributes offered by the « nuancier » setting of the editor.
  useEffect(() => {
    let active = true;
    getAttributes({ limit: 100 })
      .then((page) => {
        if (active) setAttributes(page.data);
      })
      .catch(() => {
        /* the setting just lists no attribute */
      });
    return () => {
      active = false;
    };
  }, []);

  const reload = () => setVersion((value) => value + 1);

  const byId = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const tree = useMemo(() => buildTree(categories), [categories]);
  const current = parentId ? byId.get(parentId) : undefined;
  const scope = useMemo(() => descendants(tree, parentId ?? null), [tree, parentId]);

  const query = plain(search.trim());
  // A search or a filter looks through every level and lists what it finds with its path.
  const flat = query !== "" || filter !== "all";
  const matches = useMemo(() => {
    if (!flat) return [];
    const { keeps } = FILTERS.find((option) => option.value === filter) ?? FILTERS[0];
    return scope.filter(
      (category) => keeps(category) && (!query || plain(`${category.title} ${category.slug}`).includes(query)),
    );
  }, [flat, filter, query, scope]);

  const rows = useMemo(() => {
    if (flat) return matches.slice(0, limit).map((category) => ({ category, depth: 0 }));
    const list: { category: Category; depth: number }[] = [];
    const walk = (parent: string | null, depth: number) => {
      for (const category of tree.get(parent) ?? []) {
        list.push({ category, depth });
        if (open.has(category.id) && depth < 12) walk(category.id, depth + 1);
      }
    };
    walk(parentId ?? null, 0);
    return list;
  }, [flat, matches, limit, tree, open, parentId]);

  // Each category's place among the categories sharing its parent, from 1.
  const places = useMemo(
    () => new Map([...tree.values()].flatMap((siblings) => siblings.map((category, index) => [category.id, index + 1] as const))),
    [tree],
  );

  const picked = categories.filter((category) => selected.has(category.id));
  const allPicked = rows.length > 0 && rows.every((row) => selected.has(row.category.id));

  const toggle = (set: ReadonlySet<string>, id: string) => {
    const next = new Set(set);
    if (!next.delete(id)) next.add(id);
    return next;
  };

  // Changing what is listed drops the selection: nothing out of sight gets deleted by surprise.
  const narrow = (nextSearch: string, nextFilter: Filter) => {
    setSearch(nextSearch);
    setFilter(nextFilter);
    setLimit(PAGE);
    setSelected(new Set());
  };

  const openEditor = (category?: Category, parent?: string) => {
    setForm(
      category
        ? {
            id: category.id,
            title: category.title,
            slug: category.slug,
            description: category.description ?? "",
            image: category.image ?? "",
            parentCategoryId: category.parentCategoryId ?? "",
            showSubcategories: Boolean(category.showSubcategories),
            showStock: Boolean(category.showStock),
            showSwatchFilter: Boolean(category.showSwatchFilter),
            swatchGroupAttributeId: category.swatchGroupAttributeId ?? "",
            swatchColorAttributeId: category.swatchColorAttributeId ?? "",
          }
        : { ...EMPTY_FORM, parentCategoryId: parent ?? parentId ?? "" },
    );
    setSlugEdited(Boolean(category));
    setFormError(null);
    setAttempted(false);
  };

  const change = (patch: Partial<CategoryForm>) => setForm((value) => (value ? { ...value, ...patch } : value));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form || saving) return;
    setAttempted(true);
    if (!form.title.trim() || !form.slug.trim()) return;
    setSaving(true);
    setFormError(null);
    const payload = {
      title: form.title.trim(),
      slug: form.slug.trim(),
      description: form.description.trim() || null,
      image: form.image.trim() || null,
      parentCategoryId: form.parentCategoryId || null,
      showSubcategories: form.showSubcategories,
      showStock: form.showStock,
      showSwatchFilter: form.showSwatchFilter,
      swatchGroupAttributeId: form.showSwatchFilter ? form.swatchGroupAttributeId || null : null,
      swatchColorAttributeId: form.showSwatchFilter ? form.swatchColorAttributeId || null : null,
    };
    try {
      if (form.id) await updateCategory(form.id, payload);
      else await createCategory(payload);
      toast.success(form.id ? `${payload.title} enregistrée.` : `${payload.title} ajoutée.`);
      // Shows where the category now is.
      if (payload.parentCategoryId) setOpen((value) => new Set(value).add(payload.parentCategoryId as string));
      setForm(null);
      reload();
    } catch (error) {
      setFormError(messageOf(error, "Impossible d’enregistrer la catégorie."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!toDelete || deleting) return;
    setDeleting(true);
    try {
      if (toDelete.length === 1) await deleteCategory(toDelete[0].id);
      else await deleteSelectedCategories(toDelete.map((category) => category.id));
      toast.success(toDelete.length === 1 ? `${toDelete[0].title} supprimée.` : `${many(toDelete.length, "catégorie")} supprimées.`);
      setSelected(new Set());
      setForm(null);
      reload();
    } catch (error) {
      toast.error(messageOf(error, "Impossible de supprimer."));
    } finally {
      setDeleting(false);
      setToDelete(null);
    }
  };

  const siblingsOf = (id: string) => {
    const parent = byId.get(id)?.parentCategoryId;
    return tree.get(parent && byId.has(parent) ? parent : null) ?? [];
  };

  // Shows the new order at once, then saves it.
  const reorder = async (parent: string | null, ids: string[]) => {
    if (ordering.current) return;
    ordering.current = true;
    const rank = new Map(ids.map((id, position) => [id, position]));
    setCategories((list) => list.map((category) => (rank.has(category.id) ? { ...category, position: rank.get(category.id) } : category)));
    try {
      await reorderCategories(parent, ids);
      toast.success("Ordre enregistré.", { id: "category-order" });
    } catch (error) {
      toast.error(messageOf(error, "Impossible d’enregistrer l’ordre."));
      reload();
    } finally {
      ordering.current = false;
    }
  };

  const moveTo = (id: string, index: number) => {
    const ids = siblingsOf(id).map((category) => category.id);
    const from = ids.indexOf(id);
    if (from < 0 || index < 0 || index >= ids.length || index === from) return;
    ids.splice(from, 1);
    ids.splice(index, 0, id);
    const parent = byId.get(id)?.parentCategoryId;
    void reorder(parent && byId.has(parent) ? parent : null, ids);
  };

  // A row can only land among its siblings; pointing inside a sibling's open branch means "after it".
  const dropAt = (x: number, y: number, id: string) => {
    const row = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-category]");
    const under = row?.dataset.category;
    if (!row || !under) return null;
    const siblings = new Set(siblingsOf(id).map((category) => category.id));
    const target = [under, ...ancestors(byId, under).map((category) => category.id).reverse()].find((item) => siblings.has(item));
    if (!target || target === id) return null;
    const box = row.getBoundingClientRect();
    return { id: target, after: target !== under || y > box.top + box.height / 2 };
  };

  const endDrag = () => {
    setDrag(null);
    setDrop(null);
  };

  const finishDrag = () => {
    if (drag && drop) {
      const ids = siblingsOf(drag).map((category) => category.id).filter((id) => id !== drag);
      const index = ids.indexOf(drop.id) + (drop.after ? 1 : 0);
      moveTo(drag, index);
    }
    endDrag();
  };

  // Scrolls the page while a row is held near the top or bottom of the window; Escape lets go.
  useEffect(() => {
    if (!drag) return;
    let frame = 0;
    const scroll = () => {
      const y = pointerY.current;
      if (y < 90) window.scrollBy(0, -10);
      else if (y > window.innerHeight - 90) window.scrollBy(0, 10);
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

  const syncPositions = async () => {
    setConfirmSync(false);
    setSyncing(true);
    try {
      const response = await fetch("/frontend-api/admin/prestashop-integration/categories/sync-positions", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Synchronisation impossible.");
      toast.success(`Positions synchronisées : ${data.updated} mise(s) à jour, ${data.unchanged} inchangée(s), ${data.notInStore} absente(s) de la boutique.`);
      reload();
    } catch (error) {
      toast.error(messageOf(error, "Synchronisation impossible."));
    } finally {
      setSyncing(false);
    }
  };

  const orphans = toDelete?.some((category) =>
    (tree.get(category.id) ?? []).some((child) => !toDelete.includes(child)),
  );
  const missingPage = Boolean(parentId) && !loading && !loadError && !current;

  return (
    <div className={`pm br ct ${pmFonts}`}>
      {parentId ? (
        <nav aria-label="Fil d’Ariane" className="ct-crumbs">
          <Link href={CATEGORIES_BASE_PATH}>Catégories</Link>
          {ancestors(byId, parentId).map((category) => (
            <span key={category.id}>
              <ChevronRight aria-hidden="true" />
              <Link href={`${CATEGORIES_BASE_PATH}/${category.id}`}>{category.title}</Link>
            </span>
          ))}
        </nav>
      ) : null}

      <header className="br-head">
        <div>
          <h1>{parentId ? current?.title ?? "Catégorie" : "Catégories"}</h1>
          <p>
            {loading
              ? "Chargement…"
              : `${many(tree.get(parentId ?? null)?.length ?? 0, parentId ? "sous-catégorie" : "rayon")} · ${many(scope.length, "catégorie")} au total`}
          </p>
        </div>
        <div className="ct-head-actions">
          <button type="button" className="ct-quiet" disabled={loading || syncing} onClick={() => setConfirmSync(true)}>
            <RefreshCw className={syncing ? "pm-spin" : undefined} aria-hidden="true" />
            Synchroniser l’ordre
          </button>
          {current ? (
            <button type="button" className="ct-quiet" onClick={() => openEditor(current)}>Modifier</button>
          ) : null}
          <button type="button" className="br-new" disabled={loading || missingPage} onClick={() => openEditor()}>
            <span aria-hidden="true">
              <Plus />
            </span>
            {parentId ? "Nouvelle sous-catégorie" : "Nouvelle catégorie"}
          </button>
        </div>
      </header>

      <div className="br-bar">
        <label className="br-search">
          <span className="visually-hidden">Rechercher une catégorie</span>
          <Search aria-hidden="true" />
          <input
            ref={searchInput}
            type="search"
            className="pm-input"
            placeholder="Rechercher à tous les niveaux"
            value={search}
            onChange={(event) => narrow(event.target.value, filter)}
          />
          {search ? (
            <button
              type="button"
              className="br-search-clear"
              aria-label="Effacer la recherche"
              onClick={() => {
                narrow("", filter);
                searchInput.current?.focus();
              }}
            >
              <X aria-hidden="true" />
            </button>
          ) : null}
        </label>
        <div className="br-filters" role="group" aria-label="Filtrer">
          {FILTERS.map((option) => (
            <button key={option.value} type="button" aria-pressed={filter === option.value} onClick={() => narrow(search, option.value)}>
              {option.label}
              <span>{scope.filter(option.keeps).length}</span>
            </button>
          ))}
        </div>
        {!flat && open.size > 0 ? (
          <button type="button" className="ct-quiet ct-fold" onClick={() => setOpen(new Set())}>Tout replier</button>
        ) : null}
      </div>

      {loadError ? (
        <p className="pm-alert" role="alert">
          {loadError} <button type="button" className="ct-quiet" onClick={reload}>Réessayer</button>
        </p>
      ) : null}

      <section className="ct-sheet" aria-label="Catégories" aria-busy={loading}>
        <div className="ct-top">
          {picked.length > 0 ? (
            <>
              <input type="checkbox" checked aria-label="Tout désélectionner" onChange={() => setSelected(new Set())} />
              <strong aria-live="polite">{many(picked.length, "sélectionnée")}</strong>
              <button type="button" className="ct-remove" onClick={() => setToDelete(picked)}>
                <Trash2 aria-hidden="true" />
                Supprimer
              </button>
            </>
          ) : (
            <>
              <input
                type="checkbox"
                checked={allPicked}
                disabled={rows.length === 0}
                aria-label="Tout sélectionner"
                onChange={() => setSelected(new Set(rows.map((row) => row.category.id)))}
              />
              <span>{flat ? many(matches.length, "résultat") : "Dans l’ordre de la boutique : glissez la poignée pour le changer"}</span>
              <span className="ct-col">Position</span>
              <span className="ct-col-count">Produits</span>
            </>
          )}
        </div>

        {loading ? (
          <ul>
            {Array.from({ length: 8 }, (_, index) => (
              <li key={index} className="ct-row is-skeleton" />
            ))}
          </ul>
        ) : (
          <ul>
            {rows.map(({ category, depth }) => {
              const children = tree.get(category.id)?.length ?? 0;
              const expanded = !flat && open.has(category.id);
              const path = flat ? ancestors(byId, category.id).map((parent) => parent.title).join(" › ") : "";
              return (
                <li
                  key={category.id}
                  data-category={category.id}
                  className={[
                    "ct-row",
                    selected.has(category.id) && "is-picked",
                    drag === category.id && "is-dragged",
                    drop?.id === category.id && (drop.after ? "is-drop-after" : "is-drop-before"),
                  ].filter(Boolean).join(" ")}
                  style={{ "--depth": depth } as React.CSSProperties}
                >
                  {flat ? null : (
                    <button
                      type="button"
                      className="ct-grip"
                      aria-label={`Déplacer ${category.title} (flèches haut et bas)`}
                      title="Glisser pour changer la position"
                      onPointerDown={(event) => {
                        if (event.button !== 0 || ordering.current) return;
                        event.preventDefault();
                        event.currentTarget.focus();
                        event.currentTarget.setPointerCapture(event.pointerId);
                        pointerY.current = event.clientY;
                        setDrag(category.id);
                      }}
                      onPointerMove={(event) => {
                        if (drag !== category.id) return;
                        pointerY.current = event.clientY;
                        setDrop(dropAt(event.clientX, event.clientY, drag));
                      }}
                      onPointerUp={finishDrag}
                      onPointerCancel={endDrag}
                      onKeyDown={(event) => {
                        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                        event.preventDefault();
                        const index = siblingsOf(category.id).findIndex((item) => item.id === category.id);
                        moveTo(category.id, index + (event.key === "ArrowUp" ? -1 : 1));
                      }}
                    >
                      <GripVertical aria-hidden="true" />
                    </button>
                  )}
                  <input
                    type="checkbox"
                    checked={selected.has(category.id)}
                    aria-label={`Sélectionner ${category.title}`}
                    onChange={() => setSelected((value) => toggle(value, category.id))}
                  />
                  <span className="ct-indent" aria-hidden="true" />
                  {children > 0 && !flat ? (
                    <button
                      type="button"
                      className="ct-twist"
                      aria-expanded={expanded}
                      aria-label={`${expanded ? "Replier" : "Déplier"} ${category.title}`}
                      onClick={() => setOpen((value) => toggle(value, category.id))}
                    >
                      <ChevronRight aria-hidden="true" />
                    </button>
                  ) : (
                    <span className="ct-twist" aria-hidden="true" />
                  )}
                  {/* A title opens its branch; a category with nothing under it opens in the editor. */}
                  {children > 0 ? (
                    <Link className="ct-name" href={`${CATEGORIES_BASE_PATH}/${category.id}`}>
                      <Thumb image={category.image} title={category.title} />
                      <span>
                        <strong>{category.title}</strong>
                        <small>
                          {path ||
                            (children > 0 ? many(children, "sous-catégorie") : `/${category.slug}`)}
                        </small>
                      </span>
                    </Link>
                  ) : (
                    <button type="button" className="ct-name" onClick={() => openEditor(category)}>
                      <Thumb image={category.image} title={category.title} />
                      <span>
                        <strong>{category.title}</strong>
                        <small>
                          {path ||
                            (children > 0 ? many(children, "sous-catégorie") : `/${category.slug}`)}
                        </small>
                      </span>
                    </button>
                  )}
                  <span className="ct-tags">
                    {category.showSubcategories ? <em title="La boutique montre ses sous-catégories">Vitrine</em> : null}
                    {category.showStock ? <em title="La boutique affiche le stock">Stock</em> : null}
                    {category.showSwatchFilter ? <em title="Filtre nuancier sur les produits">Nuancier</em> : null}
                  </span>
                  <span className="ct-actions">
                    <button type="button" className="pm-icon-btn" aria-label={`Modifier ${category.title}`} title="Modifier" onClick={() => openEditor(category)}>
                      <Pencil aria-hidden="true" />
                    </button>
                    <Link className="pm-icon-btn" href={`/admin_ben/products/add_product?categoryId=${encodeURIComponent(category.id)}`} aria-label={`Ajouter un produit dans ${category.title}`} title="Ajouter un produit">
                      <PackagePlus aria-hidden="true" />
                    </Link>
                    <button type="button" className="pm-icon-btn" aria-label={`Ajouter une sous-catégorie à ${category.title}`} title="Ajouter une sous-catégorie" onClick={() => openEditor(undefined, category.id)}>
                      <FolderPlus aria-hidden="true" />
                    </button>
                    <a className="pm-icon-btn" href={shopHref(category)} target="_blank" rel="noopener noreferrer" aria-label={`Voir ${category.title} dans la boutique (nouvel onglet)`} title="Voir dans la boutique">
                      <ExternalLink aria-hidden="true" />
                    </a>
                    <button type="button" className="pm-icon-btn ct-bin" aria-label={`Supprimer ${category.title}`} title="Supprimer" onClick={() => setToDelete([category])}>
                      <Trash2 aria-hidden="true" />
                    </button>
                  </span>
                  <span className="ct-place">
                    <span className="visually-hidden">Position </span>
                    {places.get(category.id)}
                  </span>
                  <span className={category._count?.products ? "ct-count" : "ct-count is-none"}>
                    {(category._count?.products ?? 0).toLocaleString("fr-FR")}
                    <span className="visually-hidden"> produits</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {!loading && !loadError && rows.length === 0 ? (
          <p className="ct-none" role="status">
            {missingPage ? "Catégorie introuvable." : flat ? "Aucune catégorie ne correspond." : "Aucune sous-catégorie pour l’instant."}
          </p>
        ) : null}
        {flat && matches.length > limit ? (
          <button type="button" className="ct-quiet ct-more" onClick={() => setLimit((value) => value + PAGE)}>
            Afficher plus ({(matches.length - limit).toLocaleString("fr-FR")} restantes)
          </button>
        ) : null}
      </section>

      {form && !picking && !toDelete ? (
        <CategoryDrawer
          form={form}
          category={form.id ? byId.get(form.id) : undefined}
          categories={categories}
          tree={tree}
          byId={byId}
          attributes={attributes}
          attempted={attempted}
          saving={saving}
          error={formError}
          onClose={() => setForm(null)}
          onDelete={(category) => setToDelete([category])}
          onSubmit={save}
          onPick={() => setPicking(true)}
          onTitle={(title) => change(slugEdited ? { title } : { title, slug: slugify(title) })}
          onSlug={(slug) => {
            setSlugEdited(true);
            change({ slug: slugify(slug) });
          }}
          onChange={change}
        />
      ) : null}

      {confirmSync ? (
        <Modal
          title="Reprendre l’ordre de PrestaShop ?"
          className="br-xfer"
          onClose={() => setConfirmSync(false)}
          footer={
            <>
              <button type="button" className="pm-btn br-cancel" onClick={() => setConfirmSync(false)}>Annuler</button>
              <button type="button" className="pm-btn br-save" onClick={() => void syncPositions()}>Synchroniser</button>
            </>
          }
        >
          <p>L’ordre de PrestaShop remplacera celui que vous avez défini ici.</p>
        </Modal>
      ) : null}

      {toDelete ? (
        <Modal
          title={toDelete.length === 1 ? `Supprimer ${toDelete[0].title} ?` : `Supprimer ${many(toDelete.length, "catégorie")} ?`}
          className="br-xfer"
          busy={deleting}
          onClose={() => setToDelete(null)}
          footer={
            <>
              <button type="button" className="pm-btn br-cancel" disabled={deleting} onClick={() => setToDelete(null)}>Annuler</button>
              <button type="button" className="pm-btn is-destroy" disabled={deleting} onClick={() => void remove()}>
                {deleting ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                Supprimer
              </button>
            </>
          }
        >
          {toDelete.length > 1 ? (
            <p>
              <strong>{toDelete.slice(0, 6).map((category) => category.title).join(", ")}</strong>
              {toDelete.length > 6 ? ` et ${toDelete.length - 6} autres` : ""}
            </p>
          ) : null}
          <p>Les produits sont conservés ; seul leur classement ici disparaît. Cette action est irréversible.</p>
          {orphans ? <p>Les sous-catégories non supprimées deviendront des rayons principaux.</p> : null}
        </Modal>
      ) : null}

      <MediaPickerDialog
        open={picking}
        selectedUrl={form?.image || null}
        onClose={() => setPicking(false)}
        onSelect={(item) => {
          change({ image: item.url });
          setPicking(false);
        }}
      />
    </div>
  );
}

function CategoryDrawer({
  form,
  category,
  categories,
  tree,
  byId,
  attributes,
  attempted,
  saving,
  error,
  onClose,
  onDelete,
  onSubmit,
  onPick,
  onTitle,
  onSlug,
  onChange,
}: {
  form: CategoryForm;
  /** The saved category being edited; absent for a new one. */
  category?: Category;
  categories: Category[];
  tree: Tree;
  byId: Map<string, Category>;
  attributes: Attribute[];
  attempted: boolean;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onDelete: (category: Category) => void;
  onSubmit: (event: FormEvent) => void;
  onPick: () => void;
  onTitle: (value: string) => void;
  onSlug: (value: string) => void;
  onChange: (patch: Partial<CategoryForm>) => void;
}) {
  const titleInput = useRef<HTMLInputElement>(null);
  const isNew = !form.id;
  useEffect(() => {
    if (isNew) titleInput.current?.focus();
  }, [isNew]);

  const missingTitle = attempted && !form.title.trim();
  const missingSlug = attempted && !form.slug.trim();
  const parent = byId.get(form.parentCategoryId);
  const path = parent ? [...ancestors(byId, parent.id), parent] : [];

  const toggles = [
    { key: "showSubcategories", label: "Montrer les sous-catégories", help: "La page de la boutique affiche ses sous-catégories au lieu des produits, jusqu’au dernier niveau." },
    { key: "showStock", label: "Afficher le stock", help: "Ses produits, et ceux des sous-catégories, indiquent la quantité en stock." },
    { key: "showSwatchFilter", label: "Filtre nuancier", help: "Sur une page produit, le client choisit un nuancier ou un coloris, puis la couleur." },
  ] as const;

  return (
    <Modal
      title={form.id ? "Modifier la catégorie" : "Nouvelle catégorie"}
      className="br-drawer"
      busy={saving}
      onClose={onClose}
      footer={
        <>
          {category ? (
            <button type="button" className="pm-btn is-danger br-foot-delete" disabled={saving} onClick={() => onDelete(category)}>
              <Trash2 aria-hidden="true" />
              Supprimer
            </button>
          ) : null}
          <button type="button" className="pm-btn br-cancel" disabled={saving} onClick={onClose}>Annuler</button>
          <button type="submit" form="category-form" className="pm-btn br-save" disabled={saving}>
            {saving ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
            {form.id ? "Enregistrer" : "Ajouter"}
          </button>
        </>
      }
    >
      <form id="category-form" onSubmit={onSubmit} noValidate>
        {error ? <p className="pm-alert" role="alert">{error}</p> : null}

        {/* The image doubles as the preview of the category. */}
        <div className="ct-cover">
          <button type="button" onClick={onPick} aria-label={form.image ? "Changer l’image" : "Choisir une image"}>
            {form.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form.image} alt="" />
            ) : (
              <span>
                <ImagePlus aria-hidden="true" />
                Choisir une image
              </span>
            )}
          </button>
          {form.image ? (
            <button type="button" className="pm-icon-btn" aria-label="Retirer l’image" onClick={() => onChange({ image: "" })}>
              <X aria-hidden="true" />
            </button>
          ) : null}
          <p>
            {path.map((item) => item.title).join(" › ") || "Rayon principal"}
            <strong>{form.title.trim() || "Sans nom"}</strong>
          </p>
        </div>

        <div className="br-field">
          <label htmlFor="category-title">Nom</label>
          <input id="category-title" ref={titleInput} className="pm-input" value={form.title} autoComplete="off" required aria-invalid={missingTitle} onChange={(event) => onTitle(event.target.value)} />
          {missingTitle ? <small className="br-error" role="alert">Donnez un nom à la catégorie.</small> : null}
        </div>

        <div className="br-field">
          <label htmlFor="category-slug">Adresse (slug)</label>
          <input id="category-slug" className="pm-input" value={form.slug} autoComplete="off" required aria-invalid={missingSlug} onChange={(event) => onSlug(event.target.value)} />
          <small className={missingSlug ? "br-error" : undefined}>
            {missingSlug ? "L’adresse est obligatoire." : "Remplie d’après le nom ; modifiable."}
          </small>
        </div>

        <ParentPicker
          value={form.parentCategoryId}
          label={parent ? parent.title : "Aucune (rayon principal)"}
          categories={categories}
          tree={tree}
          byId={byId}
          exclude={form.id}
          onChange={(parentCategoryId) => onChange({ parentCategoryId })}
        />

        <div className="br-field">
          <label htmlFor="category-description">
            Description <em>facultative</em>
          </label>
          <textarea id="category-description" className="pm-input" value={form.description} onChange={(event) => onChange({ description: event.target.value })} />
        </div>

        <fieldset className="ct-toggles">
          <legend>Sur la boutique</legend>
          {toggles.map((toggle) => (
            <div key={toggle.key}>
              <span id={`ct-${toggle.key}`}>
                <strong>{toggle.label}</strong>
                <small>{toggle.help}</small>
              </span>
              <button type="button" role="switch" className="pm-switch" aria-checked={form[toggle.key]} aria-labelledby={`ct-${toggle.key}`} onClick={() => onChange({ [toggle.key]: !form[toggle.key] })}>
                <span />
              </button>
            </div>
          ))}
        </fieldset>

        {form.showSwatchFilter
          ? (
              [
                { key: "swatchGroupAttributeId", label: "Attribut « par nuancier » (ex. Barrette)" },
                { key: "swatchColorAttributeId", label: "Attribut « par coloris » (ex. Coloris)" },
              ] as const
            ).map((field) => (
              <div key={field.key} className="br-field">
                <label htmlFor={field.key}>{field.label}</label>
                <select id={field.key} className="pm-input" value={form[field.key]} onChange={(event) => onChange({ [field.key]: event.target.value })}>
                  <option value="">Aucun</option>
                  {attributes.map((attribute) => (
                    <option key={attribute.id} value={attribute.id}>{attribute.name}</option>
                  ))}
                </select>
              </div>
            ))
          : null}
      </form>
    </Modal>
  );
}

/** Searches the parent among all categories; itself and its descendants are not offered. */
function ParentPicker({
  value,
  label,
  categories,
  tree,
  byId,
  exclude,
  onChange,
}: {
  value: string;
  label: string;
  categories: Category[];
  tree: Tree;
  byId: Map<string, Category>;
  exclude?: string;
  onChange: (id: string) => void;
}) {
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const options = useMemo(() => {
    const blocked = new Set(exclude ? [exclude, ...descendants(tree, exclude).map((item) => item.id)] : []);
    return descendants(tree, null)
      .filter((item) => !blocked.has(item.id))
      .map((item) => ({ id: item.id, title: item.title, path: ancestors(byId, item.id).map((parent) => parent.title).join(" › ") }));
  }, [tree, byId, exclude]);
  const results = searching ? options.filter((option) => plain(`${option.path} ${option.title}`).includes(plain(query.trim()))) : [];

  const choose = (id: string) => {
    onChange(id);
    setSearching(false);
    setQuery("");
  };

  return (
    <div className="br-field">
      <span className="br-field-title">Catégorie parente</span>
      {searching ? (
        <div className="br-combo">
          <label className="br-search">
            <span className="visually-hidden">Rechercher la catégorie parente</span>
            <Search aria-hidden="true" />
            <input
              autoFocus
              className="pm-input"
              placeholder={`Rechercher parmi ${many(categories.length, "catégorie")}`}
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  // Picks the first match instead of saving the category.
                  event.preventDefault();
                  if (results[0]) choose(results[0].id);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  setSearching(false);
                }
              }}
            />
          </label>
          <ul className="ct-parents">
            <li>
              <button type="button" aria-pressed={value === ""} onClick={() => choose("")}>Aucune (rayon principal)</button>
            </li>
            {results.slice(0, PAGE).map((option) => (
              <li key={option.id}>
                <button type="button" aria-pressed={option.id === value} onClick={() => choose(option.id)}>
                  {option.title}
                  {option.path ? <small>{option.path}</small> : null}
                </button>
              </li>
            ))}
          </ul>
          {results.length > PAGE ? <p className="br-combo-none">Précisez la recherche pour voir la suite.</p> : null}
        </div>
      ) : (
        <button type="button" className="pm-input ct-parent" onClick={() => setSearching(true)}>
          {label}
          <Search aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
