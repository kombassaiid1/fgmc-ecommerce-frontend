"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink, FileUp, LoaderCircle, Trash2, X } from "lucide-react";
import { uploadMedia, type MediaOwner } from "@/lib/api/media";
import type { ProductAttachment } from "@/lib/api/products";

type Props = {
  value: ProductAttachment[];
  onChange: (next: ProductAttachment[]) => void;
  /** Documents are filed in this item's Documents folder. */
  owner?: MediaOwner;
};

function formatSize(bytes?: number) {
  if (!bytes) return "";
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} Mo`
    : `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}

export function AttachmentsEditor({ value, onChange, owner }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // The list as it is now: it can be reordered or renamed while files are uploading.
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  const move = (index: number, step: -1 | 1) => {
    const next = [...value];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    onChange(next);
  };

  const update = (index: number, patch: Partial<ProductAttachment>) =>
    onChange(value.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setError(null);
    const added: ProductAttachment[] = [];
    const rejected: string[] = [];
    for (const file of Array.from(files)) {
      const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
      if (!isPdf) {
        rejected.push(`${file.name} (PDF uniquement)`);
        continue;
      }
      try {
        const media = await uploadMedia({ file, owner }, { fileSize: file.size });
        added.push({
          name: file.name.replace(/\.pdf$/i, ""),
          url: media.url,
          size: file.size,
          isPublic: true,
        });
      } catch (uploadError) {
        rejected.push(
          `${file.name} (${uploadError instanceof Error ? uploadError.message : "échec"})`,
        );
      }
    }
    if (added.length) onChange([...latest.current, ...added]);
    if (rejected.length) setError(`Fichiers non ajoutés : ${rejected.join(", ")}`);
    setUploading(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  // The whole area is the button, and files can be dropped on it.
  const drop = (
    <button
      type="button"
      className={`pe-drop${value.length ? " is-slim" : ""}${dragging ? " is-over" : ""}`}
      disabled={uploading}
      aria-busy={uploading}
      onClick={() => inputRef.current?.click()}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!uploading) void handleFiles(event.dataTransfer.files);
      }}
    >
      {uploading ? <LoaderCircle className="pm-spin" aria-hidden="true" /> : <FileUp aria-hidden="true" />}
      <strong>{uploading ? "Envoi en cours…" : "Ajouter des PDF"}</strong>
      <small>Cliquez, ou glissez vos fichiers ici.</small>
    </button>
  );

  return (
    <section className="pe-card">
      <h2>Pièces jointes</h2>
      <p className="pm-muted">Des fichiers PDF (fiche technique, notice…) à télécharger depuis la fiche produit.</p>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        onChange={(event) => void handleFiles(event.target.files)}
      />
      {error ? (
        <p className="pm-alert pe-alert-close" role="alert">
          <span>{error}</span>
          <button type="button" className="pm-icon-btn" aria-label="Fermer le message" onClick={() => setError(null)}>
            <X aria-hidden="true" />
          </button>
        </p>
      ) : null}
      {value.length > 1 ? <p className="pm-muted">La fiche produit les affiche dans cet ordre : le premier s’ouvre par défaut.</p> : null}
      {value.length ? (
        <ol className="pe-files">
          {value.map((item, index) => (
            // The same file can be added twice: count the earlier copies to keep keys unique.
            <li key={`${item.url}-${value.slice(0, index).filter((other) => other.url === item.url).length}`}>
              <span className="pe-order">
                <button type="button" className="pm-icon-btn" disabled={index === 0} aria-label={`Monter ${item.name}`} onClick={() => move(index, -1)}>
                  <ChevronUp aria-hidden="true" />
                </button>
                <span className={index === 0 ? "is-first" : undefined}>{index + 1}</span>
                <button type="button" className="pm-icon-btn" disabled={index === value.length - 1} aria-label={`Descendre ${item.name}`} onClick={() => move(index, 1)}>
                  <ChevronDown aria-hidden="true" />
                </button>
              </span>
              <div>
                <label className="pm-field">
                  <span>Nom de l’onglet</span>
                  <input type="text" className="pm-input" autoComplete="off" value={item.name} onChange={(event) => update(index, { name: event.target.value })} />
                </label>
                <label className="pe-check-line">
                  <input type="checkbox" className="pm-check" checked={item.isPublic !== false} onChange={(event) => update(index, { isPublic: event.target.checked })} />
                  Public (visible par tous les visiteurs)
                </label>
                <p className="pm-muted">
                  {item.isPublic === false
                    ? "Téléchargeable uniquement par le client après la livraison de sa commande."
                    : "Décochez pour réserver ce PDF aux clients dont la commande est livrée."}
                </p>
                <a href={item.url} target="_blank" rel="noopener noreferrer" className="pm-link">
                  <ExternalLink aria-hidden="true" /> Ouvrir le PDF {formatSize(item.size)}
                </a>
              </div>
              <button type="button" className="pm-icon-btn" aria-label={`Supprimer ${item.name}`} onClick={() => onChange(value.filter((_, i) => i !== index))}>
                <Trash2 aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      {drop}
    </section>
  );
}
