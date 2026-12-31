"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowDownAZ, Check, GripVertical, ImagePlus, Loader2, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { MediaPickerDialog } from "@/components/admin/media-picker-dialog";
import {
  createAttribute,
  createTerm,
  deleteAttribute,
  deleteTerm,
  getAttributes,
  getTerms,
  reorderAttributes,
  updateAttribute,
  updateTerm,
  type Attribute,
  type AttributeTerm,
} from "@/lib/api/attributes";
import { pmFonts } from "../fonts";
import { Modal } from "../modal";
import "../products-table.css";
import "../marques/brands.css";
import "../categories/categories.css";
import "./attributs.css";

type AttributeForm = { id?: string; name: string; slug: string; description: string };
type TermForm = {
  id: string;
  name: string;
  slug: string;
  description: string;
  attributeId: string;
  swatchColor: string;
  swatchImage: string;
};
type ToDelete = { kind: "attribute"; item: Attribute } | { kind: "term"; item: AttributeTerm };

/** Values shown at once; some attributes have hundreds. */
const PAGE = 120;

const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const slugify = (value: string) =>
  plain(value).trim().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-");
const many = (count: number, word: string) => `${count.toLocaleString("fr-FR")} ${word}${count > 1 ? "s" : ""}`;
const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "fr", { numeric: true });
/** The description is required by the server: « - » stands for none. */
const described = (value: string) => (value === "-" ? "" : value);

