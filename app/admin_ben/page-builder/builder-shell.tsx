"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Puck, useGetPuck, usePuck } from "@puckeditor/core";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  Ellipsis,
  Eraser,
  Eye,
  Layers,
  Loader2,
  Monitor,
  Pencil,
  Plus,
  Redo2,
  Save,
  Send,
  Smartphone,
  Store,
  Tablet,
  Trash2,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";

import { BlockThumb } from "./block-icons";
import { ROOT_ZONE, insertBlocks } from "./insert-block";
import { type PageSettings, pagePath } from "./pages-api";
import { blockLabel } from "./puck-config";

const DEVICES = [
  { id: "desktop", label: "Ordinateur", width: "100%" as const, Icon: Monitor },
  { id: "tablet", label: "Tablette", width: 820 as const, Icon: Tablet },
  { id: "mobile", label: "Mobile", width: 390 as const, Icon: Smartphone },
];

/** Ready-made beginnings offered on an empty page. */
const STARTERS = [
  { label: "Page d’accueil", hint: "Bannière, produits et marques", blocks: ["Hero", "FeaturedProducts", "BrandsShowcase"], art: "Hero" },
  { label: "Page d’information", hint: "Titre, texte et image", blocks: ["Heading", "Text", "Image"], art: "Text" },
  { label: "Page de contact", hint: "Formulaire, carte et horaires", blocks: ["ContactForm", "Map", "Hours"], art: "ContactForm" },
];

type ShellProps = {
  saved: boolean;
  page: PageSettings;
  onManagePages: () => void;
  onPublish: (data: unknown) => void;
  onReset: () => void;
};

