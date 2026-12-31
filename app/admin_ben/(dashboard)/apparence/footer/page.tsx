"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Check, ChevronLeft, Copyright, ImagePlus, Link2, Loader2, Megaphone, Palette, Plus, Store, Trash2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { MediaPickerDialog } from "@/components/admin/media-picker-dialog";
import { FooterView } from "@/components/footer/footer-view";
import { getImageUrl } from "@/lib/api";
import { type FooterConfig, type FooterGroup, type FooterLink, type FooterSite, DEFAULT_FOOTER, EMPTY_SITE, toFooterSite } from "@/lib/footer";
import { pmFonts } from "../../products/fonts";
import "../../products/products-table.css";
import "../../products/marques/brands.css";
import "../../products/categories/categories.css";
import "./footer-admin.css";

const MAX_GROUPS = 4;
const MAX_LINKS = 8;
const MAX_LEGAL = 6;

type SectionId = "style" | "marque" | "liens" | "bandeau" | "bas";

const SECTIONS: Array<{ id: SectionId; label: string; icon: LucideIcon; description: string }> = [
  { id: "style", label: "Style", icon: Palette, description: "Les couleurs, et les détails d’atelier qui donnent son caractère au pied de page." },
  { id: "marque", label: "Marque", icon: Store, description: "Logo, accroche et grand nom. Coordonnées et réseaux viennent des informations de la boutique." },
  { id: "liens", label: "Colonnes de liens", icon: Link2, description: "Jusqu’à quatre colonnes de liens, pour aider vos clients à trouver leur chemin." },
  { id: "bandeau", label: "Bandeau d’appel", icon: Megaphone, description: "Un message et un bouton, tout en haut du pied de page, pour demander un devis ou un contact." },
  { id: "bas", label: "Bas de page", icon: Copyright, description: "Mention de copyright et liens légaux." },
];

/** Ready-made colour sets. */
const PRESETS: Array<{ name: string; backgroundColor: string; textColor: string; accentColor: string }> = [
  { name: "Atelier", backgroundColor: "#0b1f4d", textColor: "#ffffff", accentColor: "#e2232d" },
  { name: "Craie", backgroundColor: "#e8eef7", textColor: "#0b1f4d", accentColor: "#d3202b" },
  { name: "Charbon", backgroundColor: "#14161a", textColor: "#ffffff", accentColor: "#ff4a55" },
  { name: "Bobine", backgroundColor: "#0f3d2e", textColor: "#ffffff", accentColor: "#f5b83d" },
];

const HEX = /^#[0-9a-fA-F]{6}$/;
const linkOk = (url: string) => (url.startsWith("/") && !url.startsWith("//")) || /^(https?:\/\/|mailto:|tel:)\S+$/i.test(url);

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(Array.isArray(data.message) ? data.message.join(" ") : data.message || "Action impossible.");
  return data as T;
}

/** Rows to drop on save: a link with neither label nor address. */
const withoutEmpty = (links: FooterLink[]) => links.filter((link) => link.label.trim() !== "" || link.url.trim() !== "");