/** « e11d1d » or « #E11D1D » becomes « #e11d1d »; anything else (a CSS colour name, rgb(...)) is kept as typed. */
function normalizeColorCode(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const hex = v.replace(/^#/, "");
  if (/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return `#${hex.toLowerCase()}`;
  return v;
}

/** Several values may be typed at once, separated by « ; » or new lines. */
const splitNames = (value: string) => [
  ...new Map(
    value
      .split(/[;\n]/)
      .map((name) => name.trim().replace(/\s+/g, " "))
      .filter(Boolean)
      .map((name) => [name.toLowerCase(), name]),
  ).values(),
];

export default function AdminProductAttributesPage() {
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [terms, setTerms] = useState<AttributeTerm[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [valueSearch, setValueSearch] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [newNames, setNewNames] = useState("");
  const [adding, setAdding] = useState(false);
  const [attributeForm, setAttributeForm] = useState<AttributeForm | null>(null);
  const [termForm, setTermForm] = useState<TermForm | null>(null);
  const [slugEdited, setSlugEdited] = useState(false);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<ToDelete | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmSort, setConfirmSort] = useState(false);
  // The attribute being dragged, and where it would land.
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null);
  /** Order saves run one after the other, so the last move always wins. */
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const latestSave = useRef(0);

  const loadData = async () => {
    try {
      const [response, termsData] = await Promise.all([getAttributes({ includeTerms: false, limit: 500 }), getTerms()]);
      setAttributes(response.data);
      setTerms(termsData);
      setLoadError(null);
    } catch (error) {
      setLoadError(messageOf(error, "Impossible de charger les attributs et leurs valeurs."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // After the effect itself, so that its state updates do not cascade from it.
    void Promise.resolve().then(loadData);
  }, []);

  const termsByAttribute = useMemo(() => {
    const map = new Map<string, AttributeTerm[]>();
    for (const term of [...terms].sort(byName)) {
      const list = map.get(term.attributeId);
      if (list) list.push(term);
      else map.set(term.attributeId, [term]);
    }
    return map;
  }, [terms]);

  const selected = attributes.find((item) => item.id === selectedId) ?? attributes[0];
  const values = (selected && termsByAttribute.get(selected.id)) || [];
  const foundValues = values.filter((term) => plain(term.name).includes(plain(valueSearch.trim())));
  const listed = attributes.filter((item) => plain(`${item.name} ${item.slug}`).includes(plain(search.trim())));
  // Moving rows of a filtered list would be ambiguous.
  const canMove = !search.trim();
  const typed = splitNames(newNames);

  const select = (id: string) => {
    setSelectedId(id);
    setValueSearch("");
    setNewNames("");
    setLimit(PAGE);
  };

  const saveOrder = (next: Attribute[]) => {
    setAttributes(next);
    const save = ++latestSave.current;
    saveQueue.current = saveQueue.current.then(async () => {
      try {
        await reorderAttributes(next.map((item) => item.id));
        if (save === latestSave.current) toast.success("Ordre enregistré.", { id: "attribute-order" });
      } catch (error) {
        toast.error(messageOf(error, "L’ordre n’a pas pu être enregistré."));
        await loadData();
      }
    });
  };

  const moveTo = (id: string, to: number) => {
    const from = attributes.findIndex((item) => item.id === id);
    if (from < 0 || to < 0 || to >= attributes.length || from === to) return;
    const next = [...attributes];
    next.splice(to, 0, ...next.splice(from, 1));
    saveOrder(next);
  };

  const dropAt = (x: number, y: number, id: string) => {
    const row = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-attribute]");
    const target = row?.dataset.attribute;
    if (!row || !target || target === id) return null;
    const box = row.getBoundingClientRect();
    return { id: target, after: y > box.top + box.height / 2 };
  };

  const endDrag = () => {
    setDrag(null);
    setDrop(null);
  };

  const finishDrag = () => {
    if (drag && drop) {
      const from = attributes.findIndex((item) => item.id === drag);
      let to = attributes.findIndex((item) => item.id === drop.id) + (drop.after ? 1 : 0);
      if (from < to) to -= 1;
      moveTo(drag, to);
    }
    endDrag();
  };

  const addValues = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || adding || typed.length === 0) return;
    const known = new Set(values.map((term) => term.name.toLowerCase()));
    const fresh = typed.filter((name) => !known.has(name.toLowerCase()));
    if (fresh.length === 0) {
      toast.warning(typed.length > 1 ? "Ces valeurs existent déjà." : `« ${typed[0]} » existe déjà.`);
      return;
    }
    setAdding(true);
    const failed: string[] = [];
    let reason = "";
    for (const name of fresh) {
      try {
        await createTerm({ name, slug: slugify(name) || `valeur-${Date.now()}`, description: "-", attributeId: selected.id });
      } catch (error) {
        failed.push(name);
        reason = messageOf(error, "La valeur n’a pas pu être créée.");
      }
    }
    // What could not be created stays in the field.
    setNewNames(failed.join(" ; "));
    if (fresh.length > failed.length) toast.success(`${many(fresh.length - failed.length, "valeur")} ajoutée${fresh.length - failed.length > 1 ? "s" : ""}.`);
    if (failed.length) toast.error(`${failed.join(", ")} : ${reason}`);
    await loadData();
    setAdding(false);
  };

  const openAttribute = (item?: Attribute) => {
    setAttributeForm(
      item ? { id: item.id, name: item.name, slug: item.slug, description: described(item.description) } : { name: "", slug: "", description: "" },
    );
    setSlugEdited(Boolean(item));
    setFormError(null);
  };

  const openTerm = (term: AttributeTerm) => {
    setTermForm({
      id: term.id,
      name: term.name,
      slug: term.slug,
      description: described(term.description),
      attributeId: term.attributeId,
      swatchColor: term.swatchColor ?? "",
      swatchImage: term.swatchImage ?? "",
    });
    setSlugEdited(true);
    setFormError(null);
  };

  const saveAttribute = async (event: FormEvent) => {
    event.preventDefault();
    if (!attributeForm || saving) return;
    if (!attributeForm.name.trim() || !attributeForm.slug.trim()) {
      setFormError("Le nom et l’identifiant sont obligatoires.");
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload = {
      name: attributeForm.name.trim(),
      slug: attributeForm.slug.trim(),
      description: attributeForm.description.trim() || "-",
    };
    try {
      if (attributeForm.id) {
        await updateAttribute(attributeForm.id, payload);
      } else {
        const created = await createAttribute(payload);
        select(created.id);
        setSearch("");
      }
      toast.success(`${payload.name} enregistré.`);
      setAttributeForm(null);
      await loadData();
    } catch (error) {
      setFormError(messageOf(error, "Impossible d’enregistrer l’attribut."));
    } finally {
      setSaving(false);
    }
  };

  const saveTerm = async (event: FormEvent) => {
    event.preventDefault();
    if (!termForm || saving) return;
    if (!termForm.name.trim() || !termForm.slug.trim()) {
      setFormError("Le nom et l’identifiant sont obligatoires.");
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload = {
      name: termForm.name.trim(),
      slug: termForm.slug.trim(),
      description: termForm.description.trim() || "-",
      attributeId: termForm.attributeId,
      swatchColor: normalizeColorCode(termForm.swatchColor),
      swatchImage: termForm.swatchImage.trim() || null,
    };
    try {
      await updateTerm(termForm.id, payload);
      toast.success(`${payload.name} enregistrée.`);
      setTermForm(null);
      await loadData();
    } catch (error) {
      setFormError(messageOf(error, "Impossible d’enregistrer la valeur."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!toDelete || deleting) return;
    setDeleting(true);
    try {
      if (toDelete.kind === "attribute") await deleteAttribute(toDelete.item.id);
      else await deleteTerm(toDelete.item.id);
      toast.success(`${toDelete.item.name} supprimé${toDelete.kind === "term" ? "e" : ""}.`);
      setAttributeForm(null);
      setTermForm(null);
      await loadData();
    } catch (error) {
      toast.error(messageOf(error, "Impossible de supprimer."));
    } finally {
      setDeleting(false);
      setToDelete(null);
    }
  };

  const changeTerm = (patch: Partial<TermForm>) => setTermForm((value) => (value ? { ...value, ...patch } : value));
  const changeAttribute = (patch: Partial<AttributeForm>) => setAttributeForm((value) => (value ? { ...value, ...patch } : value));

  const drawerFooter = (form: string, onClose: () => void, onDelete?: () => void, label = "Enregistrer") => (
    <>
      {onDelete ? (
        <button type="button" className="pm-btn is-danger br-foot-delete" disabled={saving} onClick={onDelete}>
          <Trash2 aria-hidden="true" />
          Supprimer
        </button>
      ) : null}
      <button type="button" className="pm-btn br-cancel" disabled={saving} onClick={onClose}>Annuler</button>
      <button type="submit" form={form} className="pm-btn br-save" disabled={saving}>
        {saving ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
        {label}
      </button>
    </>
  );

  return (
    <div className={`pm br at ${pmFonts}`}>
      <header className="br-head">
        <div>
          <h1>Attributs</h1>
          <p>{loading ? "Chargement…" : `${many(attributes.length, "attribut")} · ${many(terms.length, "valeur")}`}</p>
        </div>
        <button type="button" className="br-new" disabled={loading} onClick={() => openAttribute()}>
          <span aria-hidden="true">
            <Plus />
          </span>
          Nouvel attribut
        </button>
      </header>

      {loadError ? (
        <p className="pm-alert" role="alert">
          {loadError} <button type="button" className="ct-quiet" onClick={() => void loadData()}>Réessayer</button>
        </p>
      ) : null}

      <div className="at-layout">
        <aside className="ct-sheet at-list" aria-label="Attributs" aria-busy={loading}>
          <div className="at-tools">
            <label className="br-search">
              <span className="visually-hidden">Rechercher un attribut</span>
              <Search aria-hidden="true" />
              <input type="search" className="pm-input" placeholder="Rechercher un attribut" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <button type="button" className="pm-icon-btn" aria-label="Trier les attributs de A à Z" title="Trier de A à Z" disabled={!canMove || attributes.length < 2} onClick={() => setConfirmSort(true)}>
              <ArrowDownAZ aria-hidden="true" />
            </button>
          </div>
          <ol>
            {loading
              ? Array.from({ length: 8 }, (_, index) => <li key={index} className="ct-row is-skeleton" />)
              : listed.map((item) => {
                  const index = attributes.indexOf(item);
                  return (
                    <li
                      key={item.id}
                      data-attribute={item.id}
                      className={[
                        "ct-row at-row",
                        item.id === selected?.id && "is-picked",
                        drag === item.id && "is-dragged",
                        drop?.id === item.id && (drop.after ? "is-drop-after" : "is-drop-before"),
                      ].filter(Boolean).join(" ")}
                    >
                      {canMove ? (
                        <button
                          type="button"
                          className="ct-grip"
                          aria-label={`Déplacer ${item.name} (flèches haut et bas)`}
                          title="Glisser pour changer l’ordre"
                          onPointerDown={(event) => {
                            if (event.button !== 0) return;
                            event.preventDefault();
                            event.currentTarget.focus();
                            event.currentTarget.setPointerCapture(event.pointerId);
                            setDrag(item.id);
                          }}
                          onPointerMove={(event) => {
                            if (drag === item.id) setDrop(dropAt(event.clientX, event.clientY, drag));
                          }}
                          onPointerUp={finishDrag}
                          onPointerCancel={endDrag}
                          onKeyDown={(event) => {
                            if (event.key === "Escape") return endDrag();
                            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                            event.preventDefault();
                            moveTo(item.id, index + (event.key === "ArrowUp" ? -1 : 1));
                          }}
                        >
                          <GripVertical aria-hidden="true" />
                        </button>
                      ) : null}
                      <span className="at-rank">{index + 1}</span>
                      <button type="button" className="at-name" aria-current={item.id === selected?.id} onClick={() => select(item.id)}>
                        {item.name}
                      </button>
                      <span className="at-count">{termsByAttribute.get(item.id)?.length ?? 0}</span>
                    </li>
                  );
                })}
          </ol>
          {!loading && listed.length === 0 ? (
            <p className="ct-none" role="status">{attributes.length ? "Aucun attribut ne correspond." : "Aucun attribut pour l’instant."}</p>
          ) : null}
        </aside>

        {selected ? (
          <section className="ct-sheet at-values" aria-label={`Valeurs de ${selected.name}`}>
            <header>
              <div>
                <h2>{selected.name}</h2>
                <small>
                  {many(values.length, "valeur")} · /{selected.slug}
                </small>
              </div>
              <button type="button" className="ct-quiet" onClick={() => openAttribute(selected)}>
                <Pencil aria-hidden="true" /> Modifier
              </button>
              <button type="button" className="pm-icon-btn at-bin" aria-label={`Supprimer l’attribut ${selected.name}`} title="Supprimer l’attribut" onClick={() => setToDelete({ kind: "attribute", item: selected })}>
                <Trash2 aria-hidden="true" />
              </button>
            </header>

            <form className="at-add" onSubmit={addValues}>
              <input
                className="pm-input"
                aria-label={`Nouvelles valeurs de ${selected.name}`}
                placeholder="Nouvelle valeur (plusieurs : séparez par « ; »)"
                autoComplete="off"
                value={newNames}
                disabled={adding}
                onChange={(event) => setNewNames(event.target.value)}
                // Pasted lines become a list: a one-line field would otherwise glue them together.
                onPaste={(event) => {
                  const text = event.clipboardData.getData("text");
                  if (!text.includes("\n")) return;
                  event.preventDefault();
                  setNewNames((value) => splitNames(`${value};${text}`).join(" ; "));
                }}
              />
              <button type="submit" className="at-add-btn" disabled={adding || typed.length === 0}>
                {adding ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Plus aria-hidden="true" />}
                {typed.length > 1 ? `Ajouter ${typed.length}` : "Ajouter"}
              </button>
            </form>

            {values.length > 12 ? (
              <label className="br-search at-find">
                <span className="visually-hidden">Trouver une valeur</span>
                <Search aria-hidden="true" />
                <input
                  type="search"
                  className="pm-input"
                  placeholder={`Trouver parmi ${many(values.length, "valeur")}`}
                  value={valueSearch}
                  onChange={(event) => {
                    setValueSearch(event.target.value);
                    setLimit(PAGE);
                  }}
                />
              </label>
            ) : null}

            <ul className="at-chips">
              {foundValues.slice(0, limit).map((term) => (
                <li key={term.id}>
                  <button type="button" className="at-chip" onClick={() => openTerm(term)} title="Modifier">
                    {term.swatchImage || term.swatchColor ? (
                      <i
                        aria-hidden="true"
                        style={term.swatchImage ? { backgroundImage: `url("${term.swatchImage}")` } : { backgroundColor: term.swatchColor ?? undefined }}
                      />
                    ) : null}
                    {term.name}
                  </button>
                  <button type="button" className="at-x" aria-label={`Supprimer ${term.name}`} onClick={() => setToDelete({ kind: "term", item: term })}>
                    <X aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            {foundValues.length === 0 ? (
              <p className="ct-none" role="status">{values.length ? "Aucune valeur ne correspond." : "Aucune valeur : ajoutez la première ci-dessus."}</p>
            ) : null}
            {foundValues.length > limit ? (
              <button type="button" className="ct-quiet ct-more" onClick={() => setLimit((value) => value + PAGE)}>
                Afficher plus ({(foundValues.length - limit).toLocaleString("fr-FR")} restantes)
              </button>
            ) : null}
          </section>
        ) : null}
      </div>

      {attributeForm && !toDelete ? (
        <Modal
          title={attributeForm.id ? "Modifier l’attribut" : "Nouvel attribut"}
          className="br-drawer"
          busy={saving}
          onClose={() => setAttributeForm(null)}
          footer={drawerFooter(
            "attribute-form",
            () => setAttributeForm(null),
            attributeForm.id
              ? () => {
                  const item = attributes.find((entry) => entry.id === attributeForm.id);
                  if (item) setToDelete({ kind: "attribute", item });
                }
              : undefined,
            attributeForm.id ? "Enregistrer" : "Ajouter",
          )}
        >
          <form id="attribute-form" onSubmit={saveAttribute} noValidate>
            {formError ? <p className="pm-alert" role="alert">{formError}</p> : null}
            <div className="br-field">
              <label htmlFor="attribute-name">Nom</label>
              <input
                id="attribute-name"
                className="pm-input"
                autoComplete="off"
                autoFocus={!attributeForm.id}
                value={attributeForm.name}
                onChange={(event) => changeAttribute(slugEdited ? { name: event.target.value } : { name: event.target.value, slug: slugify(event.target.value) })}
              />
            </div>
            <div className="br-field">
              <label htmlFor="attribute-slug">Identifiant (URL)</label>
              <input
                id="attribute-slug"
                className="pm-input"
                autoComplete="off"
                value={attributeForm.slug}
                onChange={(event) => {
                  setSlugEdited(true);
                  changeAttribute({ slug: slugify(event.target.value) });
                }}
              />
            </div>
            <div className="br-field">
              <label htmlFor="attribute-description">
                Description <em>facultative</em>
              </label>
              <textarea id="attribute-description" className="pm-input" value={attributeForm.description} onChange={(event) => changeAttribute({ description: event.target.value })} />
            </div>
          </form>
        </Modal>
      ) : null}

      {termForm && !toDelete && !picking ? (
        <Modal
          title="Modifier la valeur"
          className="br-drawer"
          busy={saving}
          onClose={() => setTermForm(null)}
          footer={drawerFooter("term-form", () => setTermForm(null), () => {
            const item = terms.find((term) => term.id === termForm.id);
            if (item) setToDelete({ kind: "term", item });
          })}
        >
          <form id="term-form" onSubmit={saveTerm} noValidate>
            {formError ? <p className="pm-alert" role="alert">{formError}</p> : null}

            {/* The swatch as the shop's picker shows it. */}
            <div className="at-preview">
              <i
                aria-hidden="true"
                style={termForm.swatchImage ? { backgroundImage: `url("${termForm.swatchImage}")` } : { backgroundColor: normalizeColorCode(termForm.swatchColor) ?? undefined }}
              />
              <strong>{termForm.name.trim() || "Sans nom"}</strong>
            </div>

            <div className="br-field">
              <label htmlFor="term-name">Nom</label>
              <input id="term-name" className="pm-input" autoComplete="off" value={termForm.name} onChange={(event) => changeTerm({ name: event.target.value })} />
            </div>
            <div className="br-field">
              <label htmlFor="term-slug">Identifiant (URL)</label>
              <input id="term-slug" className="pm-input" autoComplete="off" value={termForm.slug} onChange={(event) => changeTerm({ slug: slugify(event.target.value) })} />
            </div>
            <div className="br-field">
              <label htmlFor="term-attribute">Attribut</label>
              <select id="term-attribute" className="pm-input" value={termForm.attributeId} onChange={(event) => changeTerm({ attributeId: event.target.value })}>
                {attributes.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </div>
            <div className="br-field">
              <label htmlFor="term-color">
                Couleur du nuancier <em>facultative</em>
              </label>
              <div className="at-color">
                <input
                  type="color"
                  aria-label="Choisir la couleur"
                  value={/^#[0-9a-f]{6}$/i.test(termForm.swatchColor) ? termForm.swatchColor : "#ffffff"}
                  onChange={(event) => changeTerm({ swatchColor: event.target.value })}
                />
                <input id="term-color" className="pm-input" placeholder="#1e40af ou blue" autoComplete="off" value={termForm.swatchColor} onChange={(event) => changeTerm({ swatchColor: event.target.value })} />
              </div>
            </div>
            <div className="br-field">
              <span className="br-field-title">Image du nuancier</span>
              <div className="br-logo">
                <button type="button" className="br-drop" onClick={() => setPicking(true)}>
                  <ImagePlus aria-hidden="true" />
                  <span>
                    <strong>{termForm.swatchImage ? "Changer l’image" : "Choisir une image"}</strong>
                    <small>Elle remplace la couleur</small>
                  </span>
                </button>
                {termForm.swatchImage ? (
                  <button type="button" className="pm-icon-btn" aria-label="Retirer l’image" onClick={() => changeTerm({ swatchImage: "" })}>
                    <X aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>
            <div className="br-field">
              <label htmlFor="term-description">
                Description <em>facultative</em>
              </label>
              <textarea id="term-description" className="pm-input" value={termForm.description} onChange={(event) => changeTerm({ description: event.target.value })} />
            </div>
          </form>
        </Modal>
      ) : null}

      {toDelete ? (
        <Modal
          title={`Supprimer ${toDelete.item.name} ?`}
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
          <p>
            {toDelete.kind === "attribute"
              ? `L’attribut et ses ${many(termsByAttribute.get(toDelete.item.id)?.length ?? 0, "valeur")} seront supprimés. Cette action est irréversible.`
              : "La valeur sera supprimée. Cette action est irréversible."}
          </p>
        </Modal>
      ) : null}

      {confirmSort ? (
        <Modal
          title="Trier les attributs de A à Z ?"
          className="br-xfer"
          onClose={() => setConfirmSort(false)}
          footer={
            <>
              <button type="button" className="pm-btn br-cancel" onClick={() => setConfirmSort(false)}>Annuler</button>
              <button
                type="button"
                className="pm-btn br-save"
                onClick={() => {
                  setConfirmSort(false);
                  saveOrder([...attributes].sort(byName));
                }}
              >
                Trier
              </button>
            </>
          }
        >
          <p>L’ordre actuel sera remplacé, sur la fiche produit, les filtres et le formulaire produit.</p>
        </Modal>
      ) : null}

      <MediaPickerDialog
        open={picking}
        selectedUrl={termForm?.swatchImage || null}
        onClose={() => setPicking(false)}
        onSelect={(item) => {
          changeTerm({ swatchImage: item.url });
          setPicking(false);
        }}
      />
    </div>
  );
}
