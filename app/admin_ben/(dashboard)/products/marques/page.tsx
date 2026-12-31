"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowDownAZ, ArrowDownWideNarrow, ArrowRight, ArrowRightLeft, Check, ChevronDown, ExternalLink, ImagePlus, Loader2, Plus, Search, Trash2, X } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { toast } from "sonner";

import { MediaPickerDialog } from "@/components/admin/media-picker-dialog";
import { createBrand, deleteBrand, getBrands, transferBrandProducts, updateBrand, type Brand } from "@/lib/api/brands";
import { pmFonts } from "../fonts";
import { Modal } from "../modal";
import "../products-table.css";
import "./brands.css";

type BrandForm = { id?: string; title: string; slug: string; description: string; image: string };
type Filter = "all" | "used" | "unused" | "nologo";

const EMPTY_FORM: BrandForm = { title: "", slug: "", description: "", image: "" };
const SORTS = [
  { value: "name", label: "De A à Z", icon: ArrowDownAZ },
  { value: "products", label: "Le plus de produits", icon: ArrowDownWideNarrow },
] as const;
const LETTERS = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const FILTERS: { value: Filter; label: string; keeps: (brand: Brand) => boolean }[] = [
  { value: "all", label: "Toutes", keeps: () => true },
  { value: "used", label: "Avec produits", keeps: (brand) => (brand._count?.products ?? 0) > 0 },
  { value: "unused", label: "Sans produits", keeps: (brand) => (brand._count?.products ?? 0) === 0 },
  { value: "nologo", label: "Sans logo", keeps: (brand) => !brand.image },
];

const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const slugify = (value: string) =>
  plain(value).trim().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-");
const productCount = (brand: Brand) => brand._count?.products ?? 0;
const initialOf = (brand: Brand) => {
  const letter = plain(brand.title.trim()).charAt(0).toUpperCase();
  return /[A-Z]/.test(letter) ? letter : "#";
};
const countLabel = (count: number) => (count === 0 ? "Aucun produit" : `${count.toLocaleString("fr-FR")} produit${count > 1 ? "s" : ""}`);
/** The brand's page in the shop. */
const shopHref = (brand: Brand) => `/b/${encodeURIComponent(brand.slug)}`;
const messageOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

/** The woven label: the logo, or the name when there is none (or it no longer loads). */
function Label({ image, title }: { image: string; title: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className="br-label">
      {image && broken !== image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" loading="lazy" onError={() => setBroken(image)} />
      ) : (
        <span className="br-woven">{title || "Votre marque"}</span>
      )}
      <svg className="br-stitch" aria-hidden="true">
        <rect rx="5" />
      </svg>
    </span>
  );
}

