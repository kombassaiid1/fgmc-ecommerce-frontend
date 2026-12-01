"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Banner,
  BlockStack,
  Box,
  Button,
  Card,
  Divider,
  DropZone,
  Icon,
  InlineStack,
  Modal,
  Pagination,
  ProgressBar,
  Select,
  Spinner,
  Text,
  TextField,
  Tooltip,
} from "@shopify/polaris";
import {
  DeleteIcon,
  EditIcon,
  FileIcon,
  FolderAddIcon,
  FolderIcon,
  ImageIcon,
  PlayIcon,
  RefreshIcon,
  SearchIcon,
  ViewIcon,
} from "@shopify/polaris-icons";

import {
  createMediaFolder,
  deleteMedia,
  deleteMediaFolder,
  getMediaUploadProgress,
  listAllMediaFolders,
  listMedia,
  listMediaFolders,
  moveMediaToFolder,
  renameMediaFolder,
  uploadMedia,
  type MediaFolder,
  type MediaFolderListing,
  type MediaItem,
  type MediaListResponse,
} from "@/lib/api/media";
import styles from "./media.module.css";
import folderStyles from "./folders.module.css";

type FileViewMode = "all" | "image" | "video" | "file";

const TYPE_OPTIONS = [
  { label: "Tous", value: "all" },
  { label: "Images", value: "image" },
  { label: "Videos", value: "video" },
  { label: "Fichiers", value: "file" },
];

const LIMIT = 24;

