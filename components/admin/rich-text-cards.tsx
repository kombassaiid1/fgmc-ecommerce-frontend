"use client";

import { useState } from "react";
import { BlockStack, Box, Button, InlineStack, Modal, Text, TextField, Thumbnail } from "@shopify/polaris";
import { ImageIcon } from "@shopify/polaris-icons";
import type Quill from "quill";
import { MediaPickerDialog, type MediaItem } from "./media-picker-dialog";

export type Card = { image: string; title: string; text: string };

export const CARDS_ICON =
  '<svg viewBox="0 0 18 18" aria-hidden="true"><rect class="ql-stroke" x="2" y="3" width="3.5" height="12" rx="0.5"></rect><rect class="ql-stroke" x="7.25" y="3" width="3.5" height="12" rx="0.5"></rect><rect class="ql-stroke" x="12.5" y="3" width="3.5" height="12" rx="0.5"></rect></svg>';

const EMPTY_CARD: Card = { image: "", title: "", text: "" };

type BlockEmbedBlot = { new (...args: never[]): object; create(value?: unknown): Node };

/** The cards are one block of the editor: it is filled in a dialog, not typed into. */
export function registerCards(QuillEditor: typeof Quill) {
  const BlockEmbed = QuillEditor.import("blots/block/embed") as BlockEmbedBlot;
  class Cards extends BlockEmbed {
    static blotName = "cards";
    static tagName = "DIV";
    static className = "ql-cards";

    static create(value?: unknown) {
      const node = super.create() as HTMLElement;
      node.setAttribute("contenteditable", "false");
      for (const card of (value as Card[] | undefined) ?? []) {
        const item = node.appendChild(document.createElement("div"));
        item.className = "ql-card";
        if (/^(https?:\/\/|\/)/i.test(card.image)) {
          const image = item.appendChild(document.createElement("img"));
          image.src = card.image;
          image.alt = card.title;
        }
        // textContent only: what is typed is never read as HTML.
        if (card.title) item.appendChild(document.createElement("h3")).textContent = card.title;
        if (card.text) item.appendChild(document.createElement("p")).textContent = card.text;
      }
      return node;
    }

    static value(node: HTMLElement): Card[] {
      return [...node.querySelectorAll(":scope > .ql-card")].map((item) => ({
        image: item.querySelector("img")?.getAttribute("src") ?? "",
        title: item.querySelector("h3")?.textContent ?? "",
        text: item.querySelector("p")?.textContent ?? "",
      }));
    }
  }
  QuillEditor.register({ "formats/cards": Cards }, true);
}

type CardsDialogProps = {
  /** Null for a new block. */
  initial: Card[] | null;
  onClose: () => void;
  onSave: (cards: Card[]) => void;
  onRemove: () => void;
  toUrl: (url: string) => string;
};

export function CardsDialog({ initial, onClose, onSave, onRemove, toUrl }: CardsDialogProps) {
  const [cards, setCards] = useState<Card[]>(initial?.length ? initial : [EMPTY_CARD, EMPTY_CARD, EMPTY_CARD]);
  const [pickingFor, setPickingFor] = useState<number | null>(null);
  const filled = cards.filter((card) => card.image || card.title.trim() || card.text.trim());

  const change = (index: number, patch: Partial<Card>) =>
    setCards((list) => list.map((card, i) => (i === index ? { ...card, ...patch } : card)));
  const move = (index: number, step: number) =>
    setCards((list) => {
      const next = [...list];
      [next[index], next[index + step]] = [next[index + step], next[index]];
      return next;
    });

  return (
    <>
      {/* Two Polaris modals cannot be stacked: this one steps aside while an image is chosen. */}
      <Modal
        open={pickingFor === null}
        onClose={onClose}
        title={initial ? "Modifier les cartes" : "Ajouter des cartes"}
        primaryAction={{ content: "Enregistrer", disabled: filled.length === 0, onAction: () => onSave(filled) }}
        secondaryActions={[
          { content: "Annuler", onAction: onClose },
          ...(initial ? [{ content: "Supprimer le bloc", destructive: true, onAction: onRemove }] : []),
        ]}
      >
        {cards.map((card, index) => (
          <Modal.Section key={index}>
            <BlockStack gap="200">
              <InlineStack align="space-between" blockAlign="center">
                <Text as="h3" variant="headingSm">{`Carte ${index + 1}`}</Text>
                <InlineStack gap="200">
                  <Button variant="plain" disabled={index === 0} onClick={() => move(index, -1)}>Monter</Button>
                  <Button variant="plain" disabled={index === cards.length - 1} onClick={() => move(index, 1)}>Descendre</Button>
                  <Button variant="plain" tone="critical" disabled={cards.length === 1} onClick={() => setCards((list) => list.filter((_, i) => i !== index))}>
                    Retirer
                  </Button>
                </InlineStack>
              </InlineStack>
              <InlineStack gap="300" blockAlign="center">
                <Thumbnail source={card.image || ImageIcon} alt="" size="large" />
                <Button onClick={() => setPickingFor(index)}>{card.image ? "Changer l'image" : "Choisir une image"}</Button>
              </InlineStack>
              <TextField label="Titre" value={card.title} onChange={(title) => change(index, { title })} autoComplete="off" />
              <TextField label="Texte" value={card.text} onChange={(text) => change(index, { text })} multiline={3} autoComplete="off" />
            </BlockStack>
          </Modal.Section>
        ))}
        <Modal.Section>
          <Box>
            <Button onClick={() => setCards((list) => [...list, EMPTY_CARD])}>Ajouter une carte</Button>
          </Box>
        </Modal.Section>
      </Modal>
      <MediaPickerDialog
        open={pickingFor !== null}
        imagesOnly
        onClose={() => setPickingFor(null)}
        onSelect={(item: MediaItem) => {
          if (pickingFor !== null) change(pickingFor, { image: toUrl(item.url) });
          setPickingFor(null);
        }}
      />
    </>
  );
}
