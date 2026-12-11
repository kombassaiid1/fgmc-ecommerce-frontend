"use client";

import { useEffect, useRef, useState } from "react";
import { BlockStack, Button, InlineStack, Text } from "@shopify/polaris";
import type Quill from "quill";
import "quill/dist/quill.snow.css";
import { MediaPickerDialog, type MediaItem } from "./media-picker-dialog";
import { CARDS_ICON, CardsDialog, registerCards, type Card } from "./rich-text-cards";

type RichTextEditorProps = {
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  minHeight?: number;
  /** Adds the "cards" button: image, title and text side by side. */
  allowCards?: boolean;
};

const toolbarOptions = [
  [{ header: [1, 2, 3, false] }],
  ["bold", "italic", "underline", "strike"],
  [{ color: [] }, { background: [] }],
  [{ list: "ordered" }, { list: "bullet" }],
  ["link", "image", "video", "table", "blockquote", "code-block"],
  ["clean"],
];

const TABLE_ICON =
  '<svg viewBox="0 0 18 18" aria-hidden="true"><rect class="ql-stroke" x="2" y="3" width="14" height="12" rx="1"></rect><path class="ql-stroke ql-thin" d="M2 7h14M2 11h14M7 3v12M11.5 3v12"></path></svg>';

/** Quill drops the empty line after a final table or card block when it reloads HTML; without it nothing can be typed below. */
function ensureLineAfterTable(quill: Quill) {
  if (quill.root.lastElementChild?.matches("table, .ql-cards")) {
    quill.insertText(quill.getLength(), "\n", { table: false }, "silent");
  }
}

type EmbedBlot = {
  new (...args: never[]): {
    domNode: HTMLElement;
    update(mutations: MutationRecord[], context: Record<string, unknown>): void;
    remove(): void;
  };
  create(value?: unknown): Node;
};

/** A table cell of Quill is a single line: this embed is a line break that stays inside the cell. */
function registerSoftBreak(QuillEditor: typeof Quill) {
  const Embed = QuillEditor.import("blots/embed") as EmbedBlot;
  class SoftBreak extends Embed {
    static blotName = "softbreak";
    static tagName = "SPAN";
    static className = "ql-softbreak";

    static create(value?: unknown) {
      const node = super.create(value) as HTMLElement;
      node.appendChild(document.createElement("br"));
      return node;
    }

    // Backspace and Delete make the browser remove only the inner <br>: drop the whole embed then, or the break is saved anyway.
    update(mutations: MutationRecord[], context: Record<string, unknown>) {
      super.update(mutations, context);
      if (!this.domNode.querySelector("br")) this.remove();
    }
  }
  QuillEditor.register({ "formats/softbreak": SoftBreak }, true);
}

type KeyBinding = {
  key: string;
  shiftKey: null;
  format: string[];
  collapsed?: boolean;
  handler: (range: { index: number; length: number }) => boolean;
};

/** Enter and Shift+Enter in a cell start a new line there. These go first, ahead of Quill's own table keys. */
function bindCellLineBreak(quill: Quill) {
  const keyboard = quill.getModule("keyboard") as unknown as { bindings: Record<string, KeyBinding[]> };
  keyboard.bindings.Enter.unshift({
    key: "Enter",
    shiftKey: null,
    format: ["table"],
    handler: (range) => {
      if (range.length) quill.deleteText(range.index, range.length, "user");
      quill.insertEmbed(range.index, "softbreak", true, "user");
      quill.setSelection(range.index + 1, 0, "silent");
      return false;
    },
  });
  // Quill blocks Delete at the end of a piece of text in a cell, which would also keep it from joining two lines.
  keyboard.bindings.Delete.unshift({
    key: "Delete",
    shiftKey: null,
    format: ["table"],
    collapsed: true,
    handler: (range) => {
      const next = quill.getContents(range.index, 1).ops[0]?.insert;
      if (typeof next !== "object" || !("softbreak" in next)) return true;
      quill.deleteText(range.index, 1, "user");
      return false;
    },
  });
}

type TableModule = {
  getTable: () => [unknown, unknown, unknown, number];
  insertTable: (rows: number, columns: number) => void;
  insertRowBelow: () => void;
  insertColumnRight: () => void;
  deleteRow: () => void;
  deleteColumn: () => void;
  deleteTable: () => void;
};

const tableActions: { label: string; run: Exclude<keyof TableModule, "getTable" | "insertTable">; critical?: boolean }[] = [
  { label: "Ajouter une ligne", run: "insertRowBelow" },
  { label: "Ajouter une colonne", run: "insertColumnRight" },
  { label: "Supprimer la ligne", run: "deleteRow", critical: true },
  { label: "Supprimer la colonne", run: "deleteColumn", critical: true },
  { label: "Supprimer le tableau", run: "deleteTable", critical: true },
];