export default function AdminProductBrandsPage() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [letter, setLetter] = useState<string | null>(null);
  const [sort, setSort] = useState<"name" | "products">("name");
  // null = the editor is closed.
  const [form, setForm] = useState<BrandForm | null>(null);
  const [slugEdited, setSlugEdited] = useState(false);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Missing fields are only pointed out once a save has been tried.
  const [attempted, setAttempted] = useState(false);
  const [toDelete, setToDelete] = useState<Brand | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [transferFrom, setTransferFrom] = useState<Brand | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      // Page by page, so that no brand is left out however many there are.
      const all: Brand[] = [];
      for (let page = 1; ; page += 1) {
        const response = await getBrands({ page, limit: 200 });
        all.push(...response.data);
        if (!response.meta.hasNextPage) return all;
      }
    };
    load()
      .then((all) => {
        if (!active) return;
        setBrands(all);
        setLoadError(null);
      })
      .catch((error) => {
        if (active) setLoadError(messageOf(error, "Impossible de charger les marques."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [version]);

  const reload = () => setVersion((value) => value + 1);

  // Search and filter first: the ruler only offers letters that would show something.
  const matching = useMemo(() => {
    const query = plain(search.trim());
    const { keeps } = FILTERS.find((option) => option.value === filter) ?? FILTERS[0];
    return brands.filter(
      (brand) =>
        (!query || plain(`${brand.title} ${brand.slug} ${brand.description}`).includes(query)) &&
        keeps(brand),
    );
  }, [brands, search, filter]);
  const letters = useMemo(() => new Set(matching.map(initialOf)), [matching]);
  const shown = useMemo(
    () =>
      matching
        .filter((brand) => !letter || initialOf(brand) === letter)
        .sort((a, b) => (sort === "products" ? productCount(b) - productCount(a) : 0) || a.title.localeCompare(b.title, "fr")),
    [matching, letter, sort],
  );
  const currentSort = SORTS.find((option) => option.value === sort) ?? SORTS[0];
  const withoutLogo = brands.filter((brand) => !brand.image).length;

  const openEditor = (brand?: Brand) => {
    setForm(
      brand
        ? { id: brand.id, title: brand.title, slug: brand.slug, description: brand.description === "-" ? "" : brand.description, image: brand.image }
        : EMPTY_FORM,
    );
    setSlugEdited(Boolean(brand));
    setFormError(null);
    setAttempted(false);
  };

  const change = (patch: Partial<BrandForm>) => {
    setForm((current) => (current ? { ...current, ...patch } : current));
    setFormError(null);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form || saving) return;
    setAttempted(true);
    if (!form.title.trim() || !form.slug.trim() || !form.image.trim()) return;

    setSaving(true);
    const payload = {
      title: form.title.trim(),
      slug: form.slug.trim(),
      description: form.description.trim() || "-",
      image: form.image.trim(),
    };
    try {
      if (form.id) await updateBrand(form.id, payload);
      else await createBrand(payload);
      toast.success(form.id ? "Marque enregistrée." : "Marque ajoutée.");
      setForm(null);
      reload();
    } catch (error) {
      setFormError(messageOf(error, "Impossible d’enregistrer la marque."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteBrand(toDelete.id);
      toast.success(`Marque « ${toDelete.title} » supprimée.`);
      reload();
    } catch (error) {
      toast.error(messageOf(error, "Impossible de supprimer la marque."));
    } finally {
      setDeleting(false);
      setToDelete(null);
    }
  };

  const startTransfer = (brand: Brand) => {
    setForm(null);
    setToDelete(null);
    setTransferFrom(brand);
  };

  const clearAll = () => {
    setSearch("");
    setFilter("all");
    setLetter(null);
  };

  return (
    <div className={`pm br ${pmFonts}`}>
      <header className="br-head">
        <div>
          <h1>Marques</h1>
          <p role="status">
            {loading
              ? "Chargement…"
              : `${brands.length} marque${brands.length > 1 ? "s" : ""}${withoutLogo ? `, dont ${withoutLogo} sans logo` : ""}`}
          </p>
        </div>
        <button type="button" className="br-new" onClick={() => openEditor()}>
          <span aria-hidden="true">
            <Plus />
          </span>
          Nouvelle marque
        </button>
      </header>

      <div className="br-bar">
        <label className="br-search">
          <span className="visually-hidden">Rechercher une marque</span>
          <Search aria-hidden="true" />
          <input
            ref={searchInput}
            type="search"
            className="pm-input"
            placeholder="Rechercher une marque"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setLetter(null);
            }}
          />
          {search ? (
            <button
              type="button"
              className="br-search-clear"
              aria-label="Effacer la recherche"
              onClick={() => {
                setSearch("");
                searchInput.current?.focus();
              }}
            >
              <X aria-hidden="true" />
            </button>
          ) : null}
        </label>
        <div className="br-filters" role="group" aria-label="Filtrer les marques">
          {FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filter === option.value}
              onClick={() => {
                setFilter(option.value);
                setLetter(null);
              }}
            >
              {option.label}
              {loading ? null : <span>{brands.filter(option.keeps).length}</span>}
            </button>
          ))}
        </div>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button type="button" className="br-sort" aria-label={`Trier : ${currentSort.label}`}>
              <currentSort.icon aria-hidden="true" />
              {currentSort.label}
              <ChevronDown className="br-sort-chevron" aria-hidden="true" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className={`pm pm-menu br-sort-menu ${pmFonts}`} align="end" sideOffset={6}>
              <DropdownMenu.RadioGroup value={sort} onValueChange={(value) => setSort(value as typeof sort)}>
                {SORTS.map((option) => (
                  <DropdownMenu.RadioItem key={option.value} value={option.value}>
                    <option.icon aria-hidden="true" />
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
      </div>

      <div className="br-ruler" role="group" aria-label="Filtrer par initiale">
        {LETTERS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={letter === value}
            disabled={!letters.has(value) && letter !== value}
            onClick={() => setLetter(letter === value ? null : value)}
          >
            {value}
          </button>
        ))}
      </div>

      {loadError ? (
        <div className="br-empty" role="alert">
          <p>{loadError}</p>
          <button type="button" className="pm-btn" onClick={reload}>Réessayer</button>
        </div>
      ) : loading ? (
        <ul className="br-grid" aria-hidden="true">
          {Array.from({ length: 12 }, (_, index) => <li key={index} className="br-card is-skeleton" />)}
        </ul>
      ) : shown.length === 0 ? (
        <div className="br-empty">
          <p>{brands.length ? "Aucune marque ne correspond." : "Aucune marque pour le moment."}</p>
          {brands.length ? <button type="button" className="pm-btn" onClick={clearAll}>Voir toutes les marques</button> : null}
        </div>
      ) : (
        <ul className="br-grid">
          {shown.map((brand) => (
            <li key={brand.id} className="br-card">
              <button type="button" className="br-open" aria-label={`Modifier ${brand.title}, ${countLabel(productCount(brand))}`} onClick={() => openEditor(brand)}>
                <Label image={brand.image} title={brand.title} />
                <span className="br-name" title={brand.title}>{brand.title}</span>
                <span className="br-meta">{countLabel(productCount(brand))}</span>
              </button>
              <a className="pm-icon-btn br-visit" href={shopHref(brand)} target="_blank" rel="noopener noreferrer" aria-label={`Voir ${brand.title} dans la boutique (nouvel onglet)`} title="Voir dans la boutique">
                <ExternalLink aria-hidden="true" />
              </a>
              <button type="button" className="pm-icon-btn br-delete" aria-label={`Supprimer ${brand.title}`} onClick={() => setToDelete(brand)}>
                <Trash2 aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* The editor steps aside while the media library is open: a native dialog would stay above it. */}
      {form && !picking ? (
          <BrandDrawer
            form={form}
            brand={brands.find((brand) => brand.id === form.id)}
            attempted={attempted}
            onTransfer={startTransfer}
            onDelete={(brand) => {
              setForm(null);
              setToDelete(brand);
            }}
            saving={saving}
            error={formError}
            onClose={() => setForm(null)}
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

      <MediaPickerDialog
        open={picking}
        selectedUrl={form?.image || null}
        imagesOnly
        onClose={() => setPicking(false)}
        onSelect={(item) => {
          change({ image: item.url });
          setPicking(false);
        }}
      />

      {transferFrom ? (
        <TransferDialog
          source={transferFrom}
          brands={brands}
          onClose={() => setTransferFrom(null)}
          onDone={() => {
            setTransferFrom(null);
            reload();
          }}
        />
      ) : null}

      {toDelete ? (
        <Modal
          title={`Supprimer « ${toDelete.title} » ?`}
          busy={deleting}
          onClose={() => setToDelete(null)}
          footer={
            <>
              <button type="button" className="pm-btn" disabled={deleting} onClick={() => setToDelete(null)}>Annuler</button>
              {productCount(toDelete) > 0 ? (
                <button type="button" className="pm-btn is-primary" onClick={() => startTransfer(toDelete)}>
                  <ArrowRightLeft aria-hidden="true" />
                  Transférer les produits
                </button>
              ) : (
                <button type="button" className="pm-btn is-destroy" disabled={deleting} onClick={() => void remove()}>
                  {deleting ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                  Supprimer
                </button>
              )}
            </>
          }
        >
          <p>
            {productCount(toDelete) > 0
              ? `${countLabel(productCount(toDelete))} ${productCount(toDelete) > 1 ? "utilisent" : "utilise"} cette marque. Transférez-les vers une autre marque avant de la supprimer.`
              : "Cette action est irréversible."}
          </p>
        </Modal>
      ) : null}
    </div>
  );
}

/** The brand on a garment tag, hung by a red thread and lit by the colours of its own logo. */
function HangTag({ image, title, note }: { image: string; title: string; note: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const logo = image && broken !== image ? image : null;
  return (
    <div className="br-stage" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {logo ? <img className="br-glow" src={logo} alt="" /> : null}
      {/* Keyed by the logo, so that a new one swings into place. */}
      <div key={logo ?? "none"} className="br-hang">
        <svg className="br-thread" viewBox="0 0 40 52">
          <path d="M20 0 C 6 16, 8 36, 20 50 C 32 36, 34 16, 20 0" />
        </svg>
        <div className="br-tag">
          <div className="br-tag-card">
            <span className="br-eyelet" />
            <span className="br-tag-logo">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt="" onError={() => setBroken(image)} />
              ) : (
                <span className="br-woven">{title || "Votre marque"}</span>
              )}
            </span>
            <span className="br-tag-text">
              <strong>{title || "Nouvelle marque"}</strong>
              {note}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function BrandDrawer({
  form,
  brand,
  attempted,
  saving,
  error,
  onClose,
  onDelete,
  onTransfer,
  onSubmit,
  onPick,
  onTitle,
  onSlug,
  onChange,
}: {
  form: BrandForm;
  /** The saved brand being edited; absent for a new one. */
  brand?: Brand;
  attempted: boolean;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onDelete: (brand: Brand) => void;
  onTransfer: (brand: Brand) => void;
  onSubmit: (event: FormEvent) => void;
  onPick: () => void;
  onTitle: (value: string) => void;
  onSlug: (value: string) => void;
  onChange: (patch: Partial<BrandForm>) => void;
}) {
  const titleInput = useRef<HTMLInputElement>(null);
  // A new brand starts at its name. Runs after the dialog has opened.
  const isNew = !form.id;
  useEffect(() => {
    if (isNew) titleInput.current?.focus();
  }, [isNew]);

  const missing = {
    title: attempted && !form.title.trim(),
    slug: attempted && !form.slug.trim(),
    image: attempted && !form.image.trim(),
  };

  return (
    <Modal
      title={form.id ? "Modifier la marque" : "Nouvelle marque"}
      className="br-drawer"
      busy={saving}
      onClose={onClose}
      footer={
        <>
          {brand ? (
            <button type="button" className="pm-btn is-danger br-foot-delete" disabled={saving} onClick={() => onDelete(brand)}>
              <Trash2 aria-hidden="true" />
              Supprimer
            </button>
          ) : null}
          <button type="button" className="pm-btn br-cancel" disabled={saving} onClick={onClose}>Annuler</button>
          <button type="submit" form="brand-form" className="pm-btn br-save" disabled={saving}>
            {saving ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
            {form.id ? "Enregistrer" : "Ajouter la marque"}
          </button>
        </>
      }
    >
      <HangTag image={form.image} title={form.title.trim()} note={brand ? countLabel(productCount(brand)) : "Nouvelle venue"} />
      <form id="brand-form" onSubmit={onSubmit} noValidate>
        {brand ? (
          // The saved address, not the one being typed.
          <a className="br-transfer" href={shopHref(brand)} target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden="true" />
            <span>
              <strong>Voir dans la boutique</strong>
              <small>Ses produits en ligne, dans un nouvel onglet</small>
            </span>
          </a>
        ) : null}
        {brand && productCount(brand) > 0 ? (
          <button type="button" className="br-transfer" disabled={saving} onClick={() => onTransfer(brand)}>
            <ArrowRightLeft aria-hidden="true" />
            <span>
              <strong>Transférer les produits</strong>
              <small>Donner {countLabel(productCount(brand))} à une autre marque</small>
            </span>
          </button>
        ) : null}
        {error ? <p className="pm-alert" role="alert">{error}</p> : null}

        <div className="br-field">
          <label htmlFor="brand-title">Nom de la marque</label>
          <input
            id="brand-title"
            ref={titleInput}
            className="pm-input"
            value={form.title}
            autoComplete="off"
            required
            aria-invalid={missing.title}
            aria-describedby={missing.title ? "brand-title-error" : undefined}
            onChange={(event) => onTitle(event.target.value)}
          />
          {missing.title ? <small id="brand-title-error" className="br-error" role="alert">Donnez un nom à la marque.</small> : null}
        </div>

        <div className="br-field">
          <label htmlFor="brand-slug">Adresse (slug)</label>
          <input
            id="brand-slug"
            className="pm-input"
            value={form.slug}
            autoComplete="off"
            required
            aria-invalid={missing.slug}
            aria-describedby="brand-slug-help"
            onChange={(event) => onSlug(event.target.value)}
          />
          <small id="brand-slug-help" className={missing.slug ? "br-error" : undefined}>
            {missing.slug ? "L’adresse est obligatoire." : "Remplie d’après le nom ; modifiable."}
          </small>
        </div>

        <div className="br-field">
          <span className="br-field-title">Logo</span>
          <div className="br-logo">
            <button type="button" className={missing.image ? "br-drop is-invalid" : "br-drop"} onClick={onPick}>
              {form.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={form.image} alt="" />
              ) : (
                <ImagePlus aria-hidden="true" />
              )}
              <span>
                <strong>{form.image ? "Changer le logo" : "Choisir un logo"}</strong>
                <small>Depuis la médiathèque</small>
              </span>
            </button>
            {form.image ? (
              <button type="button" className="pm-icon-btn" aria-label="Retirer le logo" onClick={() => onChange({ image: "" })}>
                <X aria-hidden="true" />
              </button>
            ) : null}
          </div>
          {missing.image ? <small className="br-error" role="alert">Le logo est obligatoire.</small> : null}
        </div>

        <div className="br-field">
          <label htmlFor="brand-description">
            Description <em>facultative</em>
          </label>
          <textarea
            id="brand-description"
            className="pm-input"
            placeholder="Quelques mots sur la marque"
            value={form.description}
            onChange={(event) => onChange({ description: event.target.value })}
          />
        </div>
      </form>
    </Modal>
  );
}

/** Picks, by searching, the brand that receives the products of another. */
function TransferDialog({ source, brands, onClose, onDone }: { source: Brand; brands: Brand[]; onClose: () => void; onDone: () => void }) {
  const [query, setQuery] = useState("");
  const [targetId, setTargetId] = useState("");
  // The option the arrow keys are on.
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const targets = useMemo(
    () => brands.filter((brand) => brand.id !== source.id).sort((a, b) => a.title.localeCompare(b.title, "fr")),
    [brands, source.id],
  );
  const results = targets.filter((brand) => plain(brand.title).includes(plain(query.trim())));
  const target = targets.find((brand) => brand.id === targetId);
  const count = productCount(source);

  useEffect(() => {
    input.current?.focus();
  }, []);

  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const onKeys = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => Math.max(0, Math.min(results.length - 1, current + step)));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (results[active]) setTargetId(results[active].id);
    } else if (event.key === "Escape" && query) {
      // The first Escape empties the search; the next one closes the window.
      event.preventDefault();
      setQuery("");
      setActive(0);
    }
  };

  const transfer = async () => {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      const { moved, kept } = await transferBrandProducts(source.id, target.id);
      toast.success(`${moved.toLocaleString("fr-FR")} produit${moved > 1 ? "s" : ""} transféré${moved > 1 ? "s" : ""} vers ${target.title}.`);
      if (kept > 0) {
        toast.warning(`${countLabel(kept)} resté${kept > 1 ? "s" : ""} chez ${source.title} : ${target.title} a déjà le même SKU.`, { duration: 10000 });
      }
      onDone();
    } catch (failure) {
      setError(messageOf(failure, "Impossible de transférer les produits."));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Transférer les produits"
      className="br-xfer"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="pm-btn br-cancel" disabled={busy} onClick={onClose}>Annuler</button>
          <button type="button" className="pm-btn br-save" disabled={!target || busy} onClick={() => void transfer()}>
            {busy ? <Loader2 className="pm-spin" aria-hidden="true" /> : <ArrowRightLeft aria-hidden="true" />}
            {target ? `Transférer ${countLabel(count)}` : "Transférer"}
          </button>
        </>
      }
    >
      {error ? <p className="pm-alert" role="alert">{error}</p> : null}

      <div className="br-route">
        <figure>
          <Label image={source.image} title={source.title} />
          <figcaption>
            <strong>{source.title}</strong>
            {countLabel(count)}
          </figcaption>
        </figure>
        <span className={target ? "br-route-way is-set" : "br-route-way"} aria-hidden="true">
          <ArrowRight />
        </span>
        <figure className={target ? undefined : "is-empty"}>
          {target ? <Label image={target.image} title={target.title} /> : <span className="br-label">?</span>}
          <figcaption aria-live="polite">
            <strong>{target ? target.title : "Destination"}</strong>
            {target ? `${countLabel(productCount(target) + count)} après` : "à choisir"}
          </figcaption>
        </figure>
      </div>

      <div className="br-combo">
        <label className="br-search">
          <span className="visually-hidden">Marque de destination</span>
          <Search aria-hidden="true" />
          <input
            ref={input}
            className="pm-input"
            role="combobox"
            aria-expanded="true"
            aria-controls="br-targets"
            aria-activedescendant={results[active] ? `br-target-${results[active].id}` : undefined}
            autoComplete="off"
            placeholder="Rechercher la marque de destination"
            value={query}
            disabled={busy}
            onKeyDown={onKeys}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
          />
        </label>
        <ul id="br-targets" ref={list} role="listbox" aria-label="Marques">
          {results.map((brand, index) => (
            <li
              key={brand.id}
              id={`br-target-${brand.id}`}
              role="option"
              aria-selected={brand.id === targetId}
              className={index === active ? "is-active" : undefined}
              onMouseEnter={() => setActive(index)}
              // Keeps the focus in the search field.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (!busy) setTargetId(brand.id);
              }}
            >
              <span className="br-combo-logo">
                {brand.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={brand.image} alt="" loading="lazy" onError={(event) => (event.currentTarget.style.visibility = "hidden")} />
                ) : (
                  brand.title.slice(0, 2)
                )}
              </span>
              <span className="br-combo-name">{brand.title}</span>
              <small>{productCount(brand)}</small>
              <Check aria-hidden="true" />
            </li>
          ))}
        </ul>
        {results.length === 0 ? <p className="br-combo-none" role="status">Aucune marque ne correspond.</p> : null}
      </div>

      {target ? (
        <p className="br-note">
          La marque {source.title} restera, sans produit. Le transfert ne s’annule pas.
        </p>
      ) : null}
    </Modal>
  );
}
