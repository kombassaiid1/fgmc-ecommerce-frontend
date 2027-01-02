import { FieldLabel, type ComponentConfig, type CustomField } from "@puckeditor/core";
import { useQuery } from "@tanstack/react-query";

import { getCategories } from "@/lib/api/categories";

import { categoryOptions } from "../featured-products/featured-products.config";
import { colorField } from "../fields";
import { mediaImageField } from "../media-image-field";
import { PRODUCT_SHOWCASE_DEFAULTS, ProductShowcase, type ProductShowcaseProps } from "./product-showcase";

function CategorySelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { data = [], isLoading } = useQuery({
    queryKey: ["navbar-categories"],
    queryFn: () => getCategories(),
    staleTime: 60_000,
  });
  return (
    <FieldLabel label="Catégorie (si « Une catégorie »)">
      <select
        aria-label="Catégorie"
        value={value ?? ""}
        disabled={isLoading}
        onChange={(event) => onChange(event.target.value)}
        style={{ width: "100%", height: 36, padding: "0 8px", border: "1px solid #d5dadf", borderRadius: 3, background: "#fff", font: "inherit", fontSize: 13 }}>
        {categoryOptions(data).map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </FieldLabel>
  );
}

const categoryField: CustomField<string> = {
  type: "custom",
  render: ({ value, onChange }) => <CategorySelect value={value} onChange={onChange} />,
};

export const productShowcaseBlock: ComponentConfig<ProductShowcaseProps> = {
  label: "Bannière et produits",
  defaultProps: PRODUCT_SHOWCASE_DEFAULTS,

  fields: {
    bannerImage: mediaImageField("Image publicitaire", "Format vertical conseillé, environ 900 × 2000 px avec 2 lignes (les bords sont rognés si besoin)."),
    bannerAlt: { type: "text", label: "Description de l’image" },
    bannerHref: { type: "text", label: "Lien de l’image (ex. /cameras)" },
    bannerSide: {
      type: "radio",
      label: "Position de l’image",
      options: [
        { label: "Gauche", value: "left" },
        { label: "Droite", value: "right" },
      ],
    },
    tabs: {
      type: "array",
      label: "Onglets",
      min: 1,
      max: 5,
      defaultItemProps: { label: "Nouvel onglet", source: "newest", categoryId: "" },
      getItemSummary: (item) => item.label || "Onglet",
      arrayFields: {
        label: { type: "text", label: "Nom de l’onglet" },
        source: {
          type: "select",
          label: "Produits affichés",
          options: [
            { label: "Les plus vendus", value: "bestsellers" },
            { label: "Les plus récents", value: "newest" },
            { label: "Une catégorie (ordre « Classer les produits »)", value: "category" },
            { label: "Produits en promotion", value: "offers" },
          ],
        },
        categoryId: categoryField,
      },
    },
    columns: {
      type: "radio",
      label: "Produits par ligne (ordinateur)",
      options: [
        { label: "3", value: 3 },
        { label: "4", value: 4 },
        { label: "5", value: 5 },
      ],
    },
    rows: {
      type: "radio",
      label: "Nombre de lignes",
      options: [
        { label: "1", value: 1 },
        { label: "2", value: 2 },
        { label: "3", value: 3 },
      ],
    },
    accentColor: colorField("Couleur des onglets, prix et remises", "#d6202e"),
    background: colorField("Arrière-plan", "#ffffff"),
    maxWidth: { type: "number", label: "Largeur maximale (px)", min: 600, max: 2400 },
  },

  render: ({ puck, ...props }) => <ProductShowcase {...props} isEditing={puck.isEditing} />,
};
