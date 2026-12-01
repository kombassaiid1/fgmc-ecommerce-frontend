"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Banner,
  BlockStack,
  Box,
  Button,
  DropZone,
  Form,
  Icon,
  InlineStack,
  Modal,
  Pagination,
  Spinner,
  Text,
  TextField,
} from "@shopify/polaris";
import { DeleteIcon, FileIcon, FolderAddIcon, FolderIcon, PlayIcon, SearchIcon } from "@shopify/polaris-icons";

import {
  createMediaFolder,
  deleteMedia,
  deleteMediaFolder,
  findOwnerImageFolder,
  listMedia,
  listMediaFolders,
  uploadMedia,
  type MediaFolder,
  type MediaFolderListing,
  type MediaItem,
  type MediaOwner,
} from "@/lib/api/media";
import folderStyles from "@/app/admin_ben/(dashboard)/apparence/media/folders.module.css";
export type { MediaItem };
import styles from "./media-picker-dialog.module.css";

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
const EMPTY_SELECTED_URLS: string[] = [];
const EMPTY_FOLDERS: MediaFolderListing = { folders: [], path: [] };

function detectKind(item: MediaItem): "image" | "video" | "file" {
  const type = (item.fileType ?? "").toLowerCase();
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (!type && /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|tiff?|webp)(?:[?#]|$)/i.test(item.url)) return "image";
  return "file";
}

export function MediaPickerDialog({
  open,
  selectedUrl,
  selectedUrls,
  multiple = false,
  imagesOnly = false,
  owner,
  onClose,
  onSelect,
  onSelectMany,
}: MediaPickerDialogProps) {
  const safeSelectedUrls = selectedUrls ?? EMPTY_SELECTED_URLS;
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [selected, setSelected] = useState<MediaItem | null>(null);
  // Whole items, not just ids: a selection is kept while browsing from folder to folder.
  const [selectedItems, setSelectedItems] = useState<Map<string, MediaItem>>(new Map());
  const seededUrls = useRef(new Set<string>());
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [folderListing, setFolderListing] = useState<MediaFolderListing>(EMPTY_FOLDERS);
  const [refreshKey, setRefreshKey] = useState(0);
  const [folderPage, setFolderPage] = useState(1);
  const [recentUploads, setRecentUploads] = useState<MediaItem[]>([]);
  // For a product, brand...: the dialog opens in its images folder, so that folder is looked up before listing.
  const [located, setLocated] = useState(false);
  const [homeFolderId, setHomeFolderId] = useState<string | null>(null);
  // null = the "new folder" form is closed.
  const [newFolderName, setNewFolderName] = useState<string | null>(null);
  const [newFolderError, setNewFolderError] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  // The id of the file or folder waiting for its deletion to be confirmed, inside its own card.
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const ownerType = owner?.ownerType;
  const ownerId = owner?.ownerId;
  const ready = !ownerType || !ownerId || located;
  // Searching looks through every folder; otherwise the dialog shows the folder being browsed.
  const searching = debouncedSearch.length > 0;
  const availableItems = useMemo(() => {
    // Files just uploaded stay visible, even when they were filed in another folder (the item's own).
    const recentIds = new Set(recentUploads.map((item) => item.id));
    const all = [...recentUploads, ...items.filter((item) => !recentIds.has(item.id))];
    return imagesOnly ? all.filter((item) => detectKind(item) === "image") : all;
  }, [imagesOnly, items, recentUploads]);

  useEffect(() => {
    if (!open) return;
    const timeout = setTimeout(() => {
      setPage(1);
      setFolderPage(1);
      setDebouncedSearch(search.trim());
    }, 220);
    return () => clearTimeout(timeout);
  }, [open, search]);

  useEffect(() => {
    if (!open || !ownerType || !ownerId) return;
    let cancelled = false;
    findOwnerImageFolder(ownerType, ownerId)
      .then(({ folderId }) => {
        if (cancelled || !folderId) return;
        setHomeFolderId(folderId);
        setCurrentFolderId(folderId);
      })
      // Not found: the dialog simply opens on the whole library.
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLocated(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, ownerId, ownerType]);

  useEffect(() => {
    if (!open || !ready) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await listMedia({
          page,
          limit: LIMIT,
          search: debouncedSearch,
          folderId: debouncedSearch ? undefined : currentFolderId ?? "root",
        });
        if (cancelled) return;
        setItems(response.data);
        setTotalPages(Math.max(1, response.meta.totalPages || 1));
      } catch (loadError) {
        if (cancelled) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Impossible de charger la mediatheque."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [currentFolderId, debouncedSearch, open, page, ready, refreshKey]);

  useEffect(() => {
    if (!open || !ready) return;
    let cancelled = false;
    listMediaFolders(currentFolderId, folderPage, debouncedSearch)
      .then((listing) => {
        if (!cancelled) setFolderListing(listing);
      })
      .catch((folderError) => {
        if (!cancelled) setError(folderError instanceof Error ? folderError.message : "Impossible de charger les dossiers.");
      });
    return () => {
      cancelled = true;
    };
  }, [currentFolderId, debouncedSearch, folderPage, open, ready, refreshKey]);

  // The next opening starts over, with a fresh selection.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) setWasOpen(open);
  if (wasOpen && !open) {
    setSelected(null);
    setSelectedItems(new Map());
    setCurrentFolderId(null);
    setLocated(false);
    setHomeFolderId(null);
    setConfirmingId(null);
    setNewFolderName(null);
    setNewFolderError(null);
    setFolderPage(1);
    setFolderListing(EMPTY_FOLDERS);
    setRecentUploads([]);
    setItems([]);
    setSearch("");
    setDebouncedSearch("");
    setPage(1);
    setSuccess(null);
  }

  useEffect(() => {
    if (!open) seededUrls.current.clear();
  }, [open]);

  // Marks the files already in use as they show up, without dropping what was picked in other folders.
  useEffect(() => {
    if (!open) return;
    const wanted = multiple ? safeSelectedUrls : selectedUrl ? [selectedUrl] : [];
    const found = availableItems.filter((item) => wanted.includes(item.url) && !seededUrls.current.has(item.url));
    if (found.length === 0) return;
    for (const item of found) seededUrls.current.add(item.url);
    if (multiple) {
      setSelectedItems((prev) => {
        const next = new Map(prev);
        for (const item of found) next.set(item.id, item);
        return next;
      });
      return;
    }
    setSelected((prev) => prev ?? found[0]);
  }, [availableItems, multiple, open, safeSelectedUrls, selectedUrl]);

  const openFolder = (folderId: string | null) => {
    setPage(1);
    setSearch("");
    setDebouncedSearch("");
    setItems([]);
    setRecentUploads([]);
    setFolderPage(1);
    setFolderListing(EMPTY_FOLDERS);
    setNewFolderName(null);
    setNewFolderError(null);
    setConfirmingId(null);
    setCurrentFolderId(folderId);
  };

  const runDelete = async (id: string, remove: () => Promise<void>, done: string, onDeleted: () => void) => {
    setDeletingId(id);
    setError(null);
    setSuccess(null);
    try {
      await remove();
      onDeleted();
      setSuccess(done);
      setRefreshKey((key) => key + 1);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Suppression impossible.");
    } finally {
      setDeletingId(null);
      setConfirmingId(null);
    }
  };

  const deleteFile = (item: MediaItem) =>
    runDelete(item.id, () => deleteMedia(item.path), "Fichier supprime.", () => {
      setSelected((prev) => (prev?.id === item.id ? null : prev));
      setSelectedItems((prev) => {
        const next = new Map(prev);
        next.delete(item.id);
        return next;
      });
      setRecentUploads((prev) => prev.filter((entry) => entry.id !== item.id));
      setItems((prev) => prev.filter((entry) => entry.id !== item.id));
      // The last file of a page: show the page before.
      if (availableItems.length === 1) setPage((prev) => Math.max(1, prev - 1));
    });

  const deleteFolder = (folder: MediaFolder) =>
    runDelete(folder.id, () => deleteMediaFolder(folder.id), "Dossier supprime.", () => {
      // Uploads must not target a folder that is gone.
      if (homeFolderId === folder.id) setHomeFolderId(null);
    });

  const closeNewFolderForm = () => {
    setNewFolderName(null);
    setNewFolderError(null);
  };

  const submitNewFolder = async () => {
    const name = newFolderName?.trim();
    if (!name || creatingFolder) return;
    setCreatingFolder(true);
    setNewFolderError(null);
    try {
      const folder = await createMediaFolder(name, currentFolderId);
      // Straight into the new folder, ready for the upload.
      openFolder(folder.id);
    } catch (createError) {
      setNewFolderError(createError instanceof Error ? createError.message : "Impossible de creer le dossier.");
    } finally {
      setCreatingFolder(false);
    }
  };

  const selectedId = useMemo(() => selected?.id ?? null, [selected?.id]);

  const uploadFromPicker = async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) return;
    setUploading(true);
    setError(null);
    setSuccess(null);

    // At the top or in the item's starting folder, files are filed with the item by type;
    // in any other folder, they go to the folder on screen.
    const fileWithOwner = currentFolderId === null || currentFolderId === homeFolderId;
    const results = await Promise.allSettled(
      acceptedFiles.map((file) =>
        uploadMedia({ file, owner: fileWithOwner ? owner : undefined, folderId: currentFolderId ?? undefined })
      )
    );
    const fulfilled = results.filter(
      (r): r is PromiseFulfilledResult<MediaItem> => r.status === "fulfilled"
    );
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected"
    );

    if (fulfilled.length > 0) {
      setSuccess(
        rejected.length > 0
          ? `${fulfilled.length} fichier(s) televerse(s), ${rejected.length} echec(s).`
          : `${fulfilled.length} fichier(s) televerse(s) avec succes.`
      );
    }
    if (rejected.length > 0) {
      const firstError = rejected[0].reason;
      setError(
        firstError instanceof Error
          ? firstError.message
          : "Certains fichiers n'ont pas pu etre televerses."
      );
    }

    const uploaded = fulfilled.map((result) => result.value);
    if (uploaded.length > 0) {
      setRecentUploads((prev) => [...uploaded, ...prev]);
      if (!multiple) setSelected(uploaded[uploaded.length - 1]);
      setPage(1);
      setRefreshKey((key) => key + 1);
    }
    setUploading(false);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={imagesOnly ? "Choisir une image" : "Choisir un media"}
      primaryAction={{
        content: multiple ? "Utiliser les medias" : imagesOnly ? "Utiliser cette image" : "Utiliser ce media",
        disabled: multiple ? selectedItems.size === 0 : !selected,
        onAction: () => {
          if (multiple) {
            const picked = Array.from(selectedItems.values());
            if (picked.length === 0) return;
            if (onSelectMany) {
              onSelectMany(picked);
            } else {
              onSelect(picked[0]);
            }
            return;
          }
          if (!selected) return;
          onSelect(selected);
        },
      }}
      secondaryActions={[{ content: "Annuler", onAction: onClose }]}
      size="large"
    >
      <Modal.Section>
        <BlockStack gap="300">
          <DropZone
            type="file"
            allowMultiple
            accept={imagesOnly ? "image/*" : "image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip"}
            onDrop={(_, acceptedFiles) => {
              void uploadFromPicker(acceptedFiles);
            }}
            disabled={uploading}
          >
            <DropZone.FileUpload
              actionTitle={uploading ? "Televersement..." : "Televerser des fichiers"}
              actionHint="Glissez-deposez ou cliquez pour ajouter"
            />
          </DropZone>

          <TextField
            label="Recherche"
            value={search}
            onChange={setSearch}
            autoComplete="off"
            placeholder="Fichier ou dossier..."
            prefix={<Icon source={SearchIcon} />}
          />
          {error ? <Banner tone="critical" title={error} /> : null}
          {success ? <Banner tone="success" title={success} /> : null}

          {searching ? (
            <Text as="p" tone="subdued">
              Resultats de la recherche dans tous les dossiers.
            </Text>
          ) : (
            <BlockStack gap="200">
              <InlineStack align="space-between" blockAlign="center" gap="200">
                <nav aria-label="Chemin du dossier" className={folderStyles.crumbs}>
                  <Button variant="plain" onClick={() => openFolder(null)} disabled={currentFolderId === null}>
                    Bibliotheque
                  </Button>
                  {folderListing.path.map((part, index) => (
                    <span key={part.id} className={folderStyles.crumbs}>
                      <Text as="span" tone="subdued">/</Text>
                      <Button
                        variant="plain"
                        onClick={() => openFolder(part.id)}
                        disabled={index === folderListing.path.length - 1}
                      >
                        {part.name}
                      </Button>
                    </span>
                  ))}
                </nav>
                <Button
                  icon={FolderAddIcon}
                  disabled={!ready || newFolderName !== null}
                  onClick={() => setNewFolderName("")}
                >
                  Nouveau dossier
                </Button>
              </InlineStack>
              {newFolderName !== null ? (
                <Form onSubmit={() => void submitNewFolder()}>
                  <BlockStack gap="200">
                    <TextField
                      label="Nom du dossier"
                      value={newFolderName}
                      onChange={(value) => {
                        setNewFolderName(value);
                        setNewFolderError(null);
                      }}
                      error={newFolderError ?? undefined}
                      autoComplete="off"
                      maxLength={120}
                      autoFocus
                      disabled={creatingFolder}
                      helpText={
                        folderListing.path.length > 0
                          ? `Sera cree dans ${folderListing.path.map((part) => part.name).join(" / ")}.`
                          : "Sera cree dans la bibliotheque."
                      }
                    />
                    <InlineStack gap="200">
                      <Button submit variant="primary" loading={creatingFolder} disabled={!newFolderName.trim()}>
                        Creer
                      </Button>
                      <Button disabled={creatingFolder} onClick={() => closeNewFolderForm()}>
                        Annuler
                      </Button>
                    </InlineStack>
                  </BlockStack>
                </Form>
              ) : null}
            </BlockStack>
          )}
          {folderListing.folders.length > 0 ? (
            <div className={folderStyles.folderGrid}>
              {folderListing.folders.map((folder) => (
                <div key={folder.id} className={folderStyles.folderCard} style={{ flexWrap: "wrap" }}>
                  <button type="button" className={folderStyles.folderOpen} onClick={() => openFolder(folder.id)}>
                    <Icon source={FolderIcon} tone="subdued" />
                    <span style={{ minWidth: 0 }}>
                      <Text as="p" variant="bodyMd" fontWeight="medium">
                        <span className={folderStyles.folderName}>{folder.name}</span>
                      </Text>
                      <Text as="p" variant="bodySm" tone="subdued">
                        {folder.folderCount > 0
                          ? `${folder.folderCount} dossier(s)`
                          : `${folder.mediaCount} fichier(s)`}
                      </Text>
                    </span>
                  </button>
                  {folder.kind !== "container" && confirmingId !== folder.id ? (
                    <Button
                      icon={DeleteIcon}
                      variant="tertiary"
                      tone="critical"
                      accessibilityLabel={`Supprimer le dossier ${folder.name}`}
                      disabled={deletingId !== null}
                      onClick={() => setConfirmingId(folder.id)}
                    />
                  ) : null}
                  {confirmingId === folder.id ? (
                    <div style={{ flexBasis: "100%" }}>
                      <BlockStack gap="100">
                        <Text as="p" variant="bodySm">
                          Supprimer ce dossier et ses sous-dossiers vides ?
                        </Text>
                        <InlineStack gap="200">
                          <Button
                            size="slim"
                            variant="primary"
                            tone="critical"
                            loading={deletingId === folder.id}
                            onClick={() => void deleteFolder(folder)}
                          >
                            Supprimer
                          </Button>
                          <Button size="slim" disabled={deletingId === folder.id} onClick={() => setConfirmingId(null)}>
                            Annuler
                          </Button>
                        </InlineStack>
                      </BlockStack>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
          {(folderListing.meta?.totalPages ?? 1) > 1 ? (
            <InlineStack align="space-between" blockAlign="center">
              <Text as="p" tone="subdued">
                {`Dossiers : page ${folderListing.meta?.page} / ${folderListing.meta?.totalPages} - ${folderListing.meta?.total} dossier(s)`}
              </Text>
              <Pagination
                type="table"
                accessibilityLabel="Pages de dossiers"
                hasPrevious={(folderListing.meta?.page ?? 1) > 1}
                hasNext={(folderListing.meta?.page ?? 1) < (folderListing.meta?.totalPages ?? 1)}
                onPrevious={() => setFolderPage((folderListing.meta?.page ?? 1) - 1)}
                onNext={() => setFolderPage((folderListing.meta?.page ?? 1) + 1)}
              />
            </InlineStack>
          ) : null}

          {loading || !ready ? (
            <Box padding="400">
              <InlineStack align="center">
                <Spinner accessibilityLabel="Chargement des medias" />
              </InlineStack>
            </Box>
          ) : availableItems.length === 0 ? (
            <Text as="p" tone="subdued">
              {!searching && folderListing.folders.length > 0
                ? "Ouvrez un dossier pour voir ses fichiers."
                : imagesOnly ? "Aucune image trouvée sur cette page." : "Aucun media trouve."}
            </Text>
          ) : (
            <div className={styles.grid}>
              {availableItems.map((item) => {
                const kind = detectKind(item);
                const selectedCard = multiple
                  ? selectedItems.has(item.id)
                  : selectedId === item.id;

                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      aria-pressed={selectedCard}
                      className={`${styles.cardButton} ${
                        selectedCard ? styles.cardButtonSelected : ""
                      }`}
                      onClick={() => {
                        if (multiple) {
                          setSelectedItems((prev) => {
                            const next = new Map(prev);
                            if (next.has(item.id)) {
                              next.delete(item.id);
                            } else {
                              next.set(item.id, item);
                            }
                            return next;
                          });
                          return;
                        }
                        setSelected(item);
                      }}
                    >
                      {kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.url}
                          alt={item.altText ?? item.name}
                          className={styles.preview}
                          loading="lazy"
                        />
                      ) : (
                        <Box
                          minHeight="120px"
                          background="bg-surface-secondary"
                          borderColor="border"
                        >
                          <InlineStack align="center" blockAlign="center">
                            <Box padding="400">
                              <Icon source={kind === "video" ? PlayIcon : FileIcon} />
                            </Box>
                          </InlineStack>
                        </Box>
                      )}
                      <div className={styles.meta}>
                        <Text as="p" variant="bodySm" fontWeight="medium">
                          <span className={styles.name}>{item.name}</span>
                        </Text>
                      </div>
                    </button>
                    <Box paddingBlockStart="100">
                      {confirmingId === item.id ? (
                        <BlockStack gap="100">
                          <Text as="p" variant="bodySm">
                            {safeSelectedUrls.includes(item.url) || selectedUrl === item.url
                              ? "Ce fichier est utilise ici. Le supprimer definitivement ?"
                              : "Supprimer definitivement ? Les pages et produits qui l'utilisent ne l'afficheront plus."}
                          </Text>
                          <InlineStack gap="200">
                            <Button
                              size="slim"
                              variant="primary"
                              tone="critical"
                              loading={deletingId === item.id}
                              onClick={() => void deleteFile(item)}
                            >
                              Supprimer
                            </Button>
                            <Button size="slim" disabled={deletingId === item.id} onClick={() => setConfirmingId(null)}>
                              Annuler
                            </Button>
                          </InlineStack>
                        </BlockStack>
                      ) : (
                        <Button
                          icon={DeleteIcon}
                          variant="tertiary"
                          tone="critical"
                          accessibilityLabel={`Supprimer ${item.name}`}
                          disabled={deletingId !== null}
                          onClick={() => setConfirmingId(item.id)}
                        >
                          Supprimer
                        </Button>
                      )}
                    </Box>
                  </div>
                );
              })}
            </div>
          )}

          <InlineStack align="end">
            <Pagination
              type="table"
              hasPrevious={page > 1}
              hasNext={page < totalPages}
              onPrevious={() => setPage((prev) => Math.max(1, prev - 1))}
              onNext={() => setPage((prev) => Math.min(totalPages, prev + 1))}
            />
          </InlineStack>
        </BlockStack>
      </Modal.Section>
    </Modal>
  );
}
