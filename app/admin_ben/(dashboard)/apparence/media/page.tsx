"use client";

import { Suspense, useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { useSearchParams } from "next/navigation";
import {
  Banner,
  Button,
  ButtonGroup,
  Icon,
  InlineStack,
  Pagination,
  ProgressBar,
  SkeletonBodyText,
  Text,
  TextField,
} from "@shopify/polaris";
import {
  ArrowUpIcon,
  FolderAddIcon,
  ImageIcon,
  RefreshIcon,
  SearchIcon,
  UploadIcon,
} from "@shopify/polaris-icons";

import {
  listMedia,
  listMediaFolders,
  moveMediaToFolder,
  type MediaFolder,
  type MediaFolderListing,
  type MediaItem,
  type MediaListResponse,
} from "@/lib/api/media";
import { canDelete, canRename, FileItem, FolderItem, FolderShape, hasContent } from "./finder-items";
import { MediaDialogs, type MediaDialog } from "./media-dialogs";
import { ACCEPT, errorMessage, isAccepted, kindOf, plural, type MediaKind } from "./media-utils";
import { useItemDrag, type DropTarget } from "./use-item-drag";
import { useMediaUpload } from "./use-media-upload";
import styles from "./media.module.css";

const LIMIT = 24;
const FOLDER_PARAM = "dossier";

const FILTERS: { label: string; value: "all" | MediaKind }[] = [
  { label: "Tous", value: "all" },
  { label: "Images", value: "image" },
  { label: "Vidéos", value: "video" },
  { label: "Documents", value: "file" },
];

export default function AdminMediaPage() {
  return (
    <Suspense fallback={<SkeletonBodyText lines={6} />}>
      <MediaLibrary />
    </Suspense>
  );
}

function MediaLibrary() {
  // The folder being browsed is in the address, so Back, reload and shared links keep it.
  const folderId = useSearchParams().get(FOLDER_PARAM);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filter, setFilter] = useState<"all" | MediaKind>("all");
  const [page, setPage] = useState(1);
  const [folderPage, setFolderPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<MediaDialog | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [media, setMedia] = useState<{ key: string; response: MediaListResponse | null; error: string | null }>({ key: "", response: null, error: null });
  const [folders, setFolders] = useState<{ key: string; listing: MediaFolderListing | null; error: string | null }>({ key: "", listing: null, error: null });
  const [refreshing, setRefreshing] = useState(false);
  const { upload, uploadFiles } = useMediaUpload();
  const fileInput = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const returnFocus = useRef<HTMLElement | null>(null);
  const anchor = useRef<string | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [sidebar, setSidebar] = useState<MediaFolder[]>([]);
  // Where the last moved files were, to put them back.
  const [undo, setUndo] = useState<MediaItem[] | null>(null);

  const [shownFolder, setShownFolder] = useState(folderId);
  if (shownFolder !== folderId) {
    setShownFolder(folderId);
    setPage(1);
    setFolderPage(1);
    setSearch("");
    setDebouncedSearch("");
    setSelected(new Set());
    setSelectedFolder(null);
  }

  // Searching looks through every folder; otherwise the page shows the folder being browsed.
  const searching = debouncedSearch.length > 0;
  const mediaKey = JSON.stringify([folderId, page, debouncedSearch]);
  const folderKey = JSON.stringify([folderId, debouncedSearch]);
  const loading = media.key !== mediaKey;
  const response = loading ? null : media.response;
  const listing = folders.key === folderKey ? folders.listing : null;

  useEffect(() => {
    const next = search.trim();
    if (next === debouncedSearch) return;
    const timeout = setTimeout(() => {
      setPage(1);
      setFolderPage(1);
      setSelected(new Set());
      setDebouncedSearch(next);
    }, 250);
    return () => clearTimeout(timeout);
  }, [search, debouncedSearch]);

  useEffect(() => {
    // An answer for a folder or page already left is ignored.
    let active = true;
    listMedia({ page, limit: LIMIT, search: debouncedSearch, folderId: debouncedSearch ? undefined : folderId ?? "root" })
      .then((data) => {
        if (!active) return;
        // The last page may have been emptied by a move or a deletion.
        if (data.data.length === 0 && page > 1) setPage(Math.max(1, Math.min(page - 1, data.meta.totalPages)));
        else setMedia({ key: mediaKey, response: data, error: null });
      })
      .catch((failure) => {
        if (active) setMedia({ key: mediaKey, response: null, error: errorMessage(failure, "Impossible de charger les médias.") });
      })
      .finally(() => {
        if (active) setRefreshing(false);
      });
    return () => {
      active = false;
    };
  }, [folderId, page, debouncedSearch, version, mediaKey]);

  useEffect(() => {
    let active = true;
    listMediaFolders(folderId, folderPage, debouncedSearch)
      .then((data) => {
        if (active) setFolders({ key: folderKey, listing: data, error: null });
      })
      .catch((failure) => {
        if (active) setFolders({ key: folderKey, listing: null, error: errorMessage(failure, "Impossible de charger les dossiers.") });
      });
    return () => {
      active = false;
    };
  }, [folderId, folderPage, debouncedSearch, version, folderKey]);

  useEffect(() => {
    let active = true;
    listMediaFolders(null, 1, "")
      .then((data) => {
        if (active) setSidebar(data.folders);
      })
      // The folders are also in the window itself, which reports loading failures.
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [version]);

  useEffect(() => {
    if (!success) return;
    const timeout = setTimeout(() => {
      setSuccess(null);
      setUndo(null);
    }, undo ? 10000 : 5000);
    return () => clearTimeout(timeout);
  }, [success, undo]);

  const reload = () => setVersion((value) => value + 1);

  const openFolder = (id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set(FOLDER_PARAM, id);
    else url.searchParams.delete(FOLDER_PARAM);
    setSearch("");
    setDebouncedSearch("");
    setPage(1);
    setFolderPage(1);
    setSelected(new Set());
    setSelectedFolder(null);
    if (id !== folderId) window.history.pushState(null, "", url);
  };

  const changeDialog = (next: MediaDialog | null) => {
    if (next && !dialog) returnFocus.current = document.activeElement as HTMLElement | null;
    setDialog(next);
    if (!next) {
      const target = returnFocus.current;
      setTimeout(() => target?.isConnected && target.focus(), 0);
    }
  };

  const goToPage = (target: number) => {
    setSelected(new Set());
    setPage(target);
  };

  const addFiles = async (files: File[], target: string | null = folderId) => {
    const accepted = files.filter(isAccepted);
    const rejected = files.filter((file) => !isAccepted(file)).map((file) => `${file.name} : type de fichier non pris en charge.`);
    setSuccess(null);
    setUndo(null);
    setProblems(rejected);
    const result = await uploadFiles(accepted, target);
    if (!result) return;
    setProblems([...rejected, ...result.failures.map((failure) => `${failure.name} : ${failure.reason}`)]);
    if (result.uploaded > 0) {
      setSuccess(`${plural(result.uploaded, "fichier")} ajouté${result.uploaded > 1 ? "s" : ""}.`);
      setPage(1);
      reload();
    }
  };

  const moveItems = async (moved: MediaItem[], target: DropTarget) => {
    if (moved.length === 0) return;
    setSuccess(null);
    setProblems([]);
    try {
      await moveMediaToFolder(moved.map((item) => item.id), target.id);
      setSelected(new Set());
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
      setSuccess("Déplacement annulé.");
    } catch (failure) {
      setProblems([errorMessage(failure, "Impossible d’annuler le déplacement.")]);
    }
    reload();
  };

  const canDrop = !upload && !dialog;
  const drag = useItemDrag({
    disabled: !canDrop,
    onMove: (moved, target) => void moveItems(moved, target),
    onUpload: (files, target) => {
      dragDepth.current = 0;
      setDragging(false);
      void addFiles(files, target.id);
    },
  });

  // Files from the computer dropped anywhere else in the window go to the folder being browsed.
  const windowDrop = {
    onDragEnter: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      dragDepth.current += 1;
      if (canDrop) setDragging(true);
    },
    onDragOver: (event: DragEvent) => {
      // A folder under the pointer has already answered.
      if (!event.dataTransfer.types.includes("Files") || event.defaultPrevented) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = canDrop ? "copy" : "none";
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
      if (canDrop) void addFiles(Array.from(event.dataTransfer.files));
    },
  };

  const items = response?.data ?? [];
  const visibleItems = filter === "all" ? items : items.filter((item) => kindOf(item) === filter);
  const selectedItems = visibleItems.filter((item) => selected.has(item.id));
  const path = searching ? [] : listing?.path ?? [];
  const folderList = listing?.folders ?? [];
  const folderMeta = listing?.meta;
  const loadError = (loading ? null : media.error) ?? (folders.key === folderKey ? folders.error : null);
  const destination = path.length ? path[path.length - 1].name : "la bibliothèque";
  const title = searching ? "Recherche" : path.length ? path[path.length - 1].name : "Bibliothèque";
  const parent = path.length > 1 ? path[path.length - 2].id : null;
  const activeFolder = folderList.find((folder) => folder.id === selectedFolder) ?? null;

  const toggle = (id: string) => {
    anchor.current = id;
    setSelectedFolder(null);
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const clickFile = (id: string, modifiers: { toggle: boolean; range: boolean }) => {
    if (modifiers.toggle) return toggle(id);
    const from = visibleItems.findIndex((item) => item.id === anchor.current);
    setSelectedFolder(null);
    if (modifiers.range && from >= 0) {
      const to = visibleItems.findIndex((item) => item.id === id);
      setSelected(new Set(visibleItems.slice(Math.min(from, to), Math.max(from, to) + 1).map((item) => item.id)));
    } else {
      anchor.current = id;
      setSelected(new Set([id]));
    }
  };

  const clearSelection = () => {
    setSelected(new Set());
    setSelectedFolder(null);
  };

  const onKeys = (event: KeyboardEvent) => {
    // Keys typed in a menu or a checkbox keep their usual meaning.
    if (event.target instanceof HTMLInputElement && event.target.type !== "checkbox") return;
    if (event.key === "Escape") clearSelection();
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
      event.preventDefault();
      setSelectedFolder(null);
      setSelected(new Set(visibleItems.map((item) => item.id)));
    } else if (event.key === "Delete" || (event.metaKey && event.key === "Backspace")) {
      if (selectedItems.length) changeDialog({ type: "delete", items: selectedItems });
      else if (activeFolder && canDelete(activeFolder)) changeDialog({ type: "deleteFolder", folder: activeFolder });
    }
  };

  const sidebarEntry = (id: string | null, name: string, droppable: boolean) => (
    <li key={id ?? "root"}>
      <button
        type="button"
        className={styles.sidebarEntry}
        aria-current={!searching && folderId === id ? "page" : undefined}
        onClick={() => openFolder(id)}
        {...(droppable ? drag.dropProps(`side:${id}`, { id, name }) : {})}
      >
        <span className={styles.sidebarIcon} aria-hidden="true">
          <FolderShape />
        </span>
        <span className={styles.truncate}>{name}</span>
      </button>
    </li>
  );

  return (
    <div className={styles.desktop} {...windowDrop}>
      <div className={styles.window}>
        <header className={styles.titleBar}>
          <span className={styles.lights} aria-hidden="true">
            <i /><i /><i />
          </span>
          <Button
            variant="tertiary"
            icon={ArrowUpIcon}
            accessibilityLabel="Dossier parent"
            disabled={!folderId || searching}
            onClick={() => openFolder(parent)}
          />
          <h1 className={styles.windowTitle}>{title}</h1>
          <InlineStack gap="200">
            <Button icon={FolderAddIcon} onClick={() => changeDialog({ type: "create" })}>Nouveau dossier</Button>
            <Button variant="primary" icon={UploadIcon} loading={upload !== null} onClick={() => fileInput.current?.click()}>
              Ajouter des fichiers
            </Button>
          </InlineStack>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={ACCEPT}
            hidden
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              void addFiles(files);
            }}
          />
        </header>

        <div className={styles.toolbar}>
          <div className={styles.search}>
            <div className={styles.searchField}>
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
            <Button
              icon={RefreshIcon}
              loading={refreshing}
              accessibilityLabel="Actualiser"
              onClick={() => {
                setRefreshing(true);
                reload();
              }}
            />
          </div>
          <div className={styles.filters} role="group" aria-label="Filtrer par type">
            <ButtonGroup variant="segmented">
              {FILTERS.map((option) => {
                const count = option.value === "all" ? items.length : items.filter((item) => kindOf(item) === option.value).length;
                return (
                  <Button key={option.value} pressed={filter === option.value} onClick={() => setFilter(option.value)}>
                    {response ? `${option.label} (${count})` : option.label}
                  </Button>
                );
              })}
            </ButtonGroup>
          </div>
        </div>

        <div className={styles.body}>
          <nav className={styles.sidebar} aria-label="Dossiers principaux">
            <p className={styles.sidebarTitle}>Emplacements</p>
            <ul>
              {sidebarEntry(null, "Bibliothèque", true)}
              {sidebar.map((folder) => sidebarEntry(folder.id, folder.name, folder.kind !== "container"))}
            </ul>
          </nav>

          {/* A click on the empty background deselects, as on a desktop. */}
          <div
            className={styles.content}
            onKeyDown={onKeys}
            onClick={(event) => {
              if (!(event.target as HTMLElement).closest("li, button, a, input, label, [role=menu]")) clearSelection();
            }}
          >
            {upload ? (
              <div className={styles.uploadPanel}>
                <InlineStack align="space-between" blockAlign="center" gap="200" wrap={false}>
                  <div className={styles.truncate} role="status">
                    <Text as="span" fontWeight="medium">{`Envoi ${upload.index} sur ${upload.count} : ${upload.name}`}</Text>
                  </div>
                  <Text as="span" variant="bodySm" tone="subdued" numeric>{`${upload.percent} %`}</Text>
                </InlineStack>
                <ProgressBar progress={upload.percent} tone="highlight" size="small" ariaLabelledBy="media-upload-message" />
                <p id="media-upload-message">
                  <Text as="span" variant="bodySm" tone="subdued">{upload.message}</Text>
                </p>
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
              <Banner
                tone="critical"
                title={problems.length === 1 ? "Un fichier n’a pas été ajouté" : `${problems.length} fichiers n’ont pas été ajoutés`}
                onDismiss={() => setProblems([])}
              >
                <ul className={styles.problemList}>
                  {problems.map((problem, index) => <li key={index}>{problem}</li>)}
                </ul>
              </Banner>
            ) : null}
            {loadError ? (
              <Banner tone="critical" title={loadError} action={{ content: "Réessayer", onAction: reload }} />
            ) : null}

            {!listing && folders.key !== folderKey ? <SkeletonBodyText lines={2} /> : null}

            <section aria-label="Contenu du dossier" aria-busy={loading}>
              {filter !== "all" && response && response.meta.totalPages > 1 ? (
                <p className={styles.note}>Le filtre par type porte sur les fichiers de la page affichée.</p>
              ) : null}
              {loading ? <span className={styles.srOnly} role="status">Chargement des médias</span> : null}
              <ul className={styles.icons}>
                {folderList.map((folder) => (
                  <FolderItem
                    key={folder.id}
                    folder={folder}
                    drag={drag}
                    selected={folder.id === selectedFolder}
                    onSelect={() => {
                      setSelected(new Set());
                      setSelectedFolder(folder.id);
                    }}
                    onOpen={() => openFolder(folder.id)}
                    onRename={() => changeDialog({ type: "rename", folder })}
                    onDelete={() => changeDialog({ type: "deleteFolder", folder })}
                    onEmpty={() => changeDialog({ type: "emptyFolder", folder })}
                  />
                ))}
                {loading
                  ? Array.from({ length: 8 }, (_, index) => <li key={index} className={styles.skeleton} aria-hidden="true" />)
                  : visibleItems.map((item) => (
                      <FileItem
                        key={item.id}
                        item={item}
                        drag={drag}
                        selected={selected.has(item.id)}
                        dragged={() => {
                          if (selected.has(item.id)) return selectedItems;
                          setSelectedFolder(null);
                          return [item];
                        }}
                        onClick={(modifiers) => clickFile(item.id, modifiers)}
                        onToggle={() => toggle(item.id)}
                        onOpen={() => changeDialog({ type: "details", item })}
                        onMove={() => changeDialog({ type: "move", items: selected.has(item.id) ? selectedItems : [item] })}
                        onDelete={() => changeDialog({ type: "delete", items: selected.has(item.id) ? selectedItems : [item] })}
                      />
                    ))}
              </ul>

              {response && !visibleItems.length && !folderList.length ? (
                <div className={styles.empty}>
                  <span className={styles.emptyIcon} aria-hidden="true">
                    <Icon source={searching ? SearchIcon : ImageIcon} />
                  </span>
                  <Text as="p" variant="headingSm">
                    {items.length
                      ? "Aucun fichier de ce type sur cette page"
                      : searching
                        ? "Aucun résultat"
                        : folderId
                          ? "Ce dossier est vide"
                          : "La bibliothèque est vide"}
                  </Text>
                  <Text as="p" tone="subdued">
                    {items.length ? "Choisissez un autre type." : searching ? "Essayez un autre nom." : "Glissez des fichiers ici pour les ajouter."}
                  </Text>
                  {items.length ? (
                    <Button onClick={() => setFilter("all")}>Afficher tous les types</Button>
                  ) : searching ? (
                    <Button onClick={() => setSearch("")}>Effacer la recherche</Button>
                  ) : (
                    <Button icon={UploadIcon} disabled={upload !== null} onClick={() => fileInput.current?.click()}>Choisir des fichiers</Button>
                  )}
                </div>
              ) : null}

              {folderMeta && folderMeta.totalPages > 1 ? (
                <div className={styles.pager}>
                  <Pagination
                    accessibilityLabel="Pages de dossiers"
                    label={`Dossiers : page ${folderMeta.page} sur ${folderMeta.totalPages}`}
                    hasPrevious={folderMeta.page > 1}
                    hasNext={folderMeta.page < folderMeta.totalPages}
                    onPrevious={() => setFolderPage(folderMeta.page - 1)}
                    onNext={() => setFolderPage(folderMeta.page + 1)}
                  />
                </div>
              ) : null}
              {response && response.meta.totalPages > 1 ? (
                <div className={styles.pager}>
                  <Pagination
                    accessibilityLabel="Pages de fichiers"
                    label={`Fichiers : page ${response.meta.page} sur ${response.meta.totalPages}`}
                    hasPrevious={response.meta.hasPreviousPage}
                    hasNext={response.meta.hasNextPage}
                    onPrevious={() => goToPage(Math.max(1, page - 1))}
                    onNext={() => goToPage(page + 1)}
                  />
                </div>
              ) : null}
            </section>
          </div>
        </div>

        {searching ? (
          <p className={styles.pathBar}>{`Résultats pour « ${debouncedSearch} » dans tous les dossiers.`}</p>
        ) : (
          <nav aria-label="Chemin du dossier" className={styles.pathBar}>
            <ol className={styles.crumbs}>
              {[{ id: null as string | null, name: "Bibliothèque" }, ...path].map((part, index) => (
                <li key={part.id ?? "root"}>
                  <button
                    type="button"
                    className={styles.crumb}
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

        <footer className={styles.statusBar}>
          <span role="status">
            {[
              folderMeta?.total ? plural(folderMeta.total, "dossier") : null,
              response ? plural(response.meta.total, "fichier") : null,
              selectedItems.length ? `${selectedItems.length} sélectionné${selectedItems.length > 1 ? "s" : ""}` : null,
            ]
              .filter(Boolean)
              .join(", ")}
          </span>
          {selectedItems.length ? (
            <InlineStack gap="200">
              <Button onClick={() => changeDialog({ type: "move", items: selectedItems })}>Déplacer</Button>
              <Button tone="critical" onClick={() => changeDialog({ type: "delete", items: selectedItems })}>Supprimer</Button>
            </InlineStack>
          ) : activeFolder ? (
            <InlineStack gap="200">
              <Button onClick={() => openFolder(activeFolder.id)}>Ouvrir</Button>
              {canRename(activeFolder) ? <Button onClick={() => changeDialog({ type: "rename", folder: activeFolder })}>Renommer</Button> : null}
              {hasContent(activeFolder) ? <Button tone="critical" onClick={() => changeDialog({ type: "emptyFolder", folder: activeFolder })}>Vider</Button> : null}
              {canDelete(activeFolder) ? <Button tone="critical" onClick={() => changeDialog({ type: "deleteFolder", folder: activeFolder })}>Supprimer</Button> : null}
            </InlineStack>
          ) : folderId && !searching && path.length && (folderList.length || response?.meta.total) ? (
            <Button tone="critical" onClick={() => changeDialog({ type: "emptyFolder", folder: path[path.length - 1] })}>Vider ce dossier</Button>
          ) : (
            <span className={styles.hint}>Glissez des fichiers sur un dossier pour les déplacer</span>
          )}
        </footer>
      </div>

      {dragging ? (
        <div className={styles.dropOverlay} aria-hidden="true">
          <p>{`Déposez pour ajouter à ${drag.over?.name ?? destination}`}</p>
        </div>
      ) : null}

      <MediaDialogs
        dialog={dialog}
        currentFolderId={folderId}
        currentFolderPath={path.map((part) => part.name).join(" / ")}
        onChange={changeDialog}
        onDone={(message) => {
          changeDialog(null);
          clearSelection();
          setUndo(null);
          setSuccess(message);
          reload();
        }}
        onStale={reload}
      />
    </div>
  );
}
