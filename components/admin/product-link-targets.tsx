"use client";

import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";

import { SparePartsDialog } from "@/app/admin_ben/(dashboard)/products/spare-parts-dialog";
import { getProductForAdmin } from "@/lib/api/products";

type Props = {
  label: string;
  helpText: string;
  /** Ids of the other products this one is attached to. */
  value: string[];
  onChange: (ids: string[]) => void;
  excludeId?: string | null;
  /** Categories in tree order, to filter the list. */
  categories: Array<{ id: string; title: string; depth: number }>;
};

/** Chooses the products on whose page the edited product must be listed. */
export function ProductLinkTargets({ label, helpText, value, onChange, excludeId, categories }: Props) {
  const [open, setOpen] = useState(false);
  const [titles, setTitles] = useState<Record<string, string>>({});

  useEffect(() => {
    const missing = value.filter((id) => !(id in titles));
    if (missing.length === 0) return;
    let active = true;
    void Promise.allSettled(missing.map((id) => getProductForAdmin(id))).then((settled) => {
      if (!active) return;
      setTitles((current) => {
        const next = { ...current };
        settled.forEach((entry, index) => {
          next[missing[index]] = entry.status === "fulfilled" ? entry.value.title : "Produit introuvable";
        });
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, [value, titles]);

  return (
    <div className="pe-links">
      <div className="pe-links-head">
        <strong>{label}</strong>
        <button type="button" className="pm-btn" onClick={() => setOpen(true)} aria-label={`Choisir les produits : ${label}`}>
          <Plus aria-hidden="true" />
          Choisir
        </button>
      </div>
      {value.length ? (
        <ul className="pm-chips">
          {value.map((id) => (
            <li key={id}>
              {titles[id] ?? "Chargement…"}
              <button type="button" aria-label={`Retirer ${titles[id] ?? "ce produit"}`} onClick={() => onChange(value.filter((other) => other !== id))}>
                <X aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="pm-muted">{helpText}</p>
      {open ? (
        <SparePartsDialog
          title={label}
          productId={excludeId}
          initialIds={value}
          saveLabel="Terminé"
          categories={categories}
          onClose={() => setOpen(false)}
          onSave={(ids) => {
            onChange(ids);
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
