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

/** « Ajouter QR code + adresse » : the selected photo is replaced by its version with them (the original stays in the media library). */
export function QrStamp({
  imageUrl,
  title,
  slug,
  productPath,
  owner,
  onReplace,
}: {
  imageUrl: string;
  title: string;
  slug: string;
  /** Shop path of the product; null without a slug. */
  productPath: string | null;
  owner: MediaOwner;
  /** Puts the uploaded picture where the selected photo was. */
  onReplace: (url: string) => void;
}) {
  const [result, setResult] = useState<{ blob: Blob; preview: string } | null>(null);
  const [busy, setBusy] = useState<"creating" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ready = Boolean(title.trim() && slug.trim() && productPath);
  const productUrl = `${QR_ORIGIN}${productPath ?? ""}`;
  const fileName = `${slug.trim()}-qr.jpg`;
  const fail = (cause: unknown, fallback: string) => setError(cause instanceof Error && cause.message ? cause.message : fallback);

  const close = () => {
    if (result) URL.revokeObjectURL(result.preview);
    setResult(null);
    setError(null);
  };

  const create = async () => {
    if (!ready) return;
    setBusy("creating");
    setError(null);
    try {
      const blob = await stamp(imageUrl, productUrl);
      setResult({ blob, preview: URL.createObjectURL(blob) });
    } catch (cause) {
      fail(cause, "L'image n'a pas pu être créée.");
    } finally {
      setBusy(null);
    }
  };

  const add = async () => {
    if (!result) return;
    setBusy("saving");
    setError(null);
    try {
      const media = await uploadMedia({
        file: new File([result.blob], fileName, { type: "image/jpeg" }),
        altText: title.trim(),
        owner,
      });
      onReplace(media.url);
      close();
    } catch (cause) {
      fail(cause, "L'image n'a pas pu être enregistrée.");
    } finally {
      setBusy(null);
    }
  };

  const download = () => {
    if (!result) return;
    const link = document.createElement("a");
    link.href = result.preview;
    link.download = fileName;
    link.click();
  };

  return (
    <BlockStack gap="100">
      <InlineStack>
        <Button onClick={() => void create()} loading={busy === "creating"} disabled={!ready}>
          Ajouter QR code + adresse
        </Button>
      </InlineStack>
      {!ready ? (
        <Text as="p" variant="bodySm" tone="subdued">
          Saisissez d&apos;abord le titre et le slug du produit.
        </Text>
      ) : null}
      {error && !result ? (
        <Text as="p" variant="bodySm" tone="critical">
          {error}
        </Text>
      ) : null}

      {result ? (
        <Modal
          open
          onClose={close}
          title="Photo avec QR code"
          primaryAction={{ content: "Remplacer la photo", onAction: () => void add(), loading: busy === "saving" }}
          secondaryActions={[{ content: "Télécharger", onAction: download }, { content: "Annuler", onAction: close }]}
        >
          <Modal.Section>
            <BlockStack gap="200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={result.preview} alt="Aperçu avec QR code" style={{ width: "100%", maxWidth: 420, margin: "0 auto", border: "1px solid var(--p-color-border)" }} />
              <Text as="p" variant="bodySm" tone="subdued">
                {`Le QR code ouvre : ${productUrl}`}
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
