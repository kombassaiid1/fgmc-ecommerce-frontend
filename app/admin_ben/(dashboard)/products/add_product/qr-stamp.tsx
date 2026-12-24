"use client";

import { useState } from "react";
import { BlockStack, Button, InlineStack, Modal, Text } from "@shopify/polaris";
import QRCode from "qrcode";

import { getImageUrl } from "@/lib/api";
import { uploadMedia, type MediaOwner } from "@/lib/api/media";

/** Written on the picture. */
const SHOP_ADDRESS = "www.fgmc.pro";
/** Where the QR code leads. */
const QR_ORIGIN = "https://francegeneralmachinesacoudre.fr";

const SIZE = 1500;
/** Strip under the photo holding the address. */
const BAND = 130;
const QR_SIZE = 270;
const MARGIN = 30;

/** Pictures made here are uploaded as « …-qr.jpg », and the backend keeps that ending in their address. */
const isStamped = (url: string) => /-qr\.(jpe?g|png|webp)(\?.*)?$/i.test(url);

/** A square copy of the photo: QR code to the product in the top left corner, shop address centred below. */
async function stamp(imageUrl: string, productUrl: string): Promise<Blob> {
  // Read as a file first: drawing a picture straight from another address would forbid saving the canvas.
  const response = await fetch(getImageUrl(imageUrl));
  if (!response.ok) throw new Error("La photo n'a pas pu être lue.");
  const photo = await createImageBitmap(await response.blob());

  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Votre navigateur ne permet pas de créer l'image.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, SIZE, SIZE);

  const scale = Math.min((SIZE - MARGIN * 2) / photo.width, (SIZE - BAND - MARGIN) / photo.height);
  const width = photo.width * scale;
  const height = photo.height * scale;
  context.drawImage(photo, (SIZE - width) / 2, MARGIN + (SIZE - BAND - MARGIN - height) / 2, width, height);
  photo.close();

  // Drawn over the photo's corner, on its own white square so that it stays readable.
  const code = document.createElement("canvas");
  await QRCode.toCanvas(code, productUrl, { width: QR_SIZE, margin: 2, errorCorrectionLevel: "M" });
  context.drawImage(code, MARGIN, MARGIN, QR_SIZE, QR_SIZE);

  context.fillStyle = "#153675";
  context.font = "bold 72px Arial, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(SHOP_ADDRESS, SIZE / 2, SIZE - BAND / 2);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("L'image n'a pas pu être créée."))), "image/jpeg", 0.92),
  );
}

type Result = { source: string; blob: Blob; preview: string; fileName: string };

/**
 * « Ajouter QR code + adresse » : each selected photo is replaced by its version with them
 * (the originals are deleted once the product is saved). Photos that already have them are left alone.
 */
