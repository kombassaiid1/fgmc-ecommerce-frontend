"use client";

import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import {
  Banner,
  Button,
  ButtonGroup,
  Checkbox,
  Icon,
  InlineStack,
  Modal,
  ProgressBar,
  SkeletonBodyText,
  Text,
  TextField,
} from "@shopify/polaris";
import {
  ArrowUpIcon,
  DeleteIcon,
  ExternalIcon,
  FileIcon,
  FolderAddIcon,
  FolderIcon,
  ImageIcon,
  PlayIcon,
  SearchIcon,
  UploadIcon,
} from "@shopify/polaris-icons";

import {
  createMediaFolder,
  deleteMedia,
  deleteMediaFolder,
  findOwnerImageFolder,
  listMedia,
  listMediaFolders,
  moveMediaToFolder,
  type MediaFolder,
  type MediaFolderListing,
  type MediaItem,
  type MediaListResponse,
  type MediaOwner,
} from "@/lib/api/media";
import { ActionsMenu } from "@/app/admin_ben/(dashboard)/apparence/media/actions-menu";
import { canDelete, FolderShape } from "@/app/admin_ben/(dashboard)/apparence/media/finder-items";
import {
  ACCEPT,
  errorMessage,
  extensionOf,
  formatBytes,
  isAccepted,
  KIND_LABELS,
  kindOf,
  plural,
  type MediaKind,
} from "@/app/admin_ben/(dashboard)/apparence/media/media-utils";
import { NumberedPager } from "@/app/admin_ben/(dashboard)/apparence/media/numbered-pager";
import { useItemDrag, type DropTarget } from "@/app/admin_ben/(dashboard)/apparence/media/use-item-drag";
import { useMediaUpload } from "@/app/admin_ben/(dashboard)/apparence/media/use-media-upload";
import media from "@/app/admin_ben/(dashboard)/apparence/media/media.module.css";
import styles from "./media-picker-dialog.module.css";

export type { MediaItem };

type MediaPickerDialogProps = {
  open: boolean;
  selectedUrl?: string | null;
  selectedUrls?: string[];
  multiple?: boolean;
  imagesOnly?: boolean;
  /** Files uploaded from the dialog go to this item's folder (Images / Documents / Vidéos by type). */
  owner?: MediaOwner;
  onClose: () => void;
  onSelect: (item: MediaItem) => void;
  onSelectMany?: (items: MediaItem[]) => void;
};

const LIMIT = 24;

const FILTERS: { label: string; value: "all" | MediaKind }[] = [
  { label: "Tous", value: "all" },
  { label: "Images", value: "image" },
  { label: "Vidéos", value: "video" },
  { label: "Documents", value: "file" },
];