export function BuilderShell({ saved, page, onManagePages, onPublish, onReset }: ShellProps) {
  const { appState, dispatch, history, selectedItem, getItemById } = usePuck();
  const getPuck = useGetPuck();
  const [view, setView] = useState<"add" | "layers">("add");
  const [menuOpen, setMenuOpen] = useState(false);

  const preview = appState.ui.previewMode === "interactive";
  const selector = appState.ui.itemSelector;
  const hasSelection = Boolean(selector) && Boolean(selectedItem);
  const blockCount = appState.data.content.length;
  // Unknown widths count as Desktop, and the canvas uses the same value, so the
  // highlighted icon always matches what is shown.
  const activeDevice =
    DEVICES.find((d) => d.width === appState.ui.viewports.current.width) ?? DEVICES[0];

  const setUi = (ui: Partial<typeof appState.ui>) => dispatch({ type: "setUi", ui });

  const setDevice = (width: number | "100%") =>
    setUi({ viewports: { ...appState.ui.viewports, current: { width, height: "auto" } } });

  const deselect = () => setUi({ itemSelector: null });

  // Where the selected block sits among its neighbours.
  const zone = selector?.zone ?? ROOT_ZONE;
  const index = selector?.index ?? 0;
  const siblingCount = () => {
    if (zone === ROOT_ZONE) return blockCount;
    const [parentId, slot] = zone.split(":");
    const children = (getItemById(parentId)?.props as Record<string, unknown> | undefined)?.[slot];
    return Array.isArray(children) ? children.length : 0;
  };

  const move = (to: number) => {
    dispatch({ type: "reorder", sourceIndex: index, destinationIndex: to, destinationZone: zone });
    setUi({ itemSelector: { index: to, zone } });
  };

  const remove = () => {
    const name = selectedItem ? blockLabel(selectedItem.type) : "Bloc";
    dispatch({ type: "remove", index, zone });
    deselect();
    toast(`${name} supprimé`, { action: { label: "Annuler", onClick: () => getPuck().history.back() } });
  };

  // Close the "more" menu with Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <div className="pb-shell" data-preview={preview || undefined}>
      {/* ------------------------------------------------ top bar */}
      <header className="pb-topbar">
        <div className="pb-top-start">
          <Link href="/admin_ben/apparence" className="pb-icon-btn" aria-label="Retour à l’admin" title="Retour à l’admin">
            <ArrowLeft className="size-5" aria-hidden="true" />
          </Link>
          <button type="button" className="pb-page" onClick={onManagePages} aria-haspopup="dialog" title="Changer de page ou modifier ses réglages">
            <span className="pb-page-text">
              <span className="pb-page-title">{page.title}</span>
              <span className="pb-page-path">{pagePath(page.slug)}</span>
            </span>
            <ChevronDown className="size-4" aria-hidden="true" />
          </button>
          <span className="pb-status" role="status" aria-live="polite" data-state={!saved ? "saving" : page.published ? "live" : "draft"}>
            {saved ? (
              <>
                <Check className="size-3.5" aria-hidden="true" /> {page.published ? "En ligne" : "Brouillon enregistré"}
              </>
            ) : (
              <>
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Enregistrement…
              </>
            )}
          </span>
        </div>

        <div className="pb-devices" role="group" aria-label="Taille d’écran">
          {DEVICES.map(({ id, label, width, Icon }) => (
            <button key={id} type="button" className="pb-device" title={label} aria-pressed={activeDevice.id === id} onClick={() => setDevice(width)}>
              <Icon className="size-[18px]" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="pb-top-end">
          <button type="button" className="pb-icon-btn" aria-label="Annuler" title="Annuler (Ctrl+Z)" disabled={!history.hasPast} onClick={() => history.back()}>
            <Undo2 className="size-[18px]" aria-hidden="true" />
          </button>
          <button type="button" className="pb-icon-btn" aria-label="Rétablir" title="Rétablir (Ctrl+Y)" disabled={!history.hasFuture} onClick={() => history.forward()}>
            <Redo2 className="size-[18px]" aria-hidden="true" />
          </button>
          <div className="pb-menu-wrap">
            <button type="button" className="pb-icon-btn" aria-label="Plus d’options" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
              <Ellipsis className="size-5" aria-hidden="true" />
            </button>
            {menuOpen && (
              <>
                <div className="pb-scrim" onClick={() => setMenuOpen(false)} />
                <div className="pb-menu">
                  <button type="button" className="pb-menu-item" onClick={() => { setMenuOpen(false); onManagePages(); }}>
                    <Pencil className="size-4" aria-hidden="true" /> Réglages de la page
                  </button>
                  <button type="button" className="pb-menu-item is-danger" onClick={() => { setMenuOpen(false); onReset(); }}>
                    <Eraser className="size-4" aria-hidden="true" /> Vider la page
                  </button>
                </div>
              </>
            )}
          </div>
          <span className="pb-top-sep" aria-hidden="true" />
          <a className="pb-btn pb-store-btn" href="/" target="_blank" rel="noopener noreferrer" title="Ouvrir la boutique dans un nouvel onglet">
            <Store className="size-4" aria-hidden="true" /> <span>Boutique</span>
          </a>
          <button type="button" className="pb-btn pb-preview-btn" onClick={() => setUi({ previewMode: "interactive", itemSelector: null })}>
            <Eye className="size-4" aria-hidden="true" /> <span>Aperçu</span>
          </button>
          <button type="button" className="pb-btn pb-publish" onClick={() => onPublish(appState.data)}>
            {page.published ? <Save className="size-4" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
            {page.published ? "Enregistrer" : "Publier"}
          </button>
        </div>
      </header>

      {/* ------------------------------------------------ left panel */}
      <aside className="pb-left" aria-label="Panneau de l’éditeur">
        {hasSelection && selectedItem ? (
          <header className="pb-selected">
            <button type="button" className="pb-back" onClick={deselect}>
              <ChevronLeft className="size-4" aria-hidden="true" /> {view === "add" ? "Ajouter un autre bloc" : "Retour à la structure"}
            </button>
            <div className="pb-selected-name">
              <BlockThumb name={selectedItem.type} />
              <h1>{blockLabel(selectedItem.type)}</h1>
            </div>
            <div className="pb-actions">
              <button type="button" onClick={() => move(index - 1)} disabled={index === 0}>
                <ArrowUp className="size-4" aria-hidden="true" /> Monter
              </button>
              <button type="button" onClick={() => move(index + 1)} disabled={index >= siblingCount() - 1}>
                <ArrowDown className="size-4" aria-hidden="true" /> Descendre
              </button>
              <button type="button" onClick={() => dispatch({ type: "duplicate", sourceIndex: index, sourceZone: zone })}>
                <Copy className="size-4" aria-hidden="true" /> Dupliquer
              </button>
              <button type="button" className="is-danger" onClick={remove}>
                <Trash2 className="size-4" aria-hidden="true" /> Supprimer
              </button>
            </div>
          </header>
        ) : (
          <div className="pb-switch" role="group" aria-label="Vue du panneau">
            <button type="button" aria-pressed={view === "add"} onClick={() => setView("add")}>
              <Plus className="size-4" aria-hidden="true" /> Ajouter
            </button>
            <button type="button" aria-pressed={view === "layers"} onClick={() => setView("layers")}>
              <Layers className="size-4" aria-hidden="true" /> Structure
            </button>
          </div>
        )}

        <div className="pb-left-body">
          {hasSelection ? (
            <Puck.Fields />
          ) : view === "layers" ? (
            <>
              <p className="pb-help">Tous les blocs de la page, dans l’ordre. Cliquez sur l’un d’eux pour le modifier.</p>
              <Puck.Outline />
            </>
          ) : (
            <Puck.Components />
          )}
        </div>
      </aside>

      {/* ------------------------------------------------ stage */}
      <section className="pb-stage" aria-label="Votre page">
        <div className="pb-canvas">
          {/* Puck.Preview doesn't size itself to the selected device. */}
          <div className="pb-frame" style={{ width: activeDevice.width }}>
            <Puck.Preview />
          </div>
        </div>

        {blockCount === 0 && !preview && !appState.ui.isDragging && (
          <div className="pb-start">
            <div className="pb-start-card">
              <h2>Votre page est vide</h2>
              <p>Partez d’un modèle, ou cliquez sur un bloc à gauche.</p>
              <div className="pb-start-list">
                {STARTERS.map((starter) => (
                  <button key={starter.label} type="button" onClick={() => insertBlocks(getPuck, starter.blocks)}>
                    <BlockThumb name={starter.art} />
                    <strong>{starter.label}</strong>
                    <small>{starter.hint}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {preview && (
          <button type="button" className="pb-exit-preview" onClick={() => setUi({ previewMode: "edit" })}>
            <Pencil className="size-4" aria-hidden="true" /> Revenir à la modification
          </button>
        )}
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Settings panel tabs (Contenu / Style / Avancé), Elementor-style.
 * Fields are grouped by name; anything not listed below lands in "Contenu".
 * ------------------------------------------------------------------------- */
const STYLE_FIELDS = new Set([
  "align",
  "height",
  "ratio",
  "rounded",
  "radius",
  "size",
  "tone",
  "level",
  "color",
  "background",
  "padding",
  "margin",
  "minHeight",
  "fullWidth",
  "maxWidth",
  "panelGap",
  "sliderRadius",
  "cardRadius",
  "spaceTop",
  "spaceBottom",
]);
const ADVANCED_FIELDS = new Set(["id", "className", "anchor", "hidden", "visibility"]);

type FieldsOverrideProps = {
  children: React.ReactNode;
  fields: Partial<Record<string, React.ReactNode>>;
  itemSelector?: unknown;
};

export function TabbedFields({ children, fields, itemSelector }: FieldsOverrideProps) {
  const selectorKey = JSON.stringify(itemSelector ?? null);
  // The chosen tab is remembered per selected item, so selecting another
  // widget starts back on "Contenu" without needing an effect.
  const [chosen, setChosen] = useState<{ key: string; tab: string }>({ key: "", tab: "content" });
  const tab = chosen.key === selectorKey ? chosen.tab : "content";

  const groups = { content: [] as string[], style: [] as string[], advanced: [] as string[] };
  for (const name of Object.keys(fields)) {
    if (ADVANCED_FIELDS.has(name)) groups.advanced.push(name);
    else if (STYLE_FIELDS.has(name) || name.endsWith("Color")) groups.style.push(name);
    else groups.content.push(name);
  }

  const tabs = [
    { id: "content" as const, label: "Contenu", names: groups.content },
    { id: "style" as const, label: "Style", names: groups.style },
    { id: "advanced" as const, label: "Avancé", names: groups.advanced },
  ].filter((t) => t.names.length > 0);

  // Nothing to organise (e.g. page settings): show Puck's default rendering.
  if (tabs.length <= 1) return <div className="pb-fields">{children}</div>;

  const active = tabs.find((t) => t.id === tab) ?? tabs[0];

  return (
    <div className="pb-fields">
      <div className="pb-tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active.id === t.id}
            className="pb-tab"
            onClick={() => setChosen({ key: selectorKey, tab: t.id })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="pb-fields-list" role="tabpanel">
        {active.names.map((name) => (
          <div key={name} className="pb-field">
            {fields[name]}
          </div>
        ))}
      </div>
    </div>
  );
}
