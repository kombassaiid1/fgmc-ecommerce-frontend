"use client";

import { useState, type ReactNode } from "react";
import { Boxes, Package } from "lucide-react";

import { RichTextEditor } from "@/components/admin/rich-text-editor";
import { BrandCombobox } from "./brand-combobox";

export type CombinationMode = "simple" | "with_combinations";

type BasicFields = {
  reference: string;
  sku: string;
  qty: string;
  price: string;
  taxId: string;
  brandId: string;
  slug: string;
  shortDescription: string;
  description: string;
};

const MODES: Array<{ value: CombinationMode; label: string; help: string; icon: typeof Package }> = [
  { value: "simple", label: "Produit simple", help: "Un seul modèle, un seul stock", icon: Package },
  { value: "with_combinations", label: "Avec combinaisons", help: "Tailles, couleurs…", icon: Boxes },
];

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="pm-field">
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

/** « Paramètres de base » : photos and texts on the left, what is sold (price, stock, shelf) on the right. */
export function BasicTab({
  form,
  onField,
  onSlug,
  mode,
  onMode,
  priceWithTax,
  taxes,
  brands,
  brandsLoading,
  productPath,
  gallery,
  categories,
  links,
}: {
  form: BasicFields;
  onField: (field: keyof BasicFields, value: string) => void;
  onSlug: (value: string) => void;
  mode: CombinationMode;
  onMode: (mode: CombinationMode) => void;
  priceWithTax: number;
  taxes: Array<{ id: string; name: string; rate: number }>;
  brands: Array<{ id: string; title: string }>;
  brandsLoading: boolean;
  productPath: string | null;
  gallery: ReactNode;
  categories: ReactNode;
  links: ReactNode;
}) {
  const [text, setText] = useState<"shortDescription" | "description">("shortDescription");

  const input = (field: keyof BasicFields, inputMode?: "decimal" | "numeric") => (
    <input
      type="text"
      className="pm-input"
      inputMode={inputMode}
      autoComplete="off"
      value={form[field]}
      onChange={(event) => onField(field, event.target.value)}
    />
  );

  return (
    <div className="pe-grid">
      <div className="pe-column">
        <section className="pe-card">{gallery}</section>

        <section className="pe-card">
          <div className="pe-card-head">
            <h2>Textes de la fiche</h2>
            <div className="pm-segments" role="group" aria-label="Texte à modifier">
              <button type="button" aria-pressed={text === "shortDescription"} onClick={() => setText("shortDescription")}>
                Résumé
              </button>
              <button type="button" aria-pressed={text === "description"} onClick={() => setText("description")}>
                Description
              </button>
            </div>
          </div>
          {text === "shortDescription" ? (
            <RichTextEditor
              key="summary"
              label="Résumé"
              value={form.shortDescription}
              onChange={(value) => onField("shortDescription", value)}
              placeholder="Le résumé apparaît en haut de la fiche produit et dans les listes."
              minHeight={150}
            />
          ) : (
            <RichTextEditor
              key="description"
              label="Description"
              allowCards
              value={form.description}
              onChange={(value) => onField("description", value)}
              placeholder="Ajoutez une description détaillée de votre produit."
              minHeight={260}
            />
          )}
        </section>
      </div>

      <div className="pe-column">
        <section className="pe-card">
          <h2>Type de produit</h2>
          <div className="pe-modes" role="radiogroup" aria-label="Type de produit">
            {MODES.map(({ value, label, help, icon: Icon }) => (
              <label key={value} className={mode === value ? "is-on" : undefined}>
                <input type="radio" name="combination-mode" checked={mode === value} onChange={() => onMode(value)} />
                <Icon aria-hidden="true" />
                <strong>{label}</strong>
                <small>{help}</small>
              </label>
            ))}
          </div>
        </section>

        {/* The price, set apart from the other fields. */}
        <section className="pe-tag" aria-label="Prix">
          <p className="pe-tag-total">
            <span>Prix TTC</span>
            <output>{priceWithTax.toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}</output>
          </p>
          <div className="pe-pair">
            <Field label="Prix HT (€)">{input("price", "decimal")}</Field>
            <Field label="Règle de taxe">
              <select className="pm-input" value={form.taxId} onChange={(event) => onField("taxId", event.target.value)}>
                {taxes.length ? null : <option value="">Aucune règle de taxe</option>}
                {taxes.map((tax) => (
                  <option key={tax.id} value={tax.id}>
                    {tax.name} ({tax.rate}%)
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </section>

        <section className="pe-card">
          <h2>Références et stock</h2>
          <div className="pe-pair">
            <Field label="Référence">{input("reference")}</Field>
            <Field label="SKU">{input("sku")}</Field>
          </div>
          {mode === "simple" ? (
            <Field label="Quantité en stock">{input("qty", "numeric")}</Field>
          ) : (
            <p className="pm-muted">Le stock se règle dans l’onglet « Combinaisons ».</p>
          )}
        </section>

        <section className="pe-card">
          <h2>Classement</h2>
          <BrandCombobox
            brands={brands}
            value={form.brandId}
            disabled={brandsLoading || brands.length === 0}
            onChange={(brandId) => onField("brandId", brandId)}
          />
          {categories}
          <Field label="Slug" hint={productPath ?? "Créée à partir du nom du produit."}>
            <input
              type="text"
              className="pm-input"
              autoComplete="off"
              value={form.slug}
              onChange={(event) => onSlug(event.target.value)}
            />
          </Field>
        </section>

        <section className="pe-card">
          <h2>Liens avec d’autres produits</h2>
          {links}
        </section>
      </div>
    </div>
  );
}
