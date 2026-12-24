"use client";

import { useRef, useState, type DragEvent } from "react";
import { Banner, BlockStack, Button, Icon, InlineStack, Spinner, Text } from "@shopify/polaris";
import { CheckIcon, DeleteIcon, PlusIcon, StarIcon, UploadIcon, ViewIcon } from "@shopify/polaris-icons";

import { getImageUrl } from "@/lib/api";
import { uploadMedia, type MediaOwner } from "@/lib/api/media";
import { ImagePromptHelper } from "./image-prompt";
import { QrStamp } from "./qr-stamp";
import styles from "./product-images.module.css";

const ACCEPTED = ["image/jpeg", "image/png", "image/gif", "image/webp"];

/**
 * The product's photos. The first one is the cover, and the order shown here is the one saved.
 * Click selects, drag reorders, files dropped from the computer are uploaded.
 */
export function ProductImages({
  images,
  onChange,
  onReplaced,
  onBrowse,
  onZoom,
  title,
  slug,
  productPath,
  owner,
}: {
  images: string[];
  onChange: (update: (current: string[]) => string[]) => void;
  /** Photos swapped for their QR version (old address -> new address). */
  onReplaced: (replacements: Record<string, string>) => void;
  /** Opens the media library. */
  onBrowse: () => void;
  onZoom: (url: string) => void;
  title: string;
  slug: string;
  productPath: string | null;
  owner: MediaOwner;
}) {
  const [selection, setSelection] = useState<string[]>([]);
  const [dragged, setDragged] = useState<string | null>(null);
  const [filesOver, setFilesOver] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** dragenter / dragleave also fire for every child: count them to know when the pointer really left. */
  const depth = useRef(0);

  // In the order of the photos; removed photos drop out by themselves.
  const selected = images.filter((url) => selection.includes(url));

  const toggle = (url: string) =>
    setSelection((current) => (current.includes(url) ? current.filter((item) => item !== url) : [...current, url]));

  const makeCover = (url: string) => onChange((current) => [url, ...current.filter((item) => item !== url)]);

  const remove = (urls: string[]) => {
    if (urls.length > 1 && !window.confirm(`Retirer ${urls.length} photos de ce produit ?`)) return;
    onChange((current) => current.filter((item) => !urls.includes(item)));
  };

  const move = (from: string, to: string) =>
    onChange((current) => {
      const target = current.indexOf(to);
      if (from === to || target < 0 || !current.includes(from)) return current;
      const next = current.filter((item) => item !== from);
      next.splice(target, 0, from);
      return next;
    });

  const upload = async (files: File[]) => {
    const accepted = files.filter((file) => ACCEPTED.includes(file.type));
    setError(accepted.length < files.length ? "Seules les images JPG, PNG, GIF ou WebP sont acceptées." : null);
    setUploading((count) => count + accepted.length);
    for (const file of accepted) {
      try {
        const media = await uploadMedia({ file, owner });
        onChange((current) => (current.includes(media.url) ? current : [...current, media.url]));
      } catch (cause) {
        setError(cause instanceof Error && cause.message ? cause.message : `« ${file.name} » n'a pas pu être envoyée.`);
      } finally {
        setUploading((count) => count - 1);
      }
    }
  };

  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");
  const dropZone = {
    onDragEnter: (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth.current += 1;
      setFilesOver(true);
    },
    onDragLeave: (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth.current -= 1;
      if (depth.current <= 0) setFilesOver(false);
    },
    onDragOver: (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    },
    onDrop: (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth.current = 0;
      setFilesOver(false);
      void upload(Array.from(event.dataTransfer.files));
    },
  };

  return (
    <section className={`${styles.gallery} ${filesOver ? styles.over : ""}`} aria-label="Photos du produit" {...dropZone}>
      <BlockStack gap="050">
        <InlineStack gap="200" blockAlign="center">
          <Text as="h3" variant="headingMd">
            Photos du produit
          </Text>
          {images.length ? (
            <Text as="span" variant="bodySm" tone="subdued">
              {`${images.length} photo${images.length > 1 ? "s" : ""}`}
            </Text>
          ) : null}
        </InlineStack>
        <Text as="p" variant="bodySm" tone="subdued">
          Carrées (1:1), 1500 × 1500 px conseillé, 1000 × 1000 px au minimum.
        </Text>
      </BlockStack>

      {error ? <Banner tone="critical" title={error} onDismiss={() => setError(null)} /> : null}

      {images.length === 0 && uploading === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon}>
            <Icon source={UploadIcon} />
          </span>
          <Text as="p" variant="headingSm">
            Glissez vos photos ici
          </Text>
          <Text as="p" variant="bodySm" tone="subdued">
            JPG, PNG, GIF ou WebP
          </Text>
          <Button icon={PlusIcon} onClick={onBrowse}>
            Choisir des photos
          </Button>
        </div>
      ) : (
        <>
          <div className={styles.toolbar}>
            {selected.length ? (
              <>
                <Text as="span" fontWeight="semibold">
                  {`${selected.length} sélectionnée${selected.length > 1 ? "s" : ""}`}
                </Text>
                <QrStamp
                  imageUrls={selected}
                  title={title}
                  slug={slug}
                  productPath={productPath}
                  owner={owner}
                  onReplace={(replacements) => {
                    // Same places in the list, so the cover stays the cover.
                    const swap = (url: string) => replacements[url] ?? url;
                    onChange((current) => current.map(swap));
                    setSelection((current) => current.map(swap));
                    onReplaced(replacements);
                  }}
                />
                <Button icon={DeleteIcon} tone="critical" onClick={() => remove(selected)}>
                  Retirer
                </Button>
                <span className={styles.spacer} />
                {selected.length < images.length ? (
                  <Button variant="plain" onClick={() => setSelection(images)}>
                    Tout sélectionner
                  </Button>
                ) : null}
                <Button variant="plain" onClick={() => setSelection([])}>
                  Désélectionner
                </Button>
              </>
            ) : (
              <>
                <Text as="span" variant="bodySm" tone="subdued">
                  Cliquez sur des photos pour les sélectionner. Glissez-les pour changer l&apos;ordre.
                </Text>
                <span className={styles.spacer} />
                <Button variant="plain" onClick={() => setSelection(images)}>
                  Tout sélectionner
                </Button>
              </>
            )}
          </div>

          <ul className={styles.grid}>
            {images.map((url, index) => {
              const isSelected = selected.includes(url);
              const name = `photo ${index + 1}`;
              return (
                <li
                  key={url}
                  className={`${styles.tile} ${isSelected ? styles.selected : ""} ${dragged === url ? styles.dragged : ""}`}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", url); // Firefox needs data to start a drag.
                    setDragged(url);
                  }}
                  onDragOver={(event) => {
                    if (dragged) event.preventDefault();
                  }}
                  onDrop={(event) => {
                    if (!dragged) return;
                    event.preventDefault();
                    move(dragged, url);
                    setDragged(null);
                  }}
                  onDragEnd={() => setDragged(null)}
                >
                  <button type="button" className={styles.photo} aria-pressed={isSelected} aria-label={`Sélectionner la ${name}`} onClick={() => toggle(url)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={getImageUrl(url)} alt="" draggable={false} />
                  </button>
                  <span className={styles.check} aria-hidden="true">
                    {isSelected ? <Icon source={CheckIcon} /> : null}
                  </span>
                  {index === 0 ? <span className={styles.cover}>Couverture</span> : null}
                  <span className={styles.actions}>
                    <button type="button" title="Agrandir" aria-label={`Agrandir la ${name}`} onClick={() => onZoom(url)}>
                      <Icon source={ViewIcon} />
                    </button>
                    {index > 0 ? (
                      <button type="button" title="Mettre en couverture" aria-label={`Mettre la ${name} en couverture`} onClick={() => makeCover(url)}>
                        <Icon source={StarIcon} />
                      </button>
                    ) : null}
                    <button type="button" title="Retirer" aria-label={`Retirer la ${name}`} onClick={() => remove([url])}>
                      <Icon source={DeleteIcon} />
                    </button>
                  </span>
                </li>
              );
            })}
            {Array.from({ length: uploading }, (_, index) => (
              <li key={`uploading-${index}`} className={`${styles.tile} ${styles.loading}`}>
                <Spinner size="small" accessibilityLabel="Envoi de la photo" />
              </li>
            ))}
            <li>
              <button type="button" className={styles.add} onClick={onBrowse}>
                <Icon source={PlusIcon} />
                <span>Ajouter</span>
              </button>
            </li>
          </ul>
        </>
      )}

      <ImagePromptHelper />
    </section>
  );
}
