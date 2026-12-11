"use client";

import { useEffect, useState } from "react";
import { BlockStack, Button, InlineStack, Modal, Tag, Text } from "@shopify/polaris";

import { SparePartsPicker } from "@/components/admin/spare-parts-picker";
import { getProductById } from "@/lib/api/products";

type Props = {
  label: string;
  helpText: string;
  /** Ids of the other products this one is attached to. */
  value: string[];
  onChange: (ids: string[]) => void;
  excludeId?: string | null;
};

/** Chooses the products on whose page the edited product must be listed. */
export function ProductLinkTargets({ label, helpText, value, onChange, excludeId }: Props) {
  const [open, setOpen] = useState(false);
  const [titles, setTitles] = useState<Record<string, string>>({});

  useEffect(() => {
    const missing = value.filter((id) => !(id in titles));
    if (missing.length === 0) return;
    let active = true;
    void Promise.allSettled(missing.map((id) => getProductById(id))).then((settled) => {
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
    <BlockStack gap="150">
      <InlineStack align="space-between" blockAlign="center" gap="200">
        <Text as="p" variant="bodyMd">{label}</Text>
        <Button onClick={() => setOpen(true)} accessibilityLabel={`Choisir les produits : ${label}`}>
          Choisir
        </Button>
      </InlineStack>
      {value.length ? (
        <InlineStack gap="150" wrap>
          {value.map((id) => (
            <Tag key={id} onRemove={() => onChange(value.filter((other) => other !== id))}>
              {titles[id] ?? "Chargement…"}
            </Tag>
          ))}
        </InlineStack>
      ) : null}
      <Text as="p" variant="bodySm" tone="subdued">{helpText}</Text>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={label}
        primaryAction={{ content: "Terminé", onAction: () => setOpen(false) }}
      >
        <Modal.Section>
          <SparePartsPicker
            value={value}
            onChange={onChange}
            excludeId={excludeId}
            selectionLabel={(count) => `${count} produit${count > 1 ? "s" : ""} sélectionné${count > 1 ? "s" : ""}`}
          />
        </Modal.Section>
      </Modal>
    </BlockStack>
  );
}