export default function FooterSettingsPage() {
  const [saved, setSaved] = useState<FooterConfig | null>(null);
  const [form, setForm] = useState<FooterConfig | null>(null);
  const [site, setSite] = useState<FooterSite>(EMPTY_SITE);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [active, setActive] = useState<SectionId>("style");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");

  useEffect(() => {
    call<FooterConfig>("/frontend-api/admin/footer")
      .then((config) => {
        const initial = { ...DEFAULT_FOOTER, ...config };
        setSaved(initial);
        setForm(initial);
      })
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "Impossible de charger le pied de page."));
    // The shop details only feed the preview; the footer works without them.
    call<Record<string, unknown>>("/frontend-api/admin/site-settings").then((settings) => setSite(toFooterSite(settings))).catch(() => undefined);
  }, []);

  const dirty = useMemo(() => Boolean(form && saved && JSON.stringify(form) !== JSON.stringify(saved)), [form, saved]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!form || !saved) {
    return (
      <div className={`pm ${pmFonts}`}>
        {error ? (
          <p className="pm-alert" role="alert">
            Pied de page indisponible : {error}
          </p>
        ) : (
          <p role="status">Chargement du pied de page…</p>
        )}
      </div>
    );
  }

  const patch = (changes: Partial<FooterConfig>) => setForm((current) => (current ? { ...current, ...changes } : current));
  /** Shows what is wrong and opens the section where it is. */
  const fail = (section: SectionId, message: string) => {
    setActive(section);
    setError(message);
  };

  async function save() {
    if (!form) return;
    setError(null);
    const groups: FooterGroup[] = [];
    for (const group of form.groups) {
      const links = withoutEmpty(group.links);
      if (!group.title.trim() && links.length === 0) continue;
      if (!group.title.trim()) return fail("liens", "Donnez un titre à chaque colonne de liens.");
      for (const link of links) {
        if (!link.label.trim() || !link.url.trim()) return fail("liens", `Colonne « ${group.title} » : chaque lien a besoin d’un texte et d’une adresse.`);
        if (!linkOk(link.url.trim())) return fail("liens", `Colonne « ${group.title} » : l’adresse « ${link.url} » est invalide. Commencez par / ou https://.`);
      }
      groups.push({ title: group.title.trim(), links: links.map((link) => ({ ...link, label: link.label.trim(), url: link.url.trim() })) });
    }
    const legalLinks = withoutEmpty(form.legalLinks);
    for (const link of legalLinks) {
      if (!link.label.trim() || !link.url.trim() || !linkOk(link.url.trim())) return fail("bas", "Liens légaux : chaque lien a besoin d’un texte et d’une adresse valide (commençant par / ou https://).");
    }
    if (form.cta.enabled && form.cta.buttonLabel.trim() && !linkOk(form.cta.buttonUrl.trim())) return fail("bandeau", "Bandeau d’appel : l’adresse du bouton est invalide. Commencez par / ou https://.");
    for (const key of ["backgroundColor", "textColor", "accentColor"] as const) {
      if (!HEX.test(form[key])) return fail("style", "Les couleurs doivent être au format #rrggbb.");
    }

    setSaving(true);
    try {
      const config = await call<FooterConfig>("/frontend-api/admin/footer", { method: "PUT", body: JSON.stringify({ config: { ...form, groups, legalLinks } }) });
      const next = { ...DEFAULT_FOOTER, ...config };
      setSaved(next);
      setForm(next);
      toast.success("Pied de page enregistré : il est en ligne.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  }

  const updateGroup = (index: number, change: Partial<FooterGroup>) => patch({ groups: form.groups.map((group, i) => (i === index ? { ...group, ...change } : group)) });
  const moveItem = <T,>(items: T[], from: number, to: number): T[] => {
    if (to < 0 || to >= items.length) return items;
    const next = [...items];
    next.splice(to, 0, next.splice(from, 1)[0]);
    return next;
  };

  const section = SECTIONS.find((item) => item.id === active) ?? SECTIONS[0];

  return (
    <div className="fa">
      <header className={`pm br fa-bar ${pmFonts}`}>
        <div className="fa-title">
          <Link href="/admin_ben/apparence" className="pm-icon-btn" aria-label="Retour à Apparence">
            <ChevronLeft aria-hidden="true" />
          </Link>
          <div>
            <h1>Pied de page</h1>
            <span className={dirty ? "fa-status is-dirty" : "fa-status"} role="status">
              <i aria-hidden="true" />
              {dirty ? "Modifications non enregistrées" : "Tout est enregistré"}
            </span>
          </div>
        </div>
        <div className="ct-head-actions">
          <button type="button" className="ct-quiet" disabled={!dirty || saving} onClick={() => { setForm(saved); setError(null); }}>
            Annuler
          </button>
          <button type="button" className="br-new" disabled={!dirty || saving} onClick={() => void save()}>
            <span aria-hidden="true">{saving ? <Loader2 className="pm-spin" /> : <Check />}</span>
            Enregistrer
          </button>
        </div>
      </header>

      {error ? (
        <div className={`pm ${pmFonts}`}>
          <p className="pm-alert" role="alert">{error}</p>
        </div>
      ) : null}

      {/* The preview stays outside `.pm`: the back office's styles must not reach the shop's footer. */}
      <section className="fa-preview" aria-label="Aperçu du pied de page">
        <div className="fa-preview-bar">
          <span>Aperçu en direct</span>
          <div className="fa-device" role="group" aria-label="Taille de l’aperçu">
            <button type="button" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")}>Ordinateur</button>
            <button type="button" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")}>Mobile</button>
          </div>
        </div>
        <FooterPreview device={device}>
          {form.enabled ? <FooterView config={form} site={site} preview /> : <div className="fa-off">Le pied de page est masqué sur la boutique.</div>}
        </FooterPreview>
      </section>

      <div className={`pm br fa-editor ${pmFonts}`}>
        <nav className="fa-tabs" aria-label="Sections du pied de page">
          {SECTIONS.map((item) => (
            <button key={item.id} type="button" aria-current={active === item.id ? "page" : undefined} onClick={() => setActive(item.id)}>
              <item.icon aria-hidden="true" />
              {item.label}
            </button>
          ))}
        </nav>
        <p className="fa-help">{section.description}</p>

        {active === "style" ? (
          <>
            <Group>
              <Toggle label="Afficher le pied de page sur la boutique" checked={form.enabled} onChange={(enabled) => patch({ enabled })} />
            </Group>
            <Group title="Couleurs">
              <div className="fa-presets" role="group" aria-label="Palettes">
                {PRESETS.map((preset) => {
                  const selected = preset.backgroundColor === form.backgroundColor && preset.textColor === form.textColor && preset.accentColor === form.accentColor;
                  return (
                    <button key={preset.name} type="button" aria-pressed={selected} onClick={() => patch({ backgroundColor: preset.backgroundColor, textColor: preset.textColor, accentColor: preset.accentColor })}>
                      <span aria-hidden="true">
                        {[preset.backgroundColor, preset.textColor, preset.accentColor].map((color, index) => (
                          <i key={index} style={{ background: color }} />
                        ))}
                      </span>
                      {preset.name}
                    </button>
                  );
                })}
              </div>
              <div className="fa-grid">
                <ColorField label="Fond" value={form.backgroundColor} onChange={(backgroundColor) => patch({ backgroundColor })} />
                <ColorField label="Texte" value={form.textColor} onChange={(textColor) => patch({ textColor })} />
                <ColorField label="Accent (points, boutons)" value={form.accentColor} onChange={(accentColor) => patch({ accentColor })} />
              </div>
            </Group>
            <Group title="Détails d’atelier">
              <Toggle label="Grille de table de coupe" help="Un quadrillage fin sur le fond." checked={form.showGrid} onChange={(showGrid) => patch({ showGrid })} />
              <Toggle label="Bord cranté" help="Le haut découpé aux ciseaux, avec ses coutures." checked={form.showEdge} onChange={(showEdge) => patch({ showEdge })} />
              <Toggle label="Mètre ruban" help="Une règle graduée tout en bas." checked={form.showRuler} onChange={(showRuler) => patch({ showRuler })} />
              <Toggle label="Grand nom en filigrane" help="Le nom de la marque, en grand, tracé en contour." checked={form.showWordmark} onChange={(showWordmark) => patch({ showWordmark })} />
              <Toggle label="Bouton « Haut de page »" help="Il remonte en haut en douceur." checked={form.showBackToTop} onChange={(showBackToTop) => patch({ showBackToTop })} />
            </Group>
          </>
        ) : null}

        {active === "marque" ? (
          <>
            <Group title="Logo">
              <Logo value={form.logo} onChange={(logo) => patch({ logo })} />
            </Group>
            <Group title="Textes">
              <Field label="Accroche" value={form.tagline} onChange={(tagline) => patch({ tagline })} rows={2} maxLength={200} count />
              <Field label="Grand nom en filigrane" help="Court de préférence : un sigle ou un nom, comme FGMC." value={form.wordmark} onChange={(wordmark) => patch({ wordmark })} maxLength={24} />
            </Group>
            <Group title="Informations de la boutique">
              <Toggle label="Afficher les coordonnées" help="Téléphone, e-mail et adresse." checked={form.showContact} onChange={(showContact) => patch({ showContact })} />
              <Toggle label="Afficher les réseaux sociaux" help="Les réseaux renseignés pour la boutique." checked={form.showSocial} onChange={(showSocial) => patch({ showSocial })} />
              <Toggle label="Afficher la carte" help="Avec un bouton d’itinéraire. Elle n’apparaît que si l’adresse est renseignée." checked={form.showMap} onChange={(showMap) => patch({ showMap })} />
              <p className="fa-help">
                À modifier dans <Link href="/admin_ben/settings/site">Informations de la boutique</Link>.
              </p>
            </Group>
          </>
        ) : null}

        {active === "liens" ? (
          <>
            {form.groups.length === 0 ? <p className="fa-help">Aucune colonne pour le moment. Ajoutez-en une pour afficher des liens.</p> : null}
            {form.groups.map((group, index) => (
              <Group key={index}>
                <div className="fa-group-head">
                  <Field label={`Titre de la colonne ${index + 1}`} value={group.title} onChange={(title) => updateGroup(index, { title })} maxLength={60} />
                  <RowActions
                    name={`la colonne ${group.title || index + 1}`}
                    first={index === 0}
                    last={index === form.groups.length - 1}
                    onUp={() => patch({ groups: moveItem(form.groups, index, index - 1) })}
                    onDown={() => patch({ groups: moveItem(form.groups, index, index + 1) })}
                    onRemove={() => patch({ groups: form.groups.filter((_, i) => i !== index) })}
                  />
                </div>
                <LinkRows links={group.links} max={MAX_LINKS} onChange={(links) => updateGroup(index, { links })} />
              </Group>
            ))}
            <button type="button" className="ct-quiet" disabled={form.groups.length >= MAX_GROUPS} onClick={() => patch({ groups: [...form.groups, { title: "", links: [{ label: "", url: "", newTab: false }] }] })}>
              <Plus aria-hidden="true" />
              {form.groups.length >= MAX_GROUPS ? `${MAX_GROUPS} colonnes au maximum` : "Ajouter une colonne"}
            </button>
          </>
        ) : null}

        {active === "bandeau" ? (
          <Group>
            <Toggle label="Afficher le bandeau d’appel" checked={form.cta.enabled} onChange={(enabled) => patch({ cta: { ...form.cta, enabled } })} />
            {form.cta.enabled ? (
              <>
                <Field label="Titre" value={form.cta.title} onChange={(title) => patch({ cta: { ...form.cta, title } })} maxLength={120} count />
                <Field label="Texte" value={form.cta.text} onChange={(text) => patch({ cta: { ...form.cta, text } })} rows={2} maxLength={240} />
                <div className="fa-grid">
                  <Field label="Texte du bouton" value={form.cta.buttonLabel} onChange={(buttonLabel) => patch({ cta: { ...form.cta, buttonLabel } })} maxLength={40} />
                  <Field label="Adresse du bouton" placeholder="/informations" value={form.cta.buttonUrl} onChange={(buttonUrl) => patch({ cta: { ...form.cta, buttonUrl } })} error={form.cta.buttonUrl.trim() && !linkOk(form.cta.buttonUrl.trim()) ? "Commencez par / ou https://" : undefined} />
                </div>
              </>
            ) : null}
          </Group>
        ) : null}

        {active === "bas" ? (
          <>
            <Group title="Copyright">
              <Field label="Mention de copyright" help="{year} devient l’année en cours et {siteName} le nom de la boutique." value={form.copyright} onChange={(copyright) => patch({ copyright })} maxLength={200} />
            </Group>
            <Group title="Liens légaux">
              <LinkRows links={form.legalLinks} max={MAX_LEGAL} onChange={(legalLinks) => patch({ legalLinks })} addLabel="Ajouter un lien légal" emptyText="Mentions légales, conditions de vente, confidentialité…" />
            </Group>
          </>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="fa-group">
      {title ? <h2>{title}</h2> : null}
      {children}
    </section>
  );
}

function Toggle({ label, help, checked, onChange }: { label: string; help?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="fa-toggle" onClick={() => onChange(!checked)}>
      <span>
        <strong>{label}</strong>
        {help ? <small>{help}</small> : null}
      </span>
      <i aria-hidden="true" />
    </button>
  );
}

function Field({ label, help, error, value, onChange, rows, maxLength, placeholder, count }: { label: string; help?: string; error?: string; value: string; onChange: (value: string) => void; rows?: number; maxLength?: number; placeholder?: string; count?: boolean }) {
  const id = useId();
  const shared = { id, className: "pm-input", value, maxLength, placeholder, autoComplete: "off", "aria-invalid": error ? true : undefined };
  return (
    <div className="br-field">
      <label htmlFor={id}>
        {label} {count && maxLength ? <em>{value.length}/{maxLength}</em> : null}
      </label>
      {rows ? <textarea {...shared} rows={rows} onChange={(event) => onChange(event.target.value)} /> : <input {...shared} onChange={(event) => onChange(event.target.value)} />}
      {error ? (
        <small className="br-error" role="alert">{error}</small>
      ) : help ? (
        <small>{help}</small>
      ) : null}
    </div>
  );
}

/** The footer's own image, chosen in the media library. */
function Logo({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="fa-logo">
        {value ? (
          <span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={getImageUrl(value)} alt="Logo du pied de page" />
          </span>
        ) : null}
        <button type="button" className="ct-quiet" onClick={() => setOpen(true)}>
          <ImagePlus aria-hidden="true" /> {value ? "Changer l’image" : "Choisir dans la médiathèque"}
        </button>
        {value ? (
          <button type="button" className="ct-quiet" onClick={() => onChange("")}>
            <Trash2 aria-hidden="true" /> Retirer
          </button>
        ) : null}
      </div>
      <p className="fa-help">Facultatif. Sans image, le logo des informations de la boutique est utilisé. Il est posé sur une étiquette blanche.</p>
      <MediaPickerDialog
        open={open}
        imagesOnly
        selectedUrl={value || null}
        onClose={() => setOpen(false)}
        onSelect={(item) => {
          onChange(item.url);
          setOpen(false);
        }}
      />
    </>
  );
}

function RowActions({ name, first, last, onUp, onDown, onRemove }: { name: string; first: boolean; last: boolean; onUp: () => void; onDown: () => void; onRemove: () => void }) {
  return (
    <div className="fa-actions">
      <button type="button" className="pm-icon-btn" aria-label={`Monter ${name}`} disabled={first} onClick={onUp}>
        <ArrowUp aria-hidden="true" />
      </button>
      <button type="button" className="pm-icon-btn" aria-label={`Descendre ${name}`} disabled={last} onClick={onDown}>
        <ArrowDown aria-hidden="true" />
      </button>
      <button type="button" className="pm-icon-btn fa-bin" aria-label={`Supprimer ${name}`} onClick={onRemove}>
        <Trash2 aria-hidden="true" />
      </button>
    </div>
  );
}

/** The footer drawn at the width of a computer or a phone, shrunk to fit the page. */
function FooterPreview({ device, children }: { device: "desktop" | "mobile"; children: React.ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const target = device === "desktop" ? 1280 : 390;
  const scale = Math.min(1, width / target);
  return (
    <div ref={frame} className="fa-frame">
      <div className="fa-page-bg" style={{ width: target * scale }}>
        <div style={{ width: target, zoom: scale }}>
          <div className="fa-fake-page" aria-hidden="true"><span /><span /><span /></div>
          {children}
        </div>
      </div>
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="br-field">
      <label htmlFor={id}>{label}</label>
      <div className="fa-color">
        <input type="color" aria-label={`${label} (sélecteur)`} value={HEX.test(value) ? value : "#000000"} onChange={(event) => onChange(event.target.value)} />
        <input id={id} className="pm-input" value={value} spellCheck={false} aria-invalid={!HEX.test(value)} onChange={(event) => onChange(event.target.value)} />
      </div>
    </div>
  );
}

/** The rows of a list of links: text, address, new-tab choice, and move/delete buttons. */
function LinkRows({ links, max, onChange, addLabel = "Ajouter un lien", emptyText }: { links: FooterLink[]; max: number; onChange: (links: FooterLink[]) => void; addLabel?: string; emptyText?: string }) {
  const set = (index: number, change: Partial<FooterLink>) => onChange(links.map((link, i) => (i === index ? { ...link, ...change } : link)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= links.length) return;
    const next = [...links];
    next.splice(to, 0, next.splice(from, 1)[0]);
    onChange(next);
  };
  return (
    <div className="fa-links">
      {links.length === 0 && emptyText ? <p className="fa-help">{emptyText}</p> : null}
      {links.map((link, index) => {
        const invalid = link.url.trim() !== "" && !linkOk(link.url.trim());
        return (
          <div key={index} className="fa-link">
            <b aria-hidden="true">{index + 1}</b>
            <input className="pm-input" aria-label={`Texte du lien ${index + 1}`} placeholder="Texte du lien" autoComplete="off" maxLength={80} value={link.label} onChange={(event) => set(index, { label: event.target.value })} />
            <input className="pm-input" aria-label={`Adresse du lien ${index + 1}`} placeholder="/page ou https://…" autoComplete="off" aria-invalid={invalid || undefined} value={link.url} onChange={(event) => set(index, { url: event.target.value })} />
            <label className="fa-newtab">
              <input type="checkbox" className="pm-check" checked={link.newTab} onChange={(event) => set(index, { newTab: event.target.checked })} />
              Nouvel onglet
            </label>
            <RowActions name={`le lien ${index + 1}`} first={index === 0} last={index === links.length - 1} onUp={() => move(index, index - 1)} onDown={() => move(index, index + 1)} onRemove={() => onChange(links.filter((_, i) => i !== index))} />
            {invalid ? (
              <small className="fa-invalid" role="alert">Commencez par / ou https://</small>
            ) : null}
          </div>
        );
      })}
      <button type="button" className="ct-quiet" disabled={links.length >= max} onClick={() => onChange([...links, { label: "", url: "", newTab: false }])}>
        <Plus aria-hidden="true" />
        {links.length >= max ? `${max} liens au maximum` : addLabel}
      </button>
    </div>
  );
}