function formatBytes(size?: number) {
  if (!size || size <= 0) return "-";
  const units = ["B", "KB", "MB", "GB"];
  let value = size;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(value >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function detectKind(item: MediaItem): Exclude<FileViewMode, "all"> {
  const type = (item.fileType ?? "").toLowerCase();
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  return "file";
}

function createUploadId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `upload-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function AdminMediaPage() {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterMode, setFilterMode] = useState<FileViewMode>("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatusText, setUploadStatusText] = useState<string | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [folderListing, setFolderListing] = useState<MediaFolderListing>({ folders: [], path: [] });
  const [folderPage, setFolderPage] = useState(1);
  const folderRequest = useRef(0);
  const [folderDialog, setFolderDialog] = useState<{ mode: "create" } | { mode: "rename"; folder: MediaFolder } | null>(null);
  const [folderName, setFolderName] = useState("");
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderToDelete, setFolderToDelete] = useState<MediaFolder | null>(null);
  const [itemToMove, setItemToMove] = useState<MediaItem | null>(null);
  const [moveOptions, setMoveOptions] = useState<{ label: string; value: string }[]>([]);
  const [moveTarget, setMoveTarget] = useState("");
  const [itemToDelete, setItemToDelete] = useState<MediaItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [response, setResponse] = useState<MediaListResponse>({
    data: [],
    meta: {
      total: 0,
      page: 1,
      limit: LIMIT,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  });

  useEffect(() => {
    const timeout = setTimeout(() => {
      setPage(1);
      setFolderPage(1);
      setDebouncedSearch(search.trim());
    }, 250);
    return () => clearTimeout(timeout);
  }, [search]);

  // Searching looks through every folder; otherwise the page shows the folder being browsed.
  const searching = debouncedSearch.length > 0;

  const loadFolders = async (folderId = currentFolderId, targetPage = folderPage) => {
    const request = ++folderRequest.current;
    try {
      const listing = await listMediaFolders(folderId, targetPage, debouncedSearch);
      // A slower answer for a folder or page already left is ignored.
      if (request === folderRequest.current) setFolderListing(listing);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Impossible de charger les dossiers.");
    }
  };

  const loadMedia = async (targetPage = page) => {
    setLoading(true);
    setError(null);
    try {
      const data = await listMedia({
        page: targetPage,
        limit: LIMIT,
        search: debouncedSearch,
        folderId: searching ? undefined : currentFolderId ?? "root",
      });
      setResponse(data);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Impossible de charger les medias."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMedia(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch, currentFolderId]);

  useEffect(() => {
    void loadFolders(currentFolderId, folderPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentFolderId, folderPage, debouncedSearch]);

  const openFolder = (folderId: string | null) => {
    setPage(1);
    setSearch("");
    setDebouncedSearch("");
    setFolderPage(1);
    setFolderListing({ folders: [], path: [] });
    setCurrentFolderId(folderId);
  };

  const submitFolderDialog = async () => {
    if (!folderDialog || !folderName.trim()) return;
    setFolderBusy(true);
    setError(null);
    setSuccess(null);
    try {
      if (folderDialog.mode === "create") {
        await createMediaFolder(folderName.trim(), currentFolderId);
        setSuccess(`Dossier « ${folderName.trim()} » cree.`);
      } else {
        await renameMediaFolder(folderDialog.folder.id, folderName.trim());
        setSuccess("Dossier renomme.");
      }
      setFolderDialog(null);
      await loadFolders();
    } catch (folderError) {
      setError(folderError instanceof Error ? folderError.message : "Operation impossible.");
    } finally {
      setFolderBusy(false);
    }
  };

  const confirmDeleteFolder = async () => {
    if (!folderToDelete) return;
    setFolderBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await deleteMediaFolder(folderToDelete.id);
      setSuccess("Dossier supprime.");
      setFolderToDelete(null);
      await loadFolders();
    } catch (folderError) {
      setError(folderError instanceof Error ? folderError.message : "Impossible de supprimer ce dossier.");
      setFolderToDelete(null);
    } finally {
      setFolderBusy(false);
    }
  };

  const startMove = async (item: MediaItem) => {
    setItemToMove(item);
    setMoveTarget(item.folderId ?? "");
    try {
      const all = await listAllMediaFolders();
      setMoveOptions([
        { label: "Non classes", value: "" },
        ...all.map((folder) => ({ label: folder.label, value: folder.id })),
      ]);
    } catch (moveError) {
      setError(moveError instanceof Error ? moveError.message : "Impossible de charger les dossiers.");
      setItemToMove(null);
    }
  };

  const confirmMove = async () => {
    if (!itemToMove) return;
    setFolderBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await moveMediaToFolder([itemToMove.id], moveTarget || null);
      setSuccess("Fichier deplace.");
      setItemToMove(null);
      await Promise.all([loadMedia(page), loadFolders()]);
    } catch (moveError) {
      setError(moveError instanceof Error ? moveError.message : "Impossible de deplacer ce fichier.");
    } finally {
      setFolderBusy(false);
    }
  };

  const visibleItems = useMemo(() => {
    if (filterMode === "all") return response.data;
    return response.data.filter((item) => detectKind(item) === filterMode);
  }, [filterMode, response.data]);

  const counts = useMemo(() => {
    const all = response.data.length;
    let images = 0;
    let videos = 0;
    let files = 0;
    for (const item of response.data) {
      const kind = detectKind(item);
      if (kind === "image") images += 1;
      else if (kind === "video") videos += 1;
      else files += 1;
    }
    return { all, images, videos, files };
  }, [response.data]);

  const uploadFiles = async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) return;
    setUploading(true);
    setUploadProgress(0);
    setUploadStatusText(`0 / ${acceptedFiles.length}`);
    setError(null);
    setSuccess(null);

    const totalBytes = acceptedFiles.reduce(
      (sum, file) => sum + Math.max(file.size, 1),
      0
    );
    let doneBytes = 0;
    let okCount = 0;
    let failCount = 0;
    let firstError: unknown = null;

    for (let index = 0; index < acceptedFiles.length; index += 1) {
      const file = acceptedFiles[index];
      const fileSize = Math.max(file.size, 1);
      const uploadId = createUploadId();
      setUploadStatusText(`${index + 1} / ${acceptedFiles.length} - ${file.name}`);

      let keepPolling = true;
      const pollBackendProgress = async () => {
        while (keepPolling) {
          try {
            const backendState = await getMediaUploadProgress(uploadId);
            const backendFilePercent = Math.min(
              100,
              Math.max(0, Math.round(backendState.progress))
            );
            const globalPercent = Math.round(
              ((doneBytes + (backendFilePercent / 100) * fileSize) / totalBytes) * 100
            );
            setUploadProgress(Math.min(100, Math.max(0, globalPercent)));
            setUploadStatusText(
              `${index + 1} / ${acceptedFiles.length} - ${backendState.message}`
            );

            if (backendState.status === "failed") {
              throw new Error(backendState.error ?? backendState.message);
            }
            if (backendState.status === "completed") {
              break;
            }
          } catch {
            // Ignore transient polling errors (e.g. progress not yet created).
          }
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      };

      const pollTask = pollBackendProgress();

      try {
        await uploadMedia({ file, folderId: currentFolderId ?? undefined }, { uploadId, fileSize });
        okCount += 1;
      } catch (uploadError) {
        failCount += 1;
        firstError ??= uploadError;
      } finally {
        keepPolling = false;
        await pollTask;
        doneBytes += fileSize;
        setUploadProgress(Math.round((doneBytes / totalBytes) * 100));
      }
    }

    if (okCount > 0) {
      setSuccess(
        failCount > 0
          ? `${okCount} fichier(s) televerse(s), ${failCount} echec(s).`
          : `${okCount} fichier(s) televerse(s) avec succes.`
      );
    }

    if (failCount > 0) {
      setError(
        firstError instanceof Error
          ? firstError.message
          : "Certains fichiers n'ont pas pu etre televerses."
      );
    }

    setUploadProgress(100);
    setUploadStatusText("Televersement termine");
    setUploading(false);
    await Promise.all([loadMedia(1), loadFolders()]);
    setPage(1);
    setTimeout(() => {
      setUploadProgress(0);
      setUploadStatusText(null);
    }, 900);
  };

  const handleDelete = async (item: MediaItem) => {
    setDeleting(true);
    setError(null);
    setSuccess(null);
    try {
      await deleteMedia(item.path);
      setSuccess("Fichier supprime.");
      await Promise.all([loadMedia(page), loadFolders()]);
      setItemToDelete(null);
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Impossible de supprimer ce fichier."
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <BlockStack gap="400">
      <Card>
        <BlockStack gap="200">
          <InlineStack align="space-between" blockAlign="center">
            <BlockStack gap="100">
              <Text as="h2" variant="headingLg">
                Bibliotheque media
              </Text>
              <Text as="p" tone="subdued">
                Televersez et gerez vos images, videos et fichiers depuis votre stockage media.
              </Text>
            </BlockStack>
            <InlineStack gap="200">
              <Badge tone="info">{`Total page: ${counts.all}`}</Badge>
              <Badge tone="success">{`Images: ${counts.images}`}</Badge>
              <Badge tone="attention">{`Videos: ${counts.videos}`}</Badge>
            </InlineStack>
          </InlineStack>
          <Divider />
          <div className={styles.panel}>
            <DropZone
              type="file"
              allowMultiple
              accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip"
              onDrop={(_, acceptedFiles) => {
                void uploadFiles(acceptedFiles);
              }}
              disabled={uploading}
            >
              <div className={styles.dropZone}>
                <DropZone.FileUpload
                  actionTitle={
                    uploading
                      ? `Televersement en cours... ${uploadProgress}%`
                      : "Ajouter des fichiers"
                  }
                  actionHint="Glissez-deposez ici ou cliquez pour choisir"
                />
              </div>
            </DropZone>
            {uploading ? (
              <Box paddingBlockStart="300">
                <BlockStack gap="200">
                  <InlineStack align="space-between">
                    <Text as="p" tone="subdued">
                      {uploadStatusText ?? "Televersement..."}
                    </Text>
                    <Text as="p" variant="bodyMd" fontWeight="medium">
                      {`${uploadProgress}%`}
                    </Text>
                  </InlineStack>
                  <ProgressBar progress={uploadProgress} tone="highlight" size="small" />
                </BlockStack>
              </Box>
            ) : null}
          </div>
        </BlockStack>
      </Card>

      {error ? <Banner tone="critical" title={error} /> : null}
      {success ? <Banner tone="success" title={success} /> : null}

      <Card>
        <BlockStack gap="300">
          <InlineStack align="space-between" blockAlign="end" gap="200">
            <Box minWidth="300px" width="55%">
              <TextField
                label="Rechercher un media ou un dossier"
                value={search}
                onChange={setSearch}
                autoComplete="off"
                prefix={<Icon source={SearchIcon} />}
                placeholder="Fichier ou dossier..."
              />
            </Box>
            <InlineStack gap="200">
              <Button
                icon={FolderAddIcon}
                onClick={() => {
                  setFolderName("");
                  setFolderDialog({ mode: "create" });
                }}
              >
                Nouveau dossier
              </Button>
              {TYPE_OPTIONS.map((option) => (
                <Button
                  key={option.value}
                  variant={filterMode === option.value ? "primary" : "secondary"}
                  onClick={() => setFilterMode(option.value as FileViewMode)}
                >
                  {option.label}
                </Button>
              ))}
              <Button
                icon={RefreshIcon}
                onClick={() => {
                  void loadMedia(page);
                }}
              >
                Actualiser
              </Button>
            </InlineStack>
          </InlineStack>

          {searching ? (
            <Text as="p" tone="subdued">
              Resultats de la recherche dans tous les dossiers.
            </Text>
          ) : (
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
          )}
          {folderListing.folders.length > 0 ? (
            <div className={folderStyles.folderGrid}>
              {folderListing.folders.map((folder) => (
                <div key={folder.id} className={folderStyles.folderCard}>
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
                  {folder.kind !== "container" ? (
                    <InlineStack gap="100" wrap={false}>
                      {!folder.kind && folder.ownerId === null ? (
                        <Tooltip content="Renommer">
                          <Button
                            icon={EditIcon}
                            accessibilityLabel={`Renommer ${folder.name}`}
                            onClick={() => {
                              setFolderName(folder.name);
                              setFolderDialog({ mode: "rename", folder });
                            }}
                          />
                        </Tooltip>
                      ) : null}
                      <Tooltip content="Supprimer">
                        <Button
                          icon={DeleteIcon}
                          tone="critical"
                          accessibilityLabel={`Supprimer ${folder.name}`}
                          onClick={() => setFolderToDelete(folder)}
                        />
                      </Tooltip>
                    </InlineStack>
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

          {loading ? (
            <Box padding="600">
              <InlineStack align="center">
                <Spinner accessibilityLabel="Chargement des medias" size="large" />
              </InlineStack>
            </Box>
          ) : visibleItems.length === 0 ? (
            <Box padding="500">
              <BlockStack gap="200">
                <Text as="p" tone="subdued">
                  {searching
                    ? "Aucun media trouve."
                    : currentFolderId === null
                      ? "Aucun fichier non classe a la racine."
                      : "Ce dossier ne contient aucun fichier."}
                </Text>
                <Text as="p" tone="subdued">
                  {searching
                    ? "Essayez un autre nom."
                    : "Ajoutez vos fichiers via la zone de televersement ci-dessus, ils iront dans ce dossier."}
                </Text>
              </BlockStack>
            </Box>
          ) : (
            <div className={styles.grid}>
              {visibleItems.map((item) => {
                const kind = detectKind(item);
                const isImage = kind === "image";
                return (
                  <article key={item.id} className={styles.mediaCard}>
                    <div className={styles.mediaPreview}>
                      {isImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.url}
                          alt={item.altText ?? item.name}
                          className={styles.thumb}
                          loading="lazy"
                        />
                      ) : (
                        <Icon source={kind === "video" ? PlayIcon : FileIcon} tone="subdued" />
                      )}
                    </div>
                    <div className={styles.meta}>
                      <BlockStack gap="100">
                        <Text as="p" variant="bodyMd" fontWeight="medium">
                          <span className={styles.filename}>{item.name}</span>
                        </Text>
                        <InlineStack gap="100">
                          <Badge icon={kind === "image" ? ImageIcon : kind === "video" ? PlayIcon : FileIcon}>
                            {kind === "image" ? "Image" : kind === "video" ? "Video" : "Fichier"}
                          </Badge>
                          <Text as="span" variant="bodySm" tone="subdued">
                            {formatBytes(item.fileSize)}
                          </Text>
                        </InlineStack>
                        <Text as="p" variant="bodySm" tone="subdued">
                          <span className={styles.subline}>{item.path}</span>
                        </Text>
                      </BlockStack>
                      <div className={styles.actions}>
                        <Tooltip content="Ouvrir">
                          <Button
                            icon={ViewIcon}
                            url={item.url}
                            external
                            target="_blank"
                            accessibilityLabel="Ouvrir le media"
                          />
                        </Tooltip>
                        <Tooltip content="Deplacer vers un dossier">
                          <Button
                            icon={FolderIcon}
                            accessibilityLabel="Deplacer le media"
                            onClick={() => {
                              void startMove(item);
                            }}
                          />
                        </Tooltip>
                        <Tooltip content="Supprimer">
                          <Button
                            icon={DeleteIcon}
                            tone="critical"
                            accessibilityLabel="Supprimer le media"
                            onClick={() => {
                              setItemToDelete(item);
                            }}
                          />
                        </Tooltip>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <InlineStack align="space-between" blockAlign="center">
            <Text as="p" tone="subdued">
              {`Page ${response.meta.page} / ${Math.max(response.meta.totalPages, 1)} - ${response.meta.total} media(s)`}
            </Text>
            <Pagination
              type="table"
              hasPrevious={response.meta.hasPreviousPage}
              hasNext={response.meta.hasNextPage}
              onPrevious={() => setPage((prev) => Math.max(1, prev - 1))}
              onNext={() =>
                setPage((prev) =>
                  response.meta.totalPages > 0
                    ? Math.min(response.meta.totalPages, prev + 1)
                    : prev + 1
                )
              }
            />
          </InlineStack>
        </BlockStack>
      </Card>

      <Modal
        open={folderDialog !== null}
        onClose={() => {
          if (!folderBusy) setFolderDialog(null);
        }}
        title={folderDialog?.mode === "rename" ? "Renommer le dossier" : "Nouveau dossier"}
        primaryAction={{
          content: folderDialog?.mode === "rename" ? "Renommer" : "Creer",
          loading: folderBusy,
          disabled: !folderName.trim(),
          onAction: () => {
            void submitFolderDialog();
          },
        }}
        secondaryActions={[{ content: "Annuler", disabled: folderBusy, onAction: () => setFolderDialog(null) }]}
      >
        <Modal.Section>
          <TextField
            label="Nom du dossier"
            value={folderName}
            onChange={setFolderName}
            autoComplete="off"
            maxLength={120}
            helpText={
              folderDialog?.mode === "create" && folderListing.path.length > 0
                ? `Sera cree dans ${folderListing.path.map((part) => part.name).join(" / ")}.`
                : undefined
            }
          />
        </Modal.Section>
      </Modal>

      <Modal
        open={folderToDelete !== null}
        onClose={() => {
          if (!folderBusy) setFolderToDelete(null);
        }}
        title="Supprimer le dossier"
        primaryAction={{
          content: "Supprimer",
          destructive: true,
          loading: folderBusy,
          onAction: () => {
            void confirmDeleteFolder();
          },
        }}
        secondaryActions={[{ content: "Annuler", disabled: folderBusy, onAction: () => setFolderToDelete(null) }]}
      >
        <Modal.Section>
          <Text as="p">
            {folderToDelete
              ? `Supprimer le dossier « ${folderToDelete.name} » et ses sous-dossiers vides ? Un dossier qui contient des fichiers ne peut pas etre supprime.`
              : ""}
          </Text>
        </Modal.Section>
      </Modal>

      <Modal
        open={itemToMove !== null}
        onClose={() => {
          if (!folderBusy) setItemToMove(null);
        }}
        title="Deplacer le fichier"
        primaryAction={{
          content: "Deplacer",
          loading: folderBusy,
          onAction: () => {
            void confirmMove();
          },
        }}
        secondaryActions={[{ content: "Annuler", disabled: folderBusy, onAction: () => setItemToMove(null) }]}
      >
        <Modal.Section>
          <Select
            label={itemToMove ? `Dossier de destination pour « ${itemToMove.name} »` : "Dossier de destination"}
            options={moveOptions}
            value={moveTarget}
            onChange={setMoveTarget}
          />
        </Modal.Section>
      </Modal>

      <Modal
        open={Boolean(itemToDelete)}
        onClose={() => {
          if (!deleting) {
            setItemToDelete(null);
          }
        }}
        title="Supprimer le fichier"
        primaryAction={
          itemToDelete
            ? {
                content: "Supprimer",
                destructive: true,
                loading: deleting,
                onAction: () => {
                  void handleDelete(itemToDelete);
                },
              }
            : undefined
        }
        secondaryActions={[
          {
            content: "Annuler",
            disabled: deleting,
            onAction: () => setItemToDelete(null),
          },
        ]}
      >
        <Modal.Section>
          <Text as="p">
            {itemToDelete
              ? `Voulez-vous vraiment supprimer "${itemToDelete.name}" ? La suppression est definitive : les pages et produits qui utilisent ce fichier ne l'afficheront plus.`
              : ""}
          </Text>
        </Modal.Section>
      </Modal>
    </BlockStack>
  );
}