function toAbsoluteMediaUrl(url: string): string {
  const value = url.trim();
  if (!value) return value;
  if (/^https?:\/\//i.test(value) || /^data:/i.test(value)) {
    return value;
  }

  if (typeof window !== "undefined") {
    try {
      return new URL(value, window.location.origin).toString();
    } catch {
      return value;
    }
  }

  return value;
}

export function RichTextEditor({
  label,
  value,
  onChange,
  placeholder,
  minHeight = 140,
  allowCards = false,
}: RichTextEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const quillRef = useRef<Quill | null>(null);
  const onChangeRef = useRef(onChange);
  const lastEmittedHtmlRef = useRef("");
  const isApplyingExternalValueRef = useRef(false);
  const [isMediaPickerOpen, setIsMediaPickerOpen] = useState(false);
  const [pendingSelectionRange, setPendingSelectionRange] = useState<{
    index: number;
    length: number;
  } | null>(null);
  const [isInTable, setIsInTable] = useState(false);
  /** The cards dialog: where the block is or goes, and its cards when it exists already. */
  const [cardsDialog, setCardsDialog] = useState<{ index: number; cards: Card[] | null } | null>(null);
  const selectedImageRef = useRef<HTMLImageElement | null>(null);
  const cleanupImageResizerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const normalizeHtml = (html: string) => {
    const trimmed = html.trim();
    if (!trimmed || trimmed === "<p><br></p>") {
      return "";
    }
    return trimmed;
  };

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | null = null;

    void import("quill").then(({ default: QuillEditor }) => {
      if (cancelled || !hostRef.current || quillRef.current) return;

    // YouTube Shorts links are not embeddable as pasted; Quill handles the other YouTube and Vimeo forms.
    const videoFormat = QuillEditor.import("formats/video") as { sanitize: (url: string) => string };
    videoFormat.sanitize = (url) =>
      /^https?:\/\//i.test(url)
        ? url.replace(/^https?:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/([\w-]+).*$/i, "https://www.youtube.com/embed/$1")
        : "about:blank";

    registerSoftBreak(QuillEditor);
    registerCards(QuillEditor);

    const container = document.createElement("div");
    hostRef.current.appendChild(container);

    const quill = new QuillEditor(container, {
      theme: "snow",
      // The link and video box is kept inside the editor; by default only the page edges hold it back.
      bounds: container,
      modules: {
        table: true,
        toolbar: {
          container: allowCards ? [...toolbarOptions.slice(0, -1), ["cards"], ...toolbarOptions.slice(-1)] : toolbarOptions,
          handlers: {
            cards: () => {
              const range = quill.getSelection(true);
              if ((quill.getModule("table") as TableModule).getTable()[0]) return; // a card block does not fit in a cell
              setCardsDialog({ index: range.index, cards: null });
            },
            // 3 x 3 on its own line; rows and columns are then added with the buttons under the editor.
            table: () => {
              const range = quill.getSelection(true);
              const tables = quill.getModule("table") as TableModule;
              if (tables.getTable()[0]) return;
              const [, offset] = quill.getLine(range.index);
              if (offset > 0) {
                quill.insertText(range.index, "\n", "user");
                quill.setSelection(range.index + 1, 0, "silent");
              }
              tables.insertTable(3, 3);
              setIsInTable(true);
            },
          },
        },
      },
      placeholder,
    });

    quillRef.current = quill;
    bindCellLineBreak(quill);
    const videoButton = hostRef.current.querySelector<HTMLButtonElement>("button.ql-video");
    videoButton?.setAttribute("title", "Insérer un lien vidéo (YouTube, Vimeo)");
    videoButton?.setAttribute("aria-label", "Insérer un lien vidéo");
    container.style.position = "relative";

    const tableButton = hostRef.current.querySelector<HTMLButtonElement>("button.ql-table");
    if (tableButton) {
      tableButton.innerHTML = TABLE_ICON;
      tableButton.title = "Insérer un tableau";
      tableButton.setAttribute("aria-label", "Insérer un tableau");
    }
    const cardsButton = hostRef.current.querySelector<HTMLButtonElement>("button.ql-cards");
    if (cardsButton) {
      cardsButton.innerHTML = CARDS_ICON;
      cardsButton.title = "Insérer des cartes (image, titre, texte)";
      cardsButton.setAttribute("aria-label", "Insérer des cartes");
    }
    const onCardsClick = (event: Event) => {
      const block = (event.target as HTMLElement | null)?.closest<HTMLElement>(".ql-editor .ql-cards");
      const blot = block && QuillEditor.find(block);
      if (!block || !blot || !allowCards) return;
      const [op] = quill.getContents(quill.getIndex(blot as never), 1).ops;
      const cards = (op?.insert as { cards?: Card[] } | undefined)?.cards;
      if (cards) setCardsDialog({ index: quill.getIndex(blot as never), cards });
    };
    quill.root.addEventListener("click", onCardsClick);
    // A null range means the editor lost focus (a button below was clicked): keep the buttons shown.
    quill.on("editor-change", () => {
      const range = quill.getSelection();
      if (range) setIsInTable(Boolean((quill.getModule("table") as TableModule).getTable()[0]));
    });

    const openMediaPicker = () => {
      const range = quill.getSelection(true);
      setPendingSelectionRange(
        range
          ? { index: range.index, length: range.length }
          : { index: quill.getLength(), length: 0 }
      );
      setIsMediaPickerOpen(true);
    };

    const toolbar = quill.getModule("toolbar");
    if (toolbar?.addHandler) {
      toolbar.addHandler("image", openMediaPicker);
    }

    if (value) {
      quill.clipboard.dangerouslyPasteHTML(value);
      ensureLineAfterTable(quill);
      lastEmittedHtmlRef.current = normalizeHtml(quill.root.innerHTML);
    }

    quill.on("text-change", () => {
      if (isApplyingExternalValueRef.current) {
        return;
      }
      const html = normalizeHtml(quill.root.innerHTML);
      lastEmittedHtmlRef.current = html;
      onChangeRef.current(html);
    });

    const hideResizer = () => {
      const wrapper = container.querySelector<HTMLElement>(".ql-image-resize-box");
      if (wrapper) wrapper.style.display = "none";
      selectedImageRef.current = null;
    };

    const ensureResizer = () => {
      let wrapper = container.querySelector<HTMLElement>(".ql-image-resize-box");
      if (wrapper) return wrapper;

      wrapper = document.createElement("div");
      wrapper.className = "ql-image-resize-box";
      Object.assign(wrapper.style, {
        position: "absolute",
        border: "1px solid #111",
        boxSizing: "border-box",
        display: "none",
        pointerEvents: "none",
        zIndex: "20",
      } as CSSStyleDeclaration);

      const points = [
        { x: "-4px", y: "-4px", cursor: "nwse-resize", handle: "nw" },
        { x: "calc(100% - 4px)", y: "-4px", cursor: "nesw-resize", handle: "ne" },
        { x: "-4px", y: "calc(100% - 4px)", cursor: "nesw-resize", handle: "sw" },
        {
          x: "calc(100% - 4px)",
          y: "calc(100% - 4px)",
          cursor: "nwse-resize",
          handle: "se",
        },
      ];

      for (const point of points) {
        const h = document.createElement("span");
        h.dataset.handle = point.handle;
        Object.assign(h.style, {
          position: "absolute",
          width: "8px",
          height: "8px",
          border: "1px solid #111",
          background: "#fff",
          left: point.x,
          top: point.y,
          pointerEvents: "auto",
          cursor: point.cursor,
          boxSizing: "border-box",
        } as CSSStyleDeclaration);
        wrapper.appendChild(h);
      }

      container.appendChild(wrapper);
      return wrapper;
    };

    const positionResizer = (img: HTMLImageElement) => {
      const wrapper = ensureResizer();
      const containerRect = container.getBoundingClientRect();
      const rect = img.getBoundingClientRect();
      wrapper.style.display = "block";
      wrapper.style.left = `${String(rect.left - containerRect.left)}px`;
      wrapper.style.top = `${String(rect.top - containerRect.top)}px`;
      wrapper.style.width = `${String(rect.width)}px`;
      wrapper.style.height = `${String(rect.height)}px`;
    };

    const onImageClick = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target || target.tagName !== "IMG" || target.closest(".ql-cards")) return;
      const img = target as HTMLImageElement;
      selectedImageRef.current = img;
      positionResizer(img);
    };

    const onRootClick = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target || target.tagName !== "IMG") {
        hideResizer();
      }
    };

    const onScrollOrResize = () => {
      if (selectedImageRef.current) {
        positionResizer(selectedImageRef.current);
      }
    };

    const startResize = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const selected = selectedImageRef.current;
      if (!target || !selected || !target.dataset.handle) return;
      event.preventDefault();
      event.stopPropagation();

      const startX = event.clientX;
      const startY = event.clientY;
      const startWidth = selected.getBoundingClientRect().width;
      const startHeight = selected.getBoundingClientRect().height;
      const ratio = startWidth / Math.max(1, startHeight);
      const handle = target.dataset.handle;

      const onMove = (moveEvent: MouseEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        const dominant = Math.abs(dx) > Math.abs(dy) ? dx : dy;
        const sign = handle === "nw" || handle === "sw" ? -1 : 1;
        const nextWidth = Math.max(40, Math.round(startWidth + dominant * sign));
        const nextHeight = Math.max(40, Math.round(nextWidth / ratio));
        selected.style.width = `${String(nextWidth)}px`;
        selected.style.height = `${String(nextHeight)}px`;
        positionResizer(selected);
      };

      const onUp = () => {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
        if (selectedImageRef.current) {
          const html = normalizeHtml(quill.root.innerHTML);
          lastEmittedHtmlRef.current = html;
          onChangeRef.current(html);
        }
      };

      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    };

    quill.root.addEventListener("click", onImageClick);
    quill.root.addEventListener("click", onRootClick);
    container.addEventListener("mousedown", startResize);
    quill.root.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);

    cleanupImageResizerRef.current = () => {
      quill.root.removeEventListener("click", onImageClick);
      quill.root.removeEventListener("click", onRootClick);
      container.removeEventListener("mousedown", startResize);
      quill.root.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };

    cleanup = () => {
      cleanupImageResizerRef.current?.();
      cleanupImageResizerRef.current = null;
      quillRef.current = null;
      if (hostRef.current) {
        hostRef.current.innerHTML = "";
      }
    };
    }).catch(() => {
      // Keep the product form usable if the optional rich text editor fails to load.
    });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [placeholder, allowCards]);

  useEffect(() => {
    const quill = quillRef.current;
    if (!quill) {
      return;
    }

    const current = normalizeHtml(quill.root.innerHTML);
    const next = normalizeHtml(value || "");
    if (current === next || lastEmittedHtmlRef.current === next) {
      return;
    }

    isApplyingExternalValueRef.current = true;
    const selection = quill.getSelection();
    if (!next) {
      quill.setText("");
    } else {
      quill.clipboard.dangerouslyPasteHTML(next);
      ensureLineAfterTable(quill);
    }
    if (selection) {
      quill.setSelection(selection.index, selection.length, "silent");
    }
    isApplyingExternalValueRef.current = false;
  }, [value]);

  const runTableAction = (action: (typeof tableActions)[number]["run"]) => {
    const quill = quillRef.current;
    if (!quill) return;
    quill.focus();
    const tables = quill.getModule("table") as TableModule;
    tables[action]();
    setIsInTable(Boolean(tables.getTable()[0]));
  };

  const applyCards = (cards: Card[] | null) => {
    const quill = quillRef.current;
    if (!quill || !cardsDialog) return;
    const { index, cards: previous } = cardsDialog;
    if (previous) quill.deleteText(index, 1, "user");
    if (cards) {
      quill.insertEmbed(index, "cards", cards, "user");
      ensureLineAfterTable(quill);
    }
    const html = normalizeHtml(quill.root.innerHTML);
    lastEmittedHtmlRef.current = html;
    onChangeRef.current(html);
    setCardsDialog(null);
  };

  return (
    <BlockStack gap="150">
      <Text as="span" variant="bodyMd" fontWeight="medium">
        {label}
      </Text>
      <div style={{ minHeight: `${String(minHeight)}px` }}>
        <div ref={hostRef} />
      </div>
      {isInTable ? (
        <InlineStack gap="200">
          {tableActions.map((action) => (
            <Button
              key={action.run}
              size="slim"
              tone={action.critical ? "critical" : undefined}
              onClick={() => runTableAction(action.run)}
            >
              {action.label}
            </Button>
          ))}
        </InlineStack>
      ) : null}
      {cardsDialog ? (
        <CardsDialog
          initial={cardsDialog.cards}
          onClose={() => setCardsDialog(null)}
          onSave={applyCards}
          onRemove={() => applyCards(null)}
          toUrl={toAbsoluteMediaUrl}
        />
      ) : null}
      <MediaPickerDialog
        open={isMediaPickerOpen}
        onClose={() => {
          setIsMediaPickerOpen(false);
          setPendingSelectionRange(null);
        }}
        onSelect={(item: MediaItem) => {
          const quill = quillRef.current;
          if (!quill) {
            setIsMediaPickerOpen(false);
            setPendingSelectionRange(null);
            return;
          }

          const range =
            pendingSelectionRange ??
            quill.getSelection(true) ?? { index: quill.getLength(), length: 0 };

          const imageUrl = toAbsoluteMediaUrl(item.url);
          try {
            quill.insertEmbed(range.index, "image", imageUrl, "user");
            quill.insertText(range.index + 1, "\n", "silent");
            quill.setSelection(range.index + 2, 0, "silent");
          } catch {
            quill.clipboard.dangerouslyPasteHTML(
              range.index,
              `<p><img src="${imageUrl}" alt="" /></p><p><br/></p>`,
              "user"
            );
            quill.setSelection(range.index + 2, 0, "silent");
          }
          const html = normalizeHtml(quill.root.innerHTML);
          lastEmittedHtmlRef.current = html;
          onChangeRef.current(html);

          setIsMediaPickerOpen(false);
          setPendingSelectionRange(null);
        }}
      />
    </BlockStack>
  );
}
