"use client";

import { useState } from "react";
import { Button, ButtonGroup, Icon, InlineStack, Modal, Text, TextField } from "@shopify/polaris";
import { ImageIcon, PlusIcon } from "@shopify/polaris-icons";
import type Quill from "quill";
import { MediaPickerDialog, type MediaItem } from "./media-picker-dialog";
import styles from "./rich-text-cards.module.css";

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

const isFilled = (card: Card) => Boolean(card.image || card.title.trim() || card.text.trim());

export function CardsDialog({ initial, onClose, onSave, onRemove, toUrl }: CardsDialogProps) {
  const [start] = useState<Card[]>(() => (initial?.length ? initial : [EMPTY_CARD, EMPTY_CARD, EMPTY_CARD]));
  const [cards, setCards] = useState(start);
  const [selected, setSelected] = useState(0);
  const [picking, setPicking] = useState(false);
  const card = cards[selected];
  const filled = cards.filter(isFilled);

  const change = (patch: Partial<Card>) =>
    setCards((list) => list.map((item, i) => (i === selected ? { ...item, ...patch } : item)));
  const move = (step: number) => {
    const next = [...cards];
    [next[selected], next[selected + step]] = [next[selected + step], next[selected]];
    setCards(next);
    setSelected(selected + step);
  };
  const add = () => {
    setCards([...cards, EMPTY_CARD]);
    setSelected(cards.length);
  };
  const remove = () => {
    setCards(cards.filter((_, i) => i !== selected));
    setSelected(Math.max(0, selected - 1));
  };
  /** Typed text is not thrown away by a stray click outside the dialog. */
  const close = () => {
    if (JSON.stringify(cards) !== JSON.stringify(start) && !window.confirm("Abandonner les modifications ?")) return;
    onClose();
  };

  return (
    <>
      {/* Two Polaris modals cannot be stacked: this one steps aside while an image is chosen. */}
      <Modal
        size="large"
        open={!picking}
        onClose={close}
        title={initial ? "Modifier les cartes" : "Ajouter des cartes"}
        primaryAction={{ content: "Enregistrer", disabled: filled.length === 0, onAction: () => onSave(filled) }}
        secondaryActions={[{ content: "Annuler", onAction: close }]}
      >
        <div className={styles.layout}>
          <div className={styles.board}>
            <Text as="p" tone="subdued">Cliquez sur une carte pour la modifier. Les cartes vides ne sont pas enregistrées.</Text>
            <ul className={styles.grid}>
              {cards.map((item, index) => (
                <li key={index}>
                  <button
                    type="button"
                    className={styles.tile}
                    aria-pressed={index === selected}
                    aria-label={`Carte ${index + 1} : ${item.title || "sans titre"}`}
                    onClick={() => setSelected(index)}
                  >
                    <span className={styles.thumb}>
                      {item.image ? <img src={item.image} alt="" /> : <Icon source={ImageIcon} />}
                    </span>
                    <span className={item.title ? styles.tileTitle : `${styles.tileTitle} ${styles.placeholder}`}>
                      {item.title || "Sans titre"}
                    </span>
                    {item.text ? <span className={styles.tileText}>{item.text}</span> : null}
                  </button>
                </li>
              ))}
              <li>
                <button type="button" className={styles.add} onClick={add}>
                  <Icon source={PlusIcon} />
                  Ajouter une carte
                </button>
              </li>
            </ul>
            {initial ? (
              <div className={styles.boardFoot}>
                <Button variant="plain" tone="critical" onClick={onRemove}>Supprimer tout le bloc</Button>
              </div>
            ) : null}
          </div>

          <div className={styles.editor}>
            <Text as="h3" variant="headingMd">{`Carte ${selected + 1} sur ${cards.length}`}</Text>
            <div className={`${styles.thumb} ${styles.image}`}>
              {card.image ? <img src={card.image} alt="" /> : <Icon source={ImageIcon} />}
            </div>
            <InlineStack gap="200">
              <Button onClick={() => setPicking(true)}>{card.image ? "Changer l'image" : "Choisir une image"}</Button>
              {card.image ? <Button variant="plain" onClick={() => change({ image: "" })}>Retirer l&apos;image</Button> : null}
            </InlineStack>
            {/* Keyed by card, so that Ctrl+Z never brings another card's text into this one. */}
            <TextField key={`title-${selected}`} label="Titre" value={card.title} onChange={(title) => change({ title })} autoComplete="off" />
            <TextField key={`text-${selected}`} label="Texte" value={card.text} onChange={(text) => change({ text })} multiline={4} maxHeight={200} autoComplete="off" />
            <div className={styles.tools}>
              <ButtonGroup>
                <Button disabled={selected === 0} onClick={() => move(-1)}>Déplacer avant</Button>
                <Button disabled={selected === cards.length - 1} onClick={() => move(1)}>Déplacer après</Button>
              </ButtonGroup>
              <Button variant="tertiary" tone="critical" disabled={cards.length === 1} onClick={remove}>Retirer la carte</Button>
            </div>
          </div>
        </div>
      </Modal>
      <MediaPickerDialog
        open={picking}
        imagesOnly
        onClose={() => setPicking(false)}
        onSelect={(item: MediaItem) => {
          change({ image: toUrl(item.url) });
          setPicking(false);
        }}
      />
    </>
  );
}