/** Some older files have no type recorded: their address then says whether they are pictures. */
function detectKind(item: MediaItem): MediaKind {
  if (!item.fileType && /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|tiff?|webp)(?:[?#]|$)/i.test(item.url)) return "image";
  return kindOf(item);
}

/** Mounted only while open, so each opening starts with a fresh selection. */
export function MediaPickerDialog(props: MediaPickerDialogProps) {
  return props.open ? <Picker {...props} /> : null;
}

type PendingDelete = { type: "file"; item: MediaItem } | { type: "folder"; folder: MediaFolder };

function Picker({
  selectedUrl,
  selectedUrls,
  multiple = false,
  imagesOnly = false,
  owner,
  onClose,
  onSelect,
  onSelectMany,
}: MediaPickerDialogProps) {
  // The files already in use when the dialog opens; each is ticked the first time it shows up.
  const [inUse] = useState(() => new Set(multiple ? selectedUrls ?? [] : selectedUrl ? [selectedUrl] : []));
  const unseen = useRef(new Set(inUse));
  // Whole items, not just ids: a selection is kept while browsing from folder to folder.
  const [selected, setSelected] = useState<ReadonlyMap<string, MediaItem>>(new Map());
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filter, setFilter] = useState<"all" | MediaKind>("all");
  const [page, setPage] = useState(1);
  const [folderPage, setFolderPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [folderId, setFolderId] = useState<string | null>(null);
  // For a product, brand...: the dialog opens in its images folder, so that folder is looked up before listing.
  const [located, setLocated] = useState(!owner?.ownerType || !owner.ownerId);
  const [homeFolderId, setHomeFolderId] = useState<string | null>(null);
  const [files, setFiles] = useState<{ key: string; response: MediaListResponse | null; error: string | null }>({ key: "", response: null, error: null });
  const [folders, setFolders] = useState<{ key: string; listing: MediaFolderListing | null; error: string | null }>({ key: "", listing: null, error: null });
  const [sidebar, setSidebar] = useState<MediaFolder[]>([]);
  const [recentUploads, setRecentUploads] = useState<MediaItem[]>([]);
  const [success, setSuccess] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  // null = the "new folder" form is closed.
  const [newFolderName, setNewFolderName] = useState<string | null>(null);
  const [newFolderError, setNewFolderError] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  // Confirmed inside the window: a second modal on top of this one would trap the focus badly.
  const [pending, setPending] = useState<PendingDelete | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Where the last moved files were, to put them back.
  const [undo, setUndo] = useState<MediaItem[] | null>(null);
  const dragDepth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const { upload, uploadFiles } = useMediaUpload();

  const ownerType = owner?.ownerType;
  const ownerId = owner?.ownerId;
  // Searching looks through every folder; otherwise the dialog shows the folder being browsed.
  const searching = debouncedSearch.length > 0;
  const filesKey = JSON.stringify([folderId, page, debouncedSearch]);
  const foldersKey = JSON.stringify([folderId, folderPage, debouncedSearch]);
  const loading = !located || files.key !== filesKey;
  const response = loading ? null : files.response;
  const listing = located && folders.key === foldersKey ? folders.listing : null;

  useEffect(() => {
    const next = search.trim();
    if (next === debouncedSearch) return;
    const timeout = setTimeout(() => {
      setPage(1);
      setFolderPage(1);
      setDebouncedSearch(next);
    }, 250);
    return () => clearTimeout(timeout);
  }, [search, debouncedSearch]);

  useEffect(() => {
    if (!ownerType || !ownerId) return;
    let active = true;
    findOwnerImageFolder(ownerType, ownerId)
      .then((found) => {
        if (!active || !found.folderId) return;
        setHomeFolderId(found.folderId);
        setFolderId(found.folderId);
      })
      // Not found: the dialog simply opens on the whole library.
      .catch(() => undefined)
      .finally(() => {
        if (active) setLocated(true);
      });
    return () => {
      active = false;
    };
  }, [ownerId, ownerType]);

  useEffect(() => {
    if (!located) return;
    // An answer for a folder or page already left is ignored.
    let active = true;
    listMedia({ page, limit: LIMIT, search: debouncedSearch, folderId: debouncedSearch ? undefined : folderId ?? "root" })
      .then((data) => {
        if (!active) return;
        // The last page may have been emptied by a deletion.
        if (data.data.length === 0 && page > 1) {
          setPage(Math.max(1, Math.min(page - 1, data.meta.totalPages)));
          return;
        }
        setFiles({ key: filesKey, response: data, error: null });
        const found = data.data.filter((item) => unseen.current.delete(item.url));
        if (found.length) {
          setSelected((current) => {
            if (!multiple && current.size) return current;
            const next = new Map(current);
            for (const item of multiple ? found : found.slice(0, 1)) next.set(item.id, item);
            return next;
          });
        }
      })
      .catch((failure) => {
        if (active) setFiles({ key: filesKey, response: null, error: errorMessage(failure, "Impossible de charger la médiathèque.") });
      });
    return () => {
      active = false;
    };
  }, [located, folderId, page, debouncedSearch, version, filesKey, multiple]);

  useEffect(() => {
    if (!located) return;
    let active = true;
    listMediaFolders(folderId, folderPage, debouncedSearch)
      .then((data) => {
        if (active) setFolders({ key: foldersKey, listing: data, error: null });
      })
      .catch((failure) => {
        if (active) setFolders({ key: foldersKey, listing: null, error: errorMessage(failure, "Impossible de charger les dossiers.") });
      });
    return () => {
      active = false;
    };
  }, [located, folderId, folderPage, debouncedSearch, version, foldersKey]);

  useEffect(() => {
    let active = true;
    listMediaFolders(null, 1, "")
      .then((data) => {
        if (active) setSidebar(data.folders);
      })
      // The folders are also in the window itself, which reports loading failures.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [version]);

  const reload = () => setVersion((value) => value + 1);

  const openFolder = (id: string | null) => {
    setSearch("");
    setDebouncedSearch("");
    setPage(1);
    setFolderPage(1);
    setRecentUploads([]);
    setNewFolderName(null);
    setNewFolderError(null);
    setPending(null);
    setFolderId(id);
  };

  const addFiles = async (added: File[], target: string | null = folderId) => {
    if (!located || upload) return;
    const accepted = added.filter((file) => (imagesOnly ? file.type.startsWith("image/") : isAccepted(file)));
    const rejected = added.filter((file) => !accepted.includes(file)).map((file) => `${file.name} : type de fichier non pris en charge.`);
    setSuccess(null);
    setUndo(null);
    setProblems(rejected);
    // At the top or in the item's starting folder, files are filed with the item by type;
    // in any other folder, they go to the folder on screen.
    const fileWithOwner = target === folderId && (folderId === null || folderId === homeFolderId);
    const result = await uploadFiles(accepted, target, fileWithOwner ? owner : undefined);
    if (!result) return;
    setProblems([...rejected, ...result.failures.map((failure) => `${failure.name} : ${failure.reason}`)]);
    if (result.uploaded === 0) return;
    setSuccess(`${plural(result.uploaded, "fichier")} ajouté${result.uploaded > 1 ? "s" : ""}.`);
    // They stay in view, even when filed in another folder (the item's own).
    if (target === folderId) setRecentUploads((current) => [...result.items, ...current]);
    if (!multiple) {
      const last = result.items[result.items.length - 1];
      setSelected(new Map([[last.id, last]]));
    }
    setPage(1);
    reload();
  };

  /** Keeps the selection and the list right after files changed folder. */
  const relocated = (moved: MediaItem[], target: (item: MediaItem) => string | null) => {
    setSelected((current) => {
      const next = new Map(current);
      for (const item of moved) if (next.has(item.id)) next.set(item.id, { ...item, folderId: target(item) });
      return next;
    });
    const ids = new Set(moved.map((item) => item.id));
    setRecentUploads((current) => current.filter((item) => !ids.has(item.id)));
  };

  const moveItems = async (moved: MediaItem[], target: DropTarget) => {
    if (moved.length === 0) return;
    setSuccess(null);
    setUndo(null);
    setProblems([]);
    try {
      await moveMediaToFolder(moved.map((item) => item.id), target.id);
      relocated(moved, () => target.id);
      setUndo(moved);
      setSuccess(`${moved.length === 1 ? `« ${moved[0].name} » déplacé` : `${plural(moved.length, "fichier")} déplacés`} vers ${target.name}.`);
    } catch (failure) {
      setProblems([errorMessage(failure, "Impossible de déplacer les fichiers.")]);
    }
    reload();
  };

  const undoMove = async () => {
    if (!undo) return;
    const moved = undo;
    setUndo(null);
    setSuccess(null);
    try {
      for (const origin of new Set(moved.map((item) => item.folderId ?? null))) {
        await moveMediaToFolder(moved.filter((item) => (item.folderId ?? null) === origin).map((item) => item.id), origin);
      }
      relocated(moved, (item) => item.folderId ?? null);
      setSuccess("Déplacement annulé.");
    } catch (failure) {
      setProblems([errorMessage(failure, "Impossible d’annuler le déplacement.")]);
    }
    reload();
  };

  const drag = useItemDrag({
    disabled: upload !== null || pending !== null,
    onMove: (moved, target) => void moveItems(moved, target),
    onUpload: (added, target) => {
      dragDepth.current = 0;
      setDragging(false);
      void addFiles(added, target.id);
    },
  });

  const confirmDelete = async () => {
    if (!pending) return;
    setUndo(null);
    setDeleting(true);
    setSuccess(null);
    setProblems([]);
    try {
      if (pending.type === "file") {
        const { id, path } = pending.item;
        await deleteMedia(path);
        setSelected((current) => {
          const next = new Map(current);
          next.delete(id);
          return next;
        });
        setRecentUploads((current) => current.filter((item) => item.id !== id));
        setSuccess("Fichier supprimé.");
      } else {
        await deleteMediaFolder(pending.folder.id);
        // Uploads must not target a folder that is gone.
        if (homeFolderId === pending.folder.id) setHomeFolderId(null);
        setSuccess("Dossier supprimé.");
      }
      reload();
    } catch (failure) {
      setProblems([errorMessage(failure, "Suppression impossible.")]);
    } finally {
      setDeleting(false);
      setPending(null);
    }
  };

  const submitNewFolder = async (event: FormEvent) => {
    event.preventDefault();
    const name = newFolderName?.trim();
    if (!name || creatingFolder) return;
    setCreatingFolder(true);
    setNewFolderError(null);
    try {
      const folder = await createMediaFolder(name, folderId);
      reload();
      // Straight into the new folder, ready for the upload.
      openFolder(folder.id);
    } catch (failure) {
      setNewFolderError(errorMessage(failure, "Impossible de créer le dossier."));
    } finally {
      setCreatingFolder(false);
    }
  };

  const windowDrop = {
    onDragEnter: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      dragDepth.current += 1;
      setDragging(true);
    },
    onDragOver: (event: DragEvent) => {
      // A folder under the pointer has already answered.
      if (!event.dataTransfer.types.includes("Files") || event.defaultPrevented) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = upload ? "none" : "copy";
    },
    onDragLeave: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    },
    onDrop: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      dragDepth.current = 0;
      setDragging(false);
      drag.clearOver();
      if (event.defaultPrevented) return;
      event.preventDefault();
      void addFiles(Array.from(event.dataTransfer.files));
    },
  };

  const recentIds = new Set(recentUploads.map((item) => item.id));
  const pageItems = response
    ? searching
      ? response.data
      : [...recentUploads, ...response.data.filter((item) => !recentIds.has(item.id))]
    : [];
  const items = imagesOnly ? pageItems.filter((item) => detectKind(item) === "image") : pageItems;
  const visibleItems = filter === "all" ? items : items.filter((item) => detectKind(item) === filter);
  const folderList = listing?.folders ?? [];
  const folderMeta = listing?.meta;
  const path = searching ? [] : listing?.path ?? [];
  const title = searching ? "Recherche" : path.length ? path[path.length - 1].name : "Bibliothèque";
  const parent = path.length > 1 ? path[path.length - 2].id : null;
  const loadError = (loading ? null : files.error) ?? (folders.key === foldersKey ? folders.error : null);
  const picked = Array.from(selected.values());

  const confirm = (chosen: MediaItem[]) => {
    if (chosen.length === 0) return;
    if (multiple && onSelectMany) onSelectMany(chosen);
    else onSelect(chosen[0]);
  };

  const toggle = (item: MediaItem) => {
    if (!multiple) {
      setSelected(new Map([[item.id, item]]));
      return;
    }
    setSelected((current) => {
      const next = new Map(current);
      if (!next.delete(item.id)) next.set(item.id, item);
      return next;
    });
  };

  const sidebarEntry = (id: string | null, name: string, droppable = true) => (
    <li key={id ?? "root"}>
      <button
        type="button"
        className={media.sidebarEntry}
        aria-current={!searching && folderId === id ? "page" : undefined}
        onClick={() => openFolder(id)}
        {...(droppable ? drag.dropProps(`side:${id}`, { id, name }) : {})}
      >
        <span className={media.sidebarIcon} aria-hidden="true">
          <FolderShape />
        </span>
        <span className={media.truncate}>{name}</span>
      </button>
    </li>
  );

  return (
    <Modal
      open
      size="large"
      onClose={onClose}
      title={imagesOnly ? "Choisir une image" : "Choisir un média"}
      primaryAction={{
        content: multiple
          ? picked.length > 1 ? `Utiliser ${picked.length} médias` : "Utiliser le média"
          : imagesOnly ? "Utiliser cette image" : "Utiliser ce média",
        disabled: picked.length === 0,
        onAction: () => confirm(picked),
      }}
      secondaryActions={[{ content: "Annuler", onAction: onClose }]}
    >
      <Modal.Section flush>
        <div className={styles.frame} {...windowDrop}>
          <div className={styles.window}>
            <div className={styles.header}>
              <Button
                variant="tertiary"
                icon={ArrowUpIcon}
                accessibilityLabel="Dossier parent"
                disabled={!folderId || searching}
                onClick={() => openFolder(parent)}
              />
              <h2 className={media.windowTitle}>{title}</h2>
              <InlineStack gap="200">
                <Button icon={FolderAddIcon} disabled={!located || searching || newFolderName !== null} onClick={() => setNewFolderName("")}>
                  Nouveau dossier
                </Button>
                <Button variant="primary" icon={UploadIcon} loading={upload !== null} disabled={!located} onClick={() => fileInput.current?.click()}>
                  Ajouter des fichiers
                </Button>
              </InlineStack>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={imagesOnly ? "image/*" : ACCEPT}
                hidden
                onChange={(event) => {
                  const added = Array.from(event.target.files ?? []);
                  event.target.value = "";
                  void addFiles(added);
                }}
              />
            </div>

            <div className={media.toolbar}>
              <div className={media.search}>
                <div className={media.searchField}>
                  <TextField
                    label="Rechercher un fichier ou un dossier"
                    labelHidden
                    value={search}
                    onChange={setSearch}
                    autoComplete="off"
                    prefix={<Icon source={SearchIcon} />}
                    placeholder="Rechercher partout"
                    clearButton
                    onClearButtonClick={() => setSearch("")}
                  />
                </div>
              </div>
              {imagesOnly ? null : (
                <div className={media.filters} role="group" aria-label="Filtrer par type">
                  <ButtonGroup variant="segmented">
                    {FILTERS.map((option) => (
                      <Button key={option.value} pressed={filter === option.value} onClick={() => setFilter(option.value)}>
                        {option.label}
                      </Button>
                    ))}
                  </ButtonGroup>
                </div>
              )}
            </div>

            {newFolderName !== null ? (
              <form className={styles.newFolder} onSubmit={(event) => void submitNewFolder(event)}>
                <div className={styles.newFolderField}>
                  <TextField
                    label="Nom du dossier"
                    labelHidden
                    placeholder="Nom du dossier"
                    value={newFolderName}
                    onChange={(value) => {
                      setNewFolderName(value);
                      setNewFolderError(null);
                    }}
                    error={newFolderError ?? undefined}
                    helpText={`Sera créé dans ${path.length ? path.map((part) => part.name).join(" / ") : "la bibliothèque"}.`}
                    autoComplete="off"
                    maxLength={120}
                    autoFocus
                    disabled={creatingFolder}
                  />
                </div>
                <Button submit variant="primary" loading={creatingFolder} disabled={!newFolderName.trim()}>Créer</Button>
                <Button disabled={creatingFolder} onClick={() => setNewFolderName(null)}>Annuler</Button>
              </form>
            ) : null}

            <div className={styles.body}>
              <nav className={styles.sidebar} aria-label="Dossiers principaux">
                <p className={media.sidebarTitle}>Emplacements</p>
                <ul>
                  {sidebarEntry(null, "Bibliothèque")}
                  {sidebar.map((folder) => sidebarEntry(folder.id, folder.name, folder.kind !== "container"))}
                </ul>
              </nav>

              <div className={styles.content}>
                {pending ? (
                  <Banner
                    tone="critical"
                    title={pending.type === "file" ? `Supprimer « ${pending.item.name} » ?` : `Supprimer le dossier « ${pending.folder.name} » ?`}
                    action={{ content: "Supprimer", loading: deleting, onAction: () => void confirmDelete() }}
                    secondaryAction={{ content: "Annuler", onAction: () => { if (!deleting) setPending(null); } }}
                  >
                    <p>
                      {pending.type === "folder"
                        ? "Le dossier et ses sous-dossiers vides seront supprimés."
                        : inUse.has(pending.item.url)
                          ? "Ce fichier est utilisé ici. La suppression est définitive."
                          : "La suppression est définitive : les pages et produits qui utilisent ce fichier ne l’afficheront plus."}
                    </p>
                  </Banner>
                ) : null}

                {upload ? (
                  <div className={media.uploadPanel}>
                    <InlineStack align="space-between" blockAlign="center" gap="200" wrap={false}>
                      <div className={media.truncate} role="status">
                        <Text as="span" fontWeight="medium">{`Envoi ${upload.index} sur ${upload.count} : ${upload.name}`}</Text>
                      </div>
                      <Text as="span" variant="bodySm" tone="subdued" numeric>{`${upload.percent} %`}</Text>
                    </InlineStack>
                    <ProgressBar progress={upload.percent} tone="highlight" size="small" />
                  </div>
                ) : null}

                <div aria-live="polite">
                  {success ? (
                    <Banner
                      tone="success"
                      title={success}
                      action={undo ? { content: "Annuler le déplacement", onAction: () => void undoMove() } : undefined}
                      onDismiss={() => {
                        setSuccess(null);
                        setUndo(null);
                      }}
                    />
                  ) : null}
                </div>
                {problems.length ? (
                  <Banner tone="critical" onDismiss={() => setProblems([])}>
                    <ul className={media.problemList}>
                      {problems.map((problem, index) => <li key={index}>{problem}</li>)}
                    </ul>
                  </Banner>
                ) : null}
                {loadError ? <Banner tone="critical" title={loadError} action={{ content: "Réessayer", onAction: reload }} /> : null}

                <section aria-label="Contenu du dossier" aria-busy={loading}>
                  {loading ? <span className={media.srOnly} role="status">Chargement des médias</span> : null}
                  {!listing && folders.key !== foldersKey ? <SkeletonBodyText lines={2} /> : null}
                  <ul className={media.icons}>
                    {folderList.map((folder) => (
                      <li
                        key={folder.id}
                        className={media.item}
                        {...(folder.kind === "container" ? {} : drag.dropProps(`grid:${folder.id}`, { id: folder.id, name: folder.name }))}
                      >
                        <button type="button" className={media.itemButton} title={folder.name} onClick={() => openFolder(folder.id)}>
                          <span className={media.art}>
                            <FolderShape />
                          </span>
                          <span className={media.name}>{folder.name}</span>
                          <span className={media.info}>
                            {folder.folderCount > 0
                              ? plural(folder.folderCount, "dossier")
                              : folder.mediaCount > 0 ? plural(folder.mediaCount, "fichier") : "Vide"}
                          </span>
                        </button>
                        {canDelete(folder) ? (
                          <span className={media.menu}>
                            <ActionsMenu
                              label={`Actions du dossier ${folder.name}`}
                              items={[
                                { content: "Ouvrir", icon: FolderIcon, onAction: () => openFolder(folder.id) },
                                { content: "Supprimer", icon: DeleteIcon, destructive: true, onAction: () => setPending({ type: "folder", folder }) },
                              ]}
                            />
                          </span>
                        ) : null}
                      </li>
                    ))}
                    {loading
                      ? Array.from({ length: 8 }, (_, index) => <li key={index} className={media.skeleton} aria-hidden="true" />)
                      : visibleItems.map((item) => {
                          const kind = detectKind(item);
                          const chosen = selected.has(item.id);
                          return (
                            <li
                              key={item.id}
                              className={`${media.item} ${chosen ? media.itemSelected : ""} ${drag.dragging.has(item.id) ? media.itemDragged : ""}`}
                              // A ticked file takes the other ticked ones along.
                              {...drag.dragProps(() => (chosen ? visibleItems.filter((entry) => selected.has(entry.id)) : [item]))}
                            >
                              <button
                                type="button"
                                className={media.itemButton}
                                title={item.name}
                                aria-pressed={chosen}
                                aria-label={`${item.name}, ${KIND_LABELS[kind]}, ${formatBytes(item.fileSize)}`}
                                onClick={() => toggle(item)}
                                // A double-click picks the file at once when only one is wanted.
                                onDoubleClick={multiple ? undefined : () => confirm([item])}
                              >
                                <span className={media.art}>
                                  {kind === "image" ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={item.url} alt="" className={media.thumb} loading="lazy" draggable={false} />
                                  ) : (
                                    <span className={media.document}>
                                      <Icon source={kind === "video" ? PlayIcon : FileIcon} />
                                      <span>{extensionOf(item)}</span>
                                    </span>
                                  )}
                                </span>
                                <span className={media.name}>{item.name}</span>
                                <span className={media.info}>{formatBytes(item.fileSize)}</span>
                              </button>
                              {multiple ? (
                                <span className={media.check}>
                                  <Checkbox label={`Sélectionner ${item.name}`} labelHidden checked={chosen} onChange={() => toggle(item)} />
                                </span>
                              ) : null}
                              <span className={media.menu}>
                                <ActionsMenu
                                  label={`Actions du fichier ${item.name}`}
                                  items={[
                                    { content: "Ouvrir dans un nouvel onglet", icon: ExternalIcon, url: item.url, external: true, target: "_blank" },
                                    { content: "Supprimer", icon: DeleteIcon, destructive: true, onAction: () => setPending({ type: "file", item }) },
                                  ]}
                                />
                              </span>
                            </li>
                          );
                        })}
                  </ul>

                  {response && !visibleItems.length && !folderList.length ? (
                    <div className={media.empty}>
                      <span className={media.emptyIcon} aria-hidden="true">
                        <Icon source={searching ? SearchIcon : ImageIcon} />
                      </span>
                      <Text as="p" variant="headingSm">
                        {items.length
                          ? "Aucun fichier de ce type sur cette page"
                          : searching ? "Aucun résultat" : folderId ? "Ce dossier est vide" : "La bibliothèque est vide"}
                      </Text>
                      <Text as="p" tone="subdued">
                        {items.length ? "Choisissez un autre type." : searching ? "Essayez un autre nom." : "Glissez des fichiers ici pour les ajouter."}
                      </Text>
                    </div>
                  ) : null}

                  {folderMeta && folderMeta.totalPages > 1 ? (
                    <div className={media.pager}>
                      <NumberedPager label="Dossiers" page={folderMeta.page} totalPages={folderMeta.totalPages} onChange={setFolderPage} />
                    </div>
                  ) : null}
                  {response && response.meta.totalPages > 1 ? (
                    <div className={media.pager}>
                      <NumberedPager label="Fichiers" page={response.meta.page} totalPages={response.meta.totalPages} onChange={setPage} />
                    </div>
                  ) : null}
                </section>
              </div>
            </div>

            {searching ? (
              <p className={media.pathBar}>{`Résultats pour « ${debouncedSearch} » dans tous les dossiers.`}</p>
            ) : (
              <nav aria-label="Chemin du dossier" className={media.pathBar}>
                <ol className={media.crumbs}>
                  {[{ id: null as string | null, name: "Bibliothèque" }, ...path].map((part, index) => (
                    <li key={part.id ?? "root"}>
                      <button
                        type="button"
                        className={media.crumb}
                        aria-current={index === path.length ? "page" : undefined}
                        onClick={() => openFolder(part.id)}
                        {...drag.dropProps(`path:${part.id}`, { id: part.id, name: part.name })}
                      >
                        {part.name}
                      </button>
                    </li>
                  ))}
                </ol>
              </nav>
            )}

            <div className={styles.statusBar}>
              <span role="status">
                {[
                  folderMeta?.total ? plural(folderMeta.total, "dossier") : null,
                  response ? plural(response.meta.total, "fichier") : null,
                  picked.length ? `${picked.length} sélectionné${picked.length > 1 ? "s" : ""}` : null,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </span>
              {multiple && picked.length ? (
                <Button variant="plain" onClick={() => setSelected(new Map())}>Tout désélectionner</Button>
              ) : (
                <span className={media.hint}>Glissez des fichiers sur un dossier pour les déplacer</span>
              )}
            </div>
          </div>

          {dragging ? (
            <div className={media.dropOverlay} aria-hidden="true">
              <p>{`Déposez pour ajouter à ${drag.over?.name ?? (path.length ? path[path.length - 1].name : "la bibliothèque")}`}</p>
            </div>
          ) : null}
        </div>
      </Modal.Section>
    </Modal>
  );
}
