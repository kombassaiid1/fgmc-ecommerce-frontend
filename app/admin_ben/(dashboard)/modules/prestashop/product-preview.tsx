import { useState } from "react";
import { Badge, Banner, BlockStack, InlineStack, Text } from "@shopify/polaris";

import styles from "./prestashop.module.css";
import { ProductImage, Stock } from "./ui";

type Props = {
  id: string;
  title: string;
  shortDescription: string;
  reference: string;
  priceHT: string;
  taxRate: number | null;
  brand: string;
  categories: string[];
  imageId: string;
  imageIds: string[];
  features: number;
  combinations: number;
  quantity: string;
  stockKnown: boolean;
  active: boolean;
  storeTitle: string | null;
};

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

export function formatPrice(value: string) {
  const amount = Number(value);
  return value !== "" && Number.isFinite(amount) ? euros.format(amount) : "—";
}

const count = (total: number, one: string, many: string) => `${total} ${total > 1 ? many : one}`;

/** What the product is, then what importing it will do, in the shopkeeper's words. */
export function ProductPreview({ preview }: { preview: Props }) {
  const [imageId, setImageId] = useState(preview.imageId || preview.imageIds[0] || "");
  const price = Number(preview.priceHT);
  const taxed = preview.taxRate !== null && Number.isFinite(price);

  return (
    <BlockStack gap="400">
      <Banner tone={preview.storeTitle ? "warning" : "info"}>
        <p>
          {preview.storeTitle
            ? `Déjà dans votre boutique sous le nom « ${preview.storeTitle} ». L’importer mettra ce produit à jour.`
            : "Pas encore dans votre boutique. L’importer créera un nouveau produit."}
        </p>
        {!preview.active && <p>Il est désactivé sur PrestaShop. À l’import, choisissez « brouillon » pour le garder caché.</p>}
      </Banner>

      <div className={styles.previewTop}>
        <BlockStack gap="200">
          <ProductImage productId={preview.id} imageId={imageId} large />
          {preview.imageIds.length > 1 && (
            <div className={styles.thumbs} role="group" aria-label="Photos du produit">
              {preview.imageIds.map((id, index) => (
                <button key={id} type="button" className={styles.thumb} aria-pressed={id === imageId} aria-label={`Photo ${index + 1}`} onClick={() => setImageId(id)}>
                  <ProductImage productId={preview.id} imageId={id} />
                </button>
              ))}
            </div>
          )}
        </BlockStack>

        <BlockStack gap="400">
          <BlockStack gap="100">
            <Text as="p" variant="heading2xl">
              {taxed ? `${euros.format(price * (1 + (preview.taxRate as number) / 100))} TTC` : `${formatPrice(preview.priceHT)} HT`}
            </Text>
            <Text as="p" tone="subdued">
              {taxed ? `${formatPrice(preview.priceHT)} HT, TVA ${preview.taxRate?.toLocaleString("fr-FR")} %` : "Taux de TVA non lisible dans PrestaShop."}
            </Text>
          </BlockStack>
          <InlineStack gap="200">
            <Stock quantity={preview.quantity} known={preview.stockKnown} />
            {preview.active ? <Badge tone="success">Activé sur PrestaShop</Badge> : <Badge tone="warning">Désactivé sur PrestaShop</Badge>}
          </InlineStack>
          <dl className={styles.facts}>
            <div><dt>Marque</dt><dd>{preview.brand || "Sans marque"}</dd></div>
            <div><dt>Référence</dt><dd>{preview.reference || "Aucune"}</dd></div>
          </dl>
          <BlockStack gap="100">
            <Text as="h3" variant="headingSm">Rangé dans</Text>
            <InlineStack gap="100">
              {preview.categories.length ? preview.categories.map((name, index) => <Badge key={`${index}-${name}`}>{name}</Badge>) : <Text as="span" tone="subdued">Aucune catégorie</Text>}
            </InlineStack>
          </BlockStack>
        </BlockStack>
      </div>

      <div className={styles.box}>
        <Text as="h3" variant="headingSm">Ce qui sera importé</Text>
        <ul>
          <li>{preview.imageIds.length ? count(preview.imageIds.length, "photo", "photos") : "Aucune photo"}</li>
          <li>Le nom, le prix, le stock et les descriptions</li>
          <li>{preview.brand ? "La marque et les catégories" : "Les catégories"}</li>
          {preview.features > 0 && <li>{count(preview.features, "caractéristique", "caractéristiques")}</li>}
          <li>{preview.combinations ? count(preview.combinations, "déclinaison (taille, couleur…)", "déclinaisons (taille, couleur…)") : "Aucune déclinaison : produit en version unique"}</li>
        </ul>
      </div>

      {preview.shortDescription && (
        <BlockStack gap="100">
          <Text as="h3" variant="headingSm">Description courte (texte écrit dans PrestaShop)</Text>
          <Text as="p">{preview.shortDescription.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ")}</Text>
        </BlockStack>
      )}
    </BlockStack>
  );
}
