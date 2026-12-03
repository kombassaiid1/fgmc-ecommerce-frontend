import { FieldLabel, type ComponentConfig, type CustomField } from "@puckeditor/core";
import { useQuery } from "@tanstack/react-query";

import { getCategories, type Category } from "@/lib/api/categories";

import { colorField, yesNoOptions } from "../fields";
import { mediaImageField } from "../media-image-field";
import { CATEGORY_SLIDER_DEFAULTS, CategorySlider, type CategorySliderProps } from "./category-slider";

/** Indented category list, in the shop's order (parents first). */
function categoryOptions(categories: Category[], emptyLabel: string) {
  const byParent = new Map<string, Category[]>();
  for (const category of categories) {
    const key = category.parentCategoryId ?? "__root__";
    byParent.set(key, [...(byParent.get(key) ?? []), category]);
  }
  const rank = (category: Category) => category.position ?? Number.MAX_SAFE_INTEGER;
  const options: Array<{ label: string; value: string }> = [{ label: emptyLabel, value: "" }];
  const walk = (parentKey: string, depth: number, seen: Set<string>) => {
    const children = [...(byParent.get(parentKey) ?? [])].sort(
      (a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, "fr"),
    );
    for (const child of children) {
      if (seen.has(child.id)) continue;
      options.push({ label: `${"— ".repeat(depth)}${child.title}`, value: child.id });
      walk(child.id, depth + 1, new Set(seen).add(child.id));
    }
  };
  walk("__root__", 0, new Set());
  return options;
}

function CategorySelect({
  value,
  onChange,
  label,
  emptyLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  emptyLabel: string;
}) {
  const { data = [], isLoading } = useQuery({
    queryKey: ["navbar-categories"],
    queryFn: () => getCategories(),
    staleTime: 60_000,
  });
  return (
    <FieldLabel label={label}>
      <select
        aria-label={label}
        value={value ?? ""}
        disabled={isLoading}
        onChange={(event) => onChange(event.target.value)}
        style={{ width: "100%", height: 36, padding: "0 8px", border: "1px solid #d5dadf", borderRadius: 3, background: "#fff", font: "inherit", fontSize: 13 }}
      >
        {categoryOptions(data, emptyLabel).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldLabel>
  );
}

function categorySelectField(label: string, emptyLabel: string): CustomField<string> {
  return {
    type: "custom",
    label,
    render: ({ value, onChange, field }) => (
      <CategorySelect value={value} onChange={onChange} label={field.label ?? label} emptyLabel={emptyLabel} />
    ),
  };
}

/**
 * Puck definition of « Slider de catégories »: round category pictures with
 * their names, in a strip that slides. Categories are picked one by one, or
 * follow the category tree (the sub-categories of a chosen category).
 */
export const categorySliderBlock: ComponentConfig<CategorySliderProps> = {
  label: "Slider de catégories",
  defaultProps: CATEGORY_SLIDER_DEFAULTS,

  fields: {
    // ---- Content
    title: { type: "text", label: "Titre de la section (vide = aucun)" },
    items: {
      type: "array",
      label: "Catégories (vide = automatique)",
      getItemSummary: (item) => item.label || "Catégorie",
      defaultItemProps: { categoryId: "", imageUrl: "", color: "", label: "" },
      arrayFields: {
        categoryId: categorySelectField("Catégorie", "Choisir une catégorie"),
        label: { type: "text", label: "Nom affiché (vide = nom de la catégorie)" },
        imageUrl: mediaImageField(
          "Image (vide = image de la catégorie)",
          "Taille recommandée : 400 × 400 px, PNG détouré sur fond transparent.",
        ),
        color: colorField("Couleur du cercle", "Automatique"),
      },
    },
    parentCategoryId: categorySelectField(
      "Mode automatique : sous-catégories de",
      "Catégories principales",
    ),
    maxCategories: { type: "number", label: "Nombre maximum (mode automatique)", min: 1, max: 60 },
    columns: {
      type: "select",
      label: "Catégories visibles (ordinateur)",
      options: [6, 8, 10].map((n) => ({ label: String(n), value: n })),
    },
    mobileColumns: {
      type: "radio",
      label: "Catégories visibles (mobile)",
      options: [
        { label: "3", value: 3 },
        { label: "4", value: 4 },
      ],
    },
    autoplaySeconds: { type: "number", label: "Défilement auto (secondes, 0 = arrêt)", min: 0, max: 30 },
    showArrows: { type: "radio", label: "Flèches", options: yesNoOptions },

    // ---- Style
    circleSize: { type: "number", label: "Taille des cercles (px)", min: 56, max: 200 },
    imageFit: {
      type: "radio",
      label: "Image dans le cercle",
      options: [
        { label: "Entière", value: "contain" },
        { label: "Remplir", value: "cover" },
      ],
    },
    textColor: colorField("Couleur du texte", "#0f1f45"),
    background: colorField("Arrière-plan", "#ffffff"),
    maxWidth: { type: "number", label: "Largeur maximale (px)", min: 600, max: 2400 },
  },

  render: ({ puck, ...props }) => <CategorySlider {...props} isEditing={puck.isEditing} />,
};