export function QrStamp({
  imageUrls,
  title,
  slug,
  productPath,
  owner,
  onReplace,
}: {
  imageUrls: string[];
  title: string;
  slug: string;
  /** Shop path of the product; null without a slug. */
  productPath: string | null;
  owner: MediaOwner;
  /** Puts each uploaded picture where its original was (old address -> new address). */
  onReplace: (replacements: Record<string, string>) => void;
}) {
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState<"creating" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const todo = imageUrls.filter((url) => !isStamped(url));
  const hasName = Boolean(title.trim() && slug.trim() && productPath);
  const ready = hasName && todo.length > 0;
  const productUrl = `${QR_ORIGIN}${productPath ?? ""}`;
  const several = imageUrls.length > 1;
  const message = (cause: unknown, fallback: string) => (cause instanceof Error && cause.message ? cause.message : fallback);

  const close = () => {
    results.forEach((result) => URL.revokeObjectURL(result.preview));
    setResults([]);
    setError(null);
  };

  const create = async () => {
    if (!ready) return;
    setBusy("creating");
    setError(null);
    const made: Result[] = [];
    try {
      // One after the other: decoding several large photos at once can freeze the page.
      for (const [index, source] of todo.entries()) {
        const blob = await stamp(source, productUrl);
        const number = todo.length > 1 ? `-${index + 1}` : "";
        made.push({ source, blob, preview: URL.createObjectURL(blob), fileName: `${slug.trim()}${number}-qr.jpg` });
      }
      setResults(made);
    } catch (cause) {
      made.forEach((result) => URL.revokeObjectURL(result.preview));
      setError(message(cause, "L'image n'a pas pu être créée."));
    } finally {
      setBusy(null);
    }
  };

  const replace = async () => {
    setBusy("saving");
    setError(null);
    const replacements: Record<string, string> = {};
    let failure: string | null = null;
    for (const result of results) {
      try {
        const media = await uploadMedia({
          file: new File([result.blob], result.fileName, { type: "image/jpeg" }),
          altText: title.trim(),
          owner,
        });
        replacements[result.source] = media.url;
      } catch (cause) {
        failure = message(cause, "L'image n'a pas pu être enregistrée.");
        break;
      }
    }
    setBusy(null);
    // What was uploaded is kept, so trying again only sends the rest.
    if (Object.keys(replacements).length) onReplace(replacements);
    if (failure) {
      results.filter((result) => replacements[result.source]).forEach((result) => URL.revokeObjectURL(result.preview));
      setResults(results.filter((result) => !replacements[result.source]));
      setError(failure);
    } else {
      close();
    }
  };

  const download = () => {
    for (const result of results) {
      const link = document.createElement("a");
      link.href = result.preview;
      link.download = result.fileName;
      link.click();
    }
  };

  return (
    <BlockStack gap="100">
      <InlineStack>
        <Button onClick={() => void create()} loading={busy === "creating"} disabled={!ready}>
          {several && todo.length > 0 ? `Ajouter QR code + adresse (${todo.length})` : "Ajouter QR code + adresse"}
        </Button>
      </InlineStack>
      {!hasName ? (
        <Text as="p" variant="bodySm" tone="subdued">
          Saisissez d&apos;abord le titre et le slug du produit.
        </Text>
      ) : todo.length < imageUrls.length ? (
        <Text as="p" variant="bodySm" tone="subdued">
          {!several
            ? "Cette photo a déjà le QR code et l'adresse."
            : todo.length === 0
              ? "Ces photos ont déjà le QR code et l'adresse."
              : `${imageUrls.length - todo.length} photo(s) ont déjà le QR code : elles ne changent pas.`}
        </Text>
      ) : null}
      {error && results.length === 0 ? (
        <Text as="p" variant="bodySm" tone="critical">
          {error}
        </Text>
      ) : null}

      {results.length > 0 ? (
        <Modal
          open
          onClose={close}
          title={results.length > 1 ? `${results.length} photos avec QR code` : "Photo avec QR code"}
          primaryAction={{
            content: results.length > 1 ? `Remplacer les ${results.length} photos` : "Remplacer la photo",
            onAction: () => void replace(),
            loading: busy === "saving",
          }}
          secondaryActions={[{ content: "Télécharger", onAction: download }, { content: "Annuler", onAction: close }]}
        >
          <Modal.Section>
            <BlockStack gap="200">
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
                {results.map((result) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={result.source}
                    src={result.preview}
                    alt="Aperçu avec QR code"
                    style={{ width: results.length > 1 ? 180 : "100%", maxWidth: 420, border: "1px solid var(--p-color-border)" }}
                  />
                ))}
              </div>
              <Text as="p" variant="bodySm" tone="subdued">
                {`Le QR code ouvre : ${productUrl}`}
              </Text>
              <Text as="p" variant="bodySm" tone="caution">
                Quand vous enregistrez le produit, la photo sans QR code est supprimée définitivement du stockage, sauf si elle sert ailleurs sur le site.
              </Text>
              {error ? (
                <Text as="p" tone="critical">
                  {error}
                </Text>
              ) : null}
            </BlockStack>
          </Modal.Section>
        </Modal>
      ) : null}
    </BlockStack>
  );
}
