import type { KeyboardEvent, MouseEvent } from "react";
import { Checkbox, Icon } from "@shopify/polaris";
import { DeleteIcon, EditIcon, ExternalIcon, FileIcon, FolderIcon, PlayIcon, ViewIcon } from "@shopify/polaris-icons";

import type { MediaFolder, MediaItem } from "@/lib/api/media";
import { ActionsMenu } from "./actions-menu";
import { extensionOf, formatBytes, KIND_LABELS, kindOf, plural } from "./media-utils";
import type { useItemDrag } from "./use-item-drag";
import styles from "./media.module.css";

type Drag = ReturnType<typeof useItemDrag>;

export function FolderShape() {
  return (
    <svg viewBox="0 0 64 52" className={styles.folderShape} aria-hidden="true" focusable="false">
      <path className={styles.folderBack} d="M4 8a5 5 0 0 1 5-5h14.5a5 5 0 0 1 3.6 1.5L31 8.500h24a5 5 0 0 1 5 5V20H4z" />
      <rect className={styles.folderFront} x="2" y="13" width="60" height="37" rx="5" />
    </svg>
  );
}

/** Keyboard and touch open at once; a mouse selects on click and opens on double-click. */
function opensOnClick(event: MouseEvent) {
  return event.detail === 0 || window.matchMedia("(pointer: coarse)").matches;
}

function openMenu(event: MouseEvent<HTMLElement>) {
  const button = event.currentTarget.querySelector<HTMLButtonElement>("[data-menu] button");
  if (!button) return;
  event.preventDefault();
  button.click();
}

function contentOf(folder: MediaFolder) {
  if (folder.folderCount > 0) return plural(folder.folderCount, "dossier");
  return folder.mediaCount > 0 ? plural(folder.mediaCount, "fichier") : "Vide";
}

export const hasContent = (folder: MediaFolder) => folder.folderCount > 0 || folder.mediaCount > 0;
export const canRename = (folder: MediaFolder) => !folder.kind && folder.ownerId === null;
export const canDelete = (folder: MediaFolder) => folder.kind !== "container";

export function FolderItem({
  folder,
  selected,
  drag,
  onSelect,
  onOpen,
  onRename,
  onDelete,
  onEmpty,
}: {
  folder: MediaFolder;
  selected: boolean;
  drag: Drag;
  onSelect: () => void;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
  onEmpty: () => void;
}) {
  // The main folders only hold other folders: nothing can be moved into them.
  const drop = folder.kind === "container" ? {} : drag.dropProps(`grid:${folder.id}`, { id: folder.id, name: folder.name });
  const actions = [
    { content: "Ouvrir", icon: FolderIcon, onAction: onOpen },
    ...(canRename(folder) ? [{ content: "Renommer", icon: EditIcon, onAction: onRename }] : []),
    ...(hasContent(folder) ? [{ content: "Vider le dossier", icon: DeleteIcon, destructive: true, onAction: onEmpty }] : []),
    ...(canDelete(folder) ? [{ content: "Supprimer", icon: DeleteIcon, destructive: true, onAction: onDelete }] : []),
  ];
  return (
    <li className={`${styles.item} ${selected ? styles.itemSelected : ""}`} onContextMenu={openMenu} {...drop}>
      <button
        type="button"
        className={styles.itemButton}
        title={folder.name}
        aria-label={`Dossier ${folder.name}, ${contentOf(folder)}`}
        onClick={(event) => (opensOnClick(event) ? onOpen() : onSelect())}
        onDoubleClick={onOpen}
      >
        <span className={styles.art}>
          <FolderShape />
        </span>
        <span className={styles.name}>{folder.name}</span>
        <span className={styles.info}>{contentOf(folder)}</span>
      </button>
      <span className={styles.menu} data-menu>
        <ActionsMenu label={`Actions du dossier ${folder.name}`} items={actions} />
      </span>
    </li>
  );
}

export function FileItem({
  item,
  selected,
  dragged,
  drag,
  onClick,
  onToggle,
  onOpen,
  onMove,
  onDelete,
}: {
  item: MediaItem;
  selected: boolean;
  /** The files that move when this one is dragged. */
  dragged: () => MediaItem[];
  drag: Drag;
  onClick: (modifiers: { toggle: boolean; range: boolean }) => void;
  onToggle: () => void;
  onOpen: () => void;
  onMove: () => void;
  onDelete: () => void;
}) {
  const kind = kindOf(item);
  return (
    <li
      className={`${styles.item} ${selected ? styles.itemSelected : ""} ${drag.dragging.has(item.id) ? styles.itemDragged : ""}`}
      onContextMenu={openMenu}
      {...drag.dragProps(dragged)}
    >
      <button
        type="button"
        className={styles.itemButton}
        title={item.name}
        aria-label={`${item.name}, ${KIND_LABELS[kind]}, ${formatBytes(item.fileSize)}`}
        onClick={(event) => {
          const modifiers = { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey };
          if (modifiers.toggle || modifiers.range) onClick(modifiers);
          else if (opensOnClick(event)) onOpen();
          else onClick(modifiers);
        }}
        onDoubleClick={onOpen}
        onKeyDown={(event: KeyboardEvent) => {
          // Space is Quick Look, as on a Mac.
          if (event.key !== " ") return;
          event.preventDefault();
          onOpen();
        }}
        onKeyUp={(event) => {
          if (event.key === " ") event.preventDefault();
        }}
      >
        <span className={styles.art}>
          {kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.url} alt="" className={styles.thumb} loading="lazy" draggable={false} />
          ) : (
            <span className={styles.document}>
              <Icon source={kind === "video" ? PlayIcon : FileIcon} />
              <span>{extensionOf(item)}</span>
            </span>
          )}
        </span>
        <span className={styles.name}>{item.name}</span>
        <span className={styles.info}>{formatBytes(item.fileSize)}</span>
      </button>
      <span className={styles.check}>
        <Checkbox label={`Sélectionner ${item.name}`} labelHidden checked={selected} onChange={onToggle} />
      </span>
      <span className={styles.menu} data-menu>
        <ActionsMenu
          label={`Actions du fichier ${item.name}`}
          items={[
            { content: "Coup d’œil", icon: ViewIcon, onAction: onOpen },
            { content: "Ouvrir dans un nouvel onglet", icon: ExternalIcon, url: item.url, external: true, target: "_blank" },
            { content: "Déplacer vers…", icon: FolderIcon, onAction: onMove },
            { content: "Supprimer", icon: DeleteIcon, destructive: true, onAction: onDelete },
          ]}
        />
      </span>
    </li>
  );
}
