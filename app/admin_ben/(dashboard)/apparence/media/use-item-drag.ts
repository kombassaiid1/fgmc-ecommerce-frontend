import { useRef, useState, type DragEvent } from "react";

import type { MediaItem } from "@/lib/api/media";

/** Marks a drag as coming from the library, to tell it from files dragged in from the computer. */
const ITEM_TYPE = "application/x-fgmc-media";

export type DropTarget = { id: string | null; name: string };

type Options = {
  disabled: boolean;
  onMove: (items: MediaItem[], target: DropTarget) => void;
  onUpload: (files: File[], target: DropTarget) => void;
};

/**
 * Dragging files of the library onto a folder, and files of the computer onto a folder.
 * `zone` tells apart two places showing the same folder, so only the hovered one lights up.
 */
export function useItemDrag({ disabled, onMove, onUpload }: Options) {
  const dragged = useRef<MediaItem[]>([]);
  const [over, setOver] = useState<{ zone: string; name: string } | null>(null);
  const [dragging, setDragging] = useState<ReadonlySet<string>>(new Set());

  const end = () => {
    dragged.current = [];
    setDragging(new Set());
    setOver(null);
  };

  const dragProps = (items: () => MediaItem[]) => ({
    draggable: !disabled,
    onDragStart: (event: DragEvent) => {
      dragged.current = items();
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(ITEM_TYPE, dragged.current.map((item) => item.id).join(","));
      if (dragged.current.length > 1) {
        const badge = document.createElement("div");
        badge.textContent = `${dragged.current.length} fichiers`;
        badge.style.cssText = "position:fixed;top:-100px;padding:6px 12px;border-radius:999px;background:#0a64d8;color:#fff;font:600 13px system-ui";
        document.body.appendChild(badge);
        event.dataTransfer.setDragImage(badge, 0, 0);
        setTimeout(() => badge.remove(), 0);
      }
      // Changing the page during dragstart can cancel the drag.
      const ids = new Set(dragged.current.map((item) => item.id));
      setTimeout(() => setDragging(ids), 0);
    },
    onDragEnd: end,
  });

  const dropProps = (zone: string, target: DropTarget) => {
    const accepts = (event: DragEvent) => {
      if (disabled) return false;
      if (event.dataTransfer.types.includes(ITEM_TYPE)) return dragged.current.some((item) => (item.folderId ?? null) !== target.id);
      return event.dataTransfer.types.includes("Files");
    };
    const hover = (event: DragEvent) => {
      if (!accepts(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = event.dataTransfer.types.includes(ITEM_TYPE) ? "move" : "copy";
      if (over?.zone !== zone) setOver({ zone, name: target.name });
    };
    return {
      "data-drop-over": over?.zone === zone ? true : undefined,
      onDragEnter: hover,
      onDragOver: hover,
      onDragLeave: (event: DragEvent) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setOver((current) => (current?.zone === zone ? null : current));
      },
      onDrop: (event: DragEvent) => {
        setOver(null);
        if (!accepts(event)) return;
        event.preventDefault();
        if (event.dataTransfer.types.includes(ITEM_TYPE)) {
          const items = dragged.current.filter((item) => (item.folderId ?? null) !== target.id);
          end();
          onMove(items, target);
        } else {
          onUpload(Array.from(event.dataTransfer.files), target);
        }
      },
    };
  };

  return { dragProps, dropProps, dragging, over, clearOver: () => setOver(null) };
}
