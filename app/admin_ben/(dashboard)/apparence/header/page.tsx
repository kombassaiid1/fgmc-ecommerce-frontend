"use client";

import { useId, useState, type InputHTMLAttributes } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlignJustify,
  ArrowDown,
  ArrowUp,
  BadgePercent,
  Check,
  ChevronDown,
  ImagePlus,
  Loader2,
  Menu,
  Palette,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  User,
  X,
} from "lucide-react";

import { getAdminHeaderSettings, updateHeaderSettings } from "@/lib/api/header";
import { MediaPickerDialog, type MediaItem } from "@/components/admin/media-picker-dialog";
import {
  DEFAULT_HEADER_CONFIG,
  normalizeHeaderConfig,
  type HeaderConfig,
  type HeaderLink,
  type MobileMenuSettings,
} from "@/lib/header-config";
import { pmFonts } from "../../products/fonts";
import "../../products/products-table.css";
import "../../products/marques/brands.css";
import "../../products/categories/categories.css";
import styles from "./header.module.css";

type TabId = "appearance" | "promo" | "desktop" | "mobile" | "actions";
type LinkCollection = "links" | "mobileLinks";
type OnChange = <Key extends keyof HeaderConfig>(key: Key, value: HeaderConfig[Key]) => void;

const SECTIONS: Array<{ id: TabId; label: string; help: string; icon: typeof Palette }> = [
  { id: "appearance", label: "Logo et couleurs", help: "Identité visuelle de l'en-tête", icon: Palette },
  { id: "promo", label: "Barre du haut", help: "Contact et horaires", icon: BadgePercent },
  { id: "desktop", label: "Menu ordinateur", help: "Liens de navigation", icon: AlignJustify },
  { id: "mobile", label: "Menu mobile", help: "Contenu du menu sur téléphone", icon: Menu },
  { id: "actions", label: "Recherche et panier", help: "Boutons affichés et position", icon: ShoppingBag },
];

const COLOR_PRESETS: Array<{ name: string; colors: Partial<HeaderConfig> }> = [
  {
    name: "Marine et rouge",
    colors: {
      backgroundColor: "#ffffff",
      utilityColor: "#10295f",
      utilityTextColor: "#ffffff",
      textColor: "#153675",
      accentColor: "#df1e32",
    },
  },
  {
    name: "Clair",
    colors: {
      backgroundColor: "#ffffff",
      utilityColor: "#eef2f9",
      utilityTextColor: "#153675",
      textColor: "#0f1f45",
      accentColor: "#d6202e",
    },
  },
  {
    name: "Nuit",
    colors: {
      backgroundColor: "#0f1f45",
      utilityColor: "#060e24",
      utilityTextColor: "#ffffff",
      textColor: "#ffffff",
      accentColor: "#ff5a6a",
    },
  },
];

const EMPTY_LINK: HeaderLink = { label: "Nouveau lien", url: "/" };

const sameConfig = (a: HeaderConfig, b: HeaderConfig) =>
  JSON.stringify(normalizeHeaderConfig(a)) === JSON.stringify(normalizeHeaderConfig(b));

export default function AdminHeaderAppearancePage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<TabId>("appearance");
  const [draftConfig, setDraftConfig] = useState<HeaderConfig | null>(null);
  const [lastSaved, setLastSaved] = useState<HeaderConfig | null>(null);
  const [saving, setSaving] = useState(false);

  const headerQuery = useQuery({
    queryKey: ["admin-header-settings"],
    queryFn: getAdminHeaderSettings,
  });

  const baseline = lastSaved ?? headerQuery.data ?? DEFAULT_HEADER_CONFIG;
  const config = draftConfig ?? baseline;
  const isDirty = !sameConfig(config, baseline);

  const edit = (changes: (current: HeaderConfig) => HeaderConfig) =>
    setDraftConfig((current) => changes(current ?? config));

  const updateConfig: OnChange = (key, value) => edit((current) => ({ ...current, [key]: value }));

  const updateLink = (collection: LinkCollection, index: number, key: keyof HeaderLink, value: string) =>
    edit((base) => ({
      ...base,
      [collection]: base[collection].map((item, i) => (i === index ? { ...item, [key]: value } : item)),
    }));

  const addLink = (collection: LinkCollection) =>
    edit((base) => ({ ...base, [collection]: [...base[collection], EMPTY_LINK] }));

  const removeLink = (collection: LinkCollection, index: number) =>
    edit((base) => ({ ...base, [collection]: base[collection].filter((_, i) => i !== index) }));

  const moveLink = (collection: LinkCollection, index: number, offset: -1 | 1) =>
    edit((base) => {
      const next = [...base[collection]];
      const target = index + offset;
      if (target < 0 || target >= next.length) return base;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...base, [collection]: next };
    });

  const publishConfig = async () => {
    setSaving(true);
    try {
      const saved = await updateHeaderSettings(normalizeHeaderConfig(config));
      setDraftConfig(saved);
      setLastSaved(saved);
      queryClient.setQueryData(["admin-header-settings"], saved);
      queryClient.setQueryData(["storefront-header-settings"], saved);
      toast.success("En-tête publié sur la boutique.");
      await queryClient.invalidateQueries({ queryKey: ["storefront-header-settings"] });
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : "Impossible de publier l'en-tête. Réessayez.");
    } finally {
      setSaving(false);
    }
  };

  const resetConfig = () => {
    setDraftConfig(DEFAULT_HEADER_CONFIG);
    toast.info("Valeurs d'origine rétablies. Publiez pour les appliquer à la boutique.");
  };

  const section = SECTIONS.find((item) => item.id === activeTab) ?? SECTIONS[0];

  return (
    <div className={`pm br ${pmFonts} ${styles.page}`}>
      <header className={styles.bar}>
        <div>
          <h1>En-tête du site</h1>
          <span className={`${styles.status} ${isDirty ? styles.statusDirty : ""}`} role="status">
            <i aria-hidden="true" />
            {isDirty ? "Modifications non publiées" : "À jour sur la boutique"}
          </span>
        </div>
        <div className="ct-head-actions">
          <button type="button" className="ct-quiet" onClick={resetConfig}>
            <RotateCcw aria-hidden="true" /> Rétablir
          </button>
          <button type="button" className="br-new" onClick={() => void publishConfig()} disabled={saving || headerQuery.isLoading || !isDirty}>
            <span aria-hidden="true">{saving ? <Loader2 className="pm-spin" /> : <Check />}</span>
            Publier
          </button>
        </div>
      </header>

      {headerQuery.isError ? (
        <p className="pm-alert" role="alert">
          Les réglages n’ont pas pu être chargés. L’en-tête par défaut est affiché.
        </p>
      ) : null}

      <section className={styles.stage} aria-label="Aperçu en direct">
        <div className={styles.chrome}>
          <i aria-hidden="true" />
          <i aria-hidden="true" />
          <i aria-hidden="true" />
          <span>Aperçu en direct : cliquez sur une zone pour la modifier</span>
        </div>
        <HeaderPreview config={config} activeTab={activeTab} onSelect={setActiveTab} />
        {activeTab === "mobile" ? <DrawerPreview config={config} /> : null}
      </section>

      <nav className={styles.sections} aria-label="Sections de l’en-tête">
        {SECTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.id} type="button" className={styles.section} aria-current={activeTab === item.id ? "page" : undefined} onClick={() => setActiveTab(item.id)}>
              <Icon size={16} aria-hidden />
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className={styles.panel}>
        <p className={styles.panelHelp}>{section.help}</p>
        {activeTab === "appearance" ? (
          <AppearanceSection config={config} onChange={updateConfig} onApply={(colors) => edit((c) => ({ ...c, ...colors }))} />
        ) : null}
        {activeTab === "promo" ? <PromoSection config={config} onChange={updateConfig} /> : null}
        {activeTab === "desktop" ? (
          <LinksSection
            intro="Ces liens apparaissent dans la barre de navigation, sur ordinateur et tablette."
            links={config.links}
            onAdd={() => addLink("links")}
            onRemove={(index) => removeLink("links", index)}
            onMove={(index, offset) => moveLink("links", index, offset)}
            onChange={(index, key, value) => updateLink("links", index, key, value)}
          />
        ) : null}
        {activeTab === "mobile" ? (
          <>
          <LinksSection
            intro="Ces liens apparaissent dans le menu qui s’ouvre sur téléphone."
            links={config.mobileLinks}
            onAdd={() => addLink("mobileLinks")}
            onRemove={(index) => removeLink("mobileLinks", index)}
            onMove={(index, offset) => moveLink("mobileLinks", index, offset)}
            onChange={(index, key, value) => updateLink("mobileLinks", index, key, value)}
          />
          <MobileMenuSection config={config} onChange={updateConfig} />
          </>
        ) : null}
        {activeTab === "actions" ? <ActionsSection config={config} onChange={updateConfig} /> : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Sections                                                                   */
/* -------------------------------------------------------------------------- */

/** A labelled text field with its help under it. */
function Field({ label, help, value, onChange, ...input }: { label: string; help?: string; value: string; onChange: (value: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const id = useId();
  return (
    <div className="br-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="pm-input" autoComplete="off" {...input} value={value} onChange={(event) => onChange(event.target.value)} />
      {help ? <small>{help}</small> : null}
    </div>
  );
}

function Group({ title, help, children }: { title: string; help?: string; children: React.ReactNode }) {
  return (
    <div className={styles.group}>
      <div>
        <h2>{title}</h2>
        {help ? <p>{help}</p> : null}
      </div>
      {children}
    </div>
  );
}

function AppearanceSection({
  config,
  onChange,
  onApply,
}: {
  config: HeaderConfig;
  onChange: OnChange;
  onApply: (colors: Partial<HeaderConfig>) => void;
}) {
  const [isLogoPickerOpen, setIsLogoPickerOpen] = useState(false);

  const selectLogo = (item: MediaItem) => {
    if (item.fileType && !item.fileType.toLowerCase().startsWith("image/")) return;
    onChange("logoUrl", item.url);
    if (item.altText?.trim()) onChange("logoAlt", item.altText.trim());
    setIsLogoPickerOpen(false);
  };

  return (
    <>
      <Group title="Logo" help="Affiché en haut à gauche de chaque page.">
        <div className={styles.logoRow}>
          <div className={styles.logoPreviewBox}>
            {config.logoUrl.trim() ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={config.logoUrl} alt={config.logoAlt || "Logo sélectionné"} />
            ) : (
              <span>Aucun logo</span>
            )}
          </div>
          <div className={styles.logoFields}>
            <div className={styles.logoButtons}>
              <button type="button" className="ct-quiet" onClick={() => setIsLogoPickerOpen(true)}>
                <ImagePlus aria-hidden="true" /> Choisir dans la médiathèque
              </button>
              {config.logoUrl.trim() ? (
                <button type="button" className="ct-quiet is-danger" onClick={() => onChange("logoUrl", "")}>
                  <Trash2 aria-hidden="true" /> Retirer le logo
                </button>
              ) : null}
            </div>
            <Field label="Texte alternatif" help="Décrit le logo aux lecteurs d’écran et si l’image ne charge pas." value={config.logoAlt} onChange={(value) => onChange("logoAlt", value)} />
          </div>
        </div>
        <details className={styles.advanced}>
          <summary>Utiliser l&apos;adresse d&apos;une image</summary>
          <Field label="Adresse de l’image" value={config.logoUrl} onChange={(value) => onChange("logoUrl", value)} />
        </details>
        <div className={styles.formGrid}>
          <RangeField label="Largeur du logo" value={config.logoWidth} min={72} max={300} suffix="px" onChange={(v) => onChange("logoWidth", v)} />
          <RangeField label="Hauteur de l'en-tête" value={config.headerHeight} min={56} max={112} suffix="px" onChange={(v) => onChange("headerHeight", v)} />
        </div>
      </Group>

      <Group title="Couleurs" help="Choisissez un thème, puis ajustez chaque couleur si besoin.">
        <div className={styles.presets} role="group" aria-label="Thèmes de couleurs">
          {COLOR_PRESETS.map((preset) => (
            <button key={preset.name} type="button" className={styles.preset} onClick={() => onApply(preset.colors)}>
              <span className={styles.presetSwatches} aria-hidden="true">
                {[preset.colors.backgroundColor, preset.colors.utilityColor, preset.colors.textColor, preset.colors.accentColor].map(
                  (color, index) => (
                    <i key={index} style={{ background: color }} />
                  ),
                )}
              </span>
              {preset.name}
            </button>
          ))}
        </div>
        <div className={styles.colorGrid}>
          <ColorField label="Fond de l'en-tête" value={config.backgroundColor} onChange={(v) => onChange("backgroundColor", v)} />
          <ColorField label="Fond de la barre du haut" value={config.utilityColor} onChange={(v) => onChange("utilityColor", v)} />
          <ColorField label="Texte de la barre du haut" value={config.utilityTextColor} onChange={(v) => onChange("utilityTextColor", v)} />
          <ColorField label="Texte" value={config.textColor} onChange={(v) => onChange("textColor", v)} />
          <ColorField label="Couleur d'accent" value={config.accentColor} onChange={(v) => onChange("accentColor", v)} />
        </div>
      </Group>

      <MediaPickerDialog
        open={isLogoPickerOpen}
        selectedUrl={config.logoUrl || null}
        onClose={() => setIsLogoPickerOpen(false)}
        onSelect={selectLogo}
      />
    </>
  );
}

function PromoSection({ config, onChange }: { config: HeaderConfig; onChange: OnChange }) {
  return (
    <>
      <Group title="Affichage">
        <div className={styles.toggleList}>
          <ToggleRow
            label="Afficher la barre du haut"
            help="La bande au-dessus du logo, avec le téléphone et les liens d'aide."
            checked={config.showUtilityBar}
            onChange={(checked) => onChange("showUtilityBar", checked)}
          />
        </div>
      </Group>
      <Group title="Contact" help="Affichés dans la barre du haut et dans le menu mobile.">
        <div className={styles.formGrid}>
          <Field label="E-mail" type="email" autoComplete="email" value={config.contactEmail} onChange={(v) => onChange("contactEmail", v)} />
          <Field label="Téléphone" type="tel" autoComplete="tel" value={config.phoneNumber} onChange={(v) => onChange("phoneNumber", v)} />
        </div>
      </Group>
      <Group title="Horaires d'ouverture">
        <div className={styles.formGrid}>
          <Field label="Jours" help="Par exemple : Lun-Sam" value={config.openingDays} onChange={(v) => onChange("openingDays", v)} />
          <span />
          <Field label="Ouverture" help="Par exemple : 8h ou 08:00" value={config.openingTime} onChange={(v) => onChange("openingTime", v)} />
          <Field label="Fermeture" help="Par exemple : 18h ou 18:00" value={config.closingTime} onChange={(v) => onChange("closingTime", v)} />
        </div>
      </Group>
    </>
  );
}

function LinksSection({
  intro,
  links,
  onAdd,
  onRemove,
  onMove,
  onChange,
}: {
  intro: string;
  links: HeaderLink[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  onMove: (index: number, offset: -1 | 1) => void;
  onChange: (index: number, key: keyof HeaderLink, value: string) => void;
}) {
  return (
    <Group title="Liens" help={`${intro} L'ordre ci-dessous est l'ordre d'affichage.`}>
      {links.length === 0 ? (
        <div className={styles.empty}>Aucun lien pour le moment. Ajoutez-en un pour commencer.</div>
      ) : (
        <div className={styles.linkList}>
          {links.map((link, index) => (
            <div key={index} className={styles.linkRow}>
              <b aria-hidden="true">{index + 1}</b>
              <input className="pm-input" aria-label={`Texte du lien ${index + 1}`} placeholder="Texte du lien" autoComplete="off" value={link.label} onChange={(event) => onChange(index, "label", event.target.value)} />
              <input className="pm-input" aria-label={`Adresse du lien ${index + 1}`} placeholder="/contact" autoComplete="off" value={link.url} onChange={(event) => onChange(index, "url", event.target.value)} />
              <div className={styles.linkActions}>
                <button type="button" className="pm-icon-btn" aria-label={`Monter ${link.label || "le lien"}`} disabled={index === 0} onClick={() => onMove(index, -1)}>
                  <ArrowUp size={16} aria-hidden />
                </button>
                <button type="button" className="pm-icon-btn" aria-label={`Descendre ${link.label || "le lien"}`} disabled={index === links.length - 1} onClick={() => onMove(index, 1)}>
                  <ArrowDown size={16} aria-hidden />
                </button>
                <button type="button" className={`pm-icon-btn ${styles.bin}`} aria-label={`Supprimer ${link.label || "le lien"}`} disabled={links.length <= 1} onClick={() => onRemove(index)}>
                  <Trash2 size={16} aria-hidden />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <div>
        <button type="button" className="ct-quiet" onClick={onAdd}>
          <Plus aria-hidden="true" /> Ajouter un lien
        </button>
      </div>
    </Group>
  );
}

function MobileMenuSection({ config, onChange }: { config: HeaderConfig; onChange: OnChange }) {
  const menu = config.mobileMenu;
  const update = <Key extends keyof MobileMenuSettings>(key: Key, value: MobileMenuSettings[Key]) =>
    onChange("mobileMenu", { ...menu, [key]: value });

  return (
    <>
      <Group title="Compte" help="Boutons « Connexion » et « Inscription » en haut du menu. Ce réglage vaut aussi pour l'en-tête sur ordinateur.">
        <div className={styles.toggleList}>
          <ToggleRow label="Compte client" help="Connexion, inscription ou nom du client connecté." checked={config.showAccount} onChange={(c) => onChange("showAccount", c)} />
        </div>
      </Group>
      <Group title="Catégories" help="La liste des catégories sous les liens.">
        <div className={styles.toggleList}>
          <ToggleRow label="Afficher les catégories" help="Avec leurs sous-catégories dépliables." checked={menu.showCategories} onChange={(c) => update("showCategories", c)} />
          {menu.showCategories ? (
            <ToggleRow label="Images des catégories" help="Petite vignette devant chaque nom." checked={menu.showCategoryImages} onChange={(c) => update("showCategoryImages", c)} />
          ) : null}
        </div>
        {menu.showCategories ? (
          <div className={styles.formGrid}>
            <Field label="Titre" maxLength={60} value={menu.categoriesTitle} onChange={(v) => update("categoriesTitle", v)} />
            <RangeField label="Nombre de catégories" value={menu.maxCategories} min={1} max={30} suffix="" onChange={(v) => update("maxCategories", v)} />
          </div>
        ) : null}
      </Group>
      <Group title="Service client" help="Téléphone, e-mail et horaires se modifient dans « Barre du haut ».">
        <div className={styles.toggleList}>
          <ToggleRow label="Afficher le bloc contact" help="En bas du menu." checked={menu.showContact} onChange={(c) => update("showContact", c)} />
        </div>
        {menu.showContact ? (
          <div className={styles.formGrid}>
            <Field label="Titre" maxLength={60} value={menu.contactTitle} onChange={(v) => update("contactTitle", v)} />
          </div>
        ) : null}
      </Group>
    </>
  );
}

function ActionsSection({ config, onChange }: { config: HeaderConfig; onChange: OnChange }) {
  return (
    <Group title="Boutons de l'en-tête" help="Activez seulement ce dont vos clients ont besoin.">
      <div className={styles.toggleList}>
        <ToggleRow label="Champ de recherche" help="Permet de chercher une machine, une marque ou une référence." checked={config.showSearch} onChange={(c) => onChange("showSearch", c)} />
        <ToggleRow label="Compte client" help="Lien « Se connecter » ou « Mon compte »." checked={config.showAccount} onChange={(c) => onChange("showAccount", c)} />
        <ToggleRow label="Panier" help="Bouton panier avec le total en cours." checked={config.showCart} onChange={(c) => onChange("showCart", c)} />
        <ToggleRow label="En-tête toujours visible" help="Reste en haut de l'écran quand on fait défiler la page." checked={config.sticky} onChange={(c) => onChange("sticky", c)} />
      </div>
    </Group>
  );
}

/* -------------------------------------------------------------------------- */
/* Fields                                                                     */
/* -------------------------------------------------------------------------- */

function ToggleRow({
  label,
  help,
  checked,
  onChange,
}: {
  label: string;
  help: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} className={styles.toggle} onClick={() => onChange(!checked)}>
      <span>
        <span className={styles.toggleName}>{label}</span>
        <span className={styles.toggleHelp}>{help}</span>
      </span>
      <span className={styles.switch} aria-hidden="true" />
    </button>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className={styles.colorTile}>
      <span className={styles.colorSwatch} style={{ background: value }} />
      <span>
        <span className={styles.colorName}>{label}</span>
        <span className={styles.colorValue}>{value}</span>
      </span>
      <input className={styles.colorInput} type="color" value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} />
    </label>
  );
}

function RangeField({
  label,
  value,
  min,
  max,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className={styles.rangeField}>
      <span className={styles.rangeHead}>
        {label}
        <span className={styles.rangeValue}>{`${value}${suffix}`}</span>
      </span>
      <input className={styles.rangeInput} type="range" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

/* -------------------------------------------------------------------------- */
/* Preview                                                                    */
/* -------------------------------------------------------------------------- */

/** A part of the preview that opens its own settings when clicked. */
function Zone({
  id,
  label,
  activeTab,
  onSelect,
  children,
}: {
  id: TabId;
  label: string;
  activeTab: TabId;
  onSelect: (id: TabId) => void;
  children: React.ReactNode;
}) {
  const isActive = activeTab === id;
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Modifier : ${label}`}
      aria-pressed={isActive}
      className={`${styles.zone} ${isActive ? styles.zoneActive : ""}`}
      onClick={() => onSelect(id)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(id);
        }
      }}>
      <span className={styles.zoneTag}>{label}</span>
      {children}
    </div>
  );
}

function HeaderPreview({
  config,
  activeTab,
  onSelect,
}: {
  config: HeaderConfig;
  activeTab: TabId;
  onSelect: (id: TabId) => void;
}) {
  const cssVars = {
    "--header-bg": config.backgroundColor,
    "--utility-bg": config.utilityColor,
    "--header-text": config.textColor,
    "--header-utility-text": config.utilityTextColor,
    "--header-accent": config.accentColor,
    "--header-height": `${config.headerHeight}px`,
    "--logo-width": `${config.logoWidth}px`,
  } as React.CSSProperties;
  // Editing the mobile menu highlights the same zone as the desktop navigation.
  const navTab: TabId = activeTab === "mobile" ? "mobile" : "desktop";

  return (
    <div className={styles.previewStage}>
      <div className={styles.storeHeader} style={cssVars}>
        <div className={styles.topStripe} aria-hidden="true" />
        {config.showUtilityBar ? (
          <Zone id="promo" label="Barre du haut" activeTab={activeTab} onSelect={onSelect}>
            <div className={styles.utilityBar}>
              <span />
              <span className={styles.utilityMeta}>
                <span><Phone size={13} />{config.phoneNumber}</span>
                <span>Nous contacter</span>
                <span>Aide &amp; SAV</span>
              </span>
            </div>
          </Zone>
        ) : null}

        <div className={styles.mainRow}>
          <Zone id="appearance" label="Logo et couleurs" activeTab={activeTab} onSelect={onSelect}>
            <div className={styles.logo}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={config.logoUrl || "/logo.png"} alt={config.logoAlt} />
            </div>
          </Zone>
          <Zone id="actions" label="Recherche et panier" activeTab={activeTab} onSelect={onSelect}>
            <div className={styles.searchControl}>
              <span className={styles.storeSelector}>TOUT LE MAGASIN <ChevronDown size={12} /></span>
              {config.showSearch ? (
                <span className={styles.searchBox}>
                  Rechercher une machine, une marque, une référence...
                  <Search size={15} />
                </span>
              ) : null}
              {config.showAccount ? (
                <span className={styles.accountPreview}>
                  <User size={17} /> Bonjour<br /><strong>SE CONNECTER</strong>
                </span>
              ) : null}
              {config.showCart ? (
                <span className={styles.cartPreview}>
                  <ShoppingBag size={16} /> Panier<br /><strong>0,00 €</strong>
                </span>
              ) : null}
            </div>
          </Zone>
        </div>

        <Zone id={navTab} label={navTab === "mobile" ? "Menu mobile" : "Menu ordinateur"} activeTab={activeTab} onSelect={onSelect}>
          <div className={styles.navBar}>
            <div className={styles.navLinks}>
              {config.links.slice(0, 5).map((link, index) => (
                <span key={index} className={styles.navLink}>
                  {link.label.trim() || "Lien"}
                </span>
              ))}
            </div>
            <span>Livraison France &amp; Europe</span>
          </div>
        </Zone>
      </div>
    </div>
  );
}

/** Mock-up of the menu that opens on a phone. */
function DrawerPreview({ config }: { config: HeaderConfig }) {
  return (
    <div className={styles.drawerWrap} aria-label="Aperçu du menu mobile">
      <div className={styles.drawer}>
        <div className={styles.drawerTop}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={config.logoUrl || "/logo.png"} alt={config.logoAlt} />
          <X size={18} aria-hidden="true" />
        </div>
        {config.showAccount ? (
          <div className={styles.drawerAccount}>
            <span>Connexion</span>
            <span>Inscription</span>
          </div>
        ) : null}
        <div className={styles.drawerLinks}>
          {config.mobileLinks.map((link, index) => (
            <span key={index}>{link.label.trim() || "Lien"}</span>
          ))}
        </div>
        {config.mobileMenu.showCategories ? (
          <div className={styles.drawerCategories}>
            <strong>{config.mobileMenu.categoriesTitle}</strong>
            {/* The names come from the shop; the mock-up only shows their place. */}
            {Array.from({ length: Math.min(3, config.mobileMenu.maxCategories) }, (_, index) => (
              <span key={index} aria-hidden="true">
                {config.mobileMenu.showCategoryImages ? <i /> : null}
                <b />
              </span>
            ))}
          </div>
        ) : null}
        {config.mobileMenu.showContact ? (
          <div className={styles.drawerFoot}>
            <strong>{config.mobileMenu.contactTitle}</strong>
            <br />
            {config.phoneNumber}
            <br />
            {config.contactEmail}
            <br />
            {config.openingDays} {config.openingTime}–{config.closingTime}
          </div>
        ) : null}
      </div>
    </div>
  );
}
