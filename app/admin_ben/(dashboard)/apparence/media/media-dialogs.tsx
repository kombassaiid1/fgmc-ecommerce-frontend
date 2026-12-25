import { useEffect, useRef, useState, type FormEvent } from "react";
import { Banner, BlockStack, Button, Checkbox, InlineStack, Modal, Select, Spinner, Text, TextField } from "@shopify/polaris";
import { ClipboardIcon, DeleteIcon, ExternalIcon, FolderIcon } from "@shopify/polaris-icons";

import {
  createMediaFolder,
  deleteMedia,
  deleteMediaFolder,
  emptyMediaFolderStep,
  getMediaFolderContents,
  listAllMediaFolders,
  moveMediaToFolder,
  renameMediaFolder,
  type MediaFolder,
  type MediaItem,
} from "@/lib/api/media";
import { errorMessage, formatBytes, formatDate, KIND_LABELS, kindOf, plural } from "./media-utils";
import styles from "./media.module.css";

export type MediaDialog =
  | { type: "create" }
  | { type: "rename"; folder: MediaFolder }
  | { type: "deleteFolder"; folder: MediaFolder }
  | { type: "emptyFolder"; folder: { id: string; name: string } }
  | { type: "move"; items: MediaItem[] }
  | { type: "delete"; items: MediaItem[] }
  | { type: "details"; item: MediaItem };

type Props = {
  dialog: MediaDialog | null;
  currentFolderId: string | null;
  /** "Produits / Chaise" for the folder being browsed, empty at the top. */
  currentFolderPath: string;
  onChange: (dialog: MediaDialog | null) => void;
  /** Something changed on the server: reload and say what happened. */
  onDone: (message: string) => void;
  /** Something may have changed although the action failed. */
  onStale: () => void;
};

/** Each dialog is mounted afresh when it opens, so its fields and errors start clean. */
export function MediaDialogs({ dialog, ...props }: Props) {
  if (!dialog) return null;
  if (dialog.type === "details") return <DetailsDialog item={dialog.item} onChange={props.onChange} />;
  if (dialog.type === "create" || dialog.type === "rename") return <NameDialog dialog={dialog} {...props} />;
  if (dialog.type === "move") return <MoveDialog items={dialog.items} {...props} />;
  if (dialog.type === "deleteFolder") return <DeleteFolderDialog folder={dialog.folder} {...props} />;
  if (dialog.type === "emptyFolder") return <EmptyFolderDialog folder={dialog.folder} {...props} />;
  return <DeleteDialog items={dialog.items} {...props} />;
}

function useSubmit(fallback: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure, fallback));
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function NameDialog({
  dialog,
  currentFolderId,
  currentFolderPath,
  onChange,
  onDone,
}: Omit<Props, "dialog"> & { dialog: Extract<MediaDialog, { type: "create" | "rename" }> }) {
  const [name, setName] = useState(dialog.type === "rename" ? dialog.folder.name : "");
  const { busy, error, run } = useSubmit("Opération impossible.");
  const renaming = dialog.type === "rename";

  const submit = () => {
    const value = name.trim();
    if (!value || busy) return;
    void run(async () => {
      if (dialog.type === "rename") await renameMediaFolder(dialog.folder.id, value);
      else await createMediaFolder(value, currentFolderId);
      onDone(renaming ? "Dossier renommé." : `Dossier « ${value} » créé.`);
    });
  };

  return (
    <Modal
      open
      onClose={() => !busy && onChange(null)}
      title={renaming ? "Renommer le dossier" : "Nouveau dossier"}
      primaryAction={{ content: renaming ? "Renommer" : "Créer", loading: busy, disabled: !name.trim(), onAction: submit }}
      secondaryActions={[{ content: "Annuler", disabled: busy, onAction: () => onChange(null) }]}
    >
      <Modal.Section>
        <BlockStack gap="300">
          {error ? <Banner tone="critical">{error}</Banner> : null}
          <form
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              submit();
            }}
          >
            <TextField
              label="Nom du dossier"
              value={name}
              onChange={setName}
              autoComplete="off"
              autoFocus
              maxLength={120}
              helpText={!renaming && currentFolderPath ? `Sera créé dans ${currentFolderPath}.` : undefined}
            />
          </form>
        </BlockStack>
      </Modal.Section>
    </Modal>
  );
}

function MoveDialog({
  items,
  currentFolderId,
  onChange,
  onDone,
}: Omit<Props, "dialog"> & { items: MediaItem[] }) {
  const [options, setOptions] = useState<{ label: string; value: string }[] | null>(null);
  const [target, setTarget] = useState((items.length === 1 ? items[0].folderId : currentFolderId) ?? "");
  const { busy, error, setError, run } = useSubmit("Impossible de déplacer les fichiers.");

  useEffect(() => {
    let active = true;
    listAllMediaFolders()
      .then((folders) => {
        if (!active) return;
        setOptions([{ label: "Non classés", value: "" }, ...folders.map((folder) => ({ label: folder.label, value: folder.id }))]);
      })
      .catch((failure) => {
        if (active) setError(errorMessage(failure, "Impossible de charger les dossiers."));
      });
    return () => {
      active = false;
    };
  }, [setError]);

  return (
    <Modal
      open
      onClose={() => !busy && onChange(null)}
      title={items.length === 1 ? "Déplacer le fichier" : `Déplacer ${plural(items.length, "fichier")}`}
      primaryAction={{
        content: "Déplacer",
        loading: busy,
        disabled: !options,
        onAction: () =>
          void run(async () => {
            await moveMediaToFolder(items.map((item) => item.id), target || null);
            onDone(items.length === 1 ? "Fichier déplacé." : `${plural(items.length, "fichier")} déplacés.`);
          }),
      }}
      secondaryActions={[{ content: "Annuler", disabled: busy, onAction: () => onChange(null) }]}
    >
      <Modal.Section>
        <BlockStack gap="300">
          {error ? <Banner tone="critical">{error}</Banner> : null}
          {options ? (
            <Select
              label="Dossier de destination"
              helpText={items.length === 1 ? items[0].name : undefined}
              options={options}
              value={target}
              onChange={setTarget}
            />
          ) : error ? null : (
            <InlineStack align="center">
              <Spinner size="small" accessibilityLabel="Chargement des dossiers" />
            </InlineStack>
          )}
        </BlockStack>
      </Modal.Section>
    </Modal>
  );
}

/** Empties slice by slice; stops between two slices when asked to. */
async function emptyFolder(id: string, onProgress: (files: number) => void, stopped: () => boolean) {
  let files = 0;
  while (!stopped()) {
    const step = await emptyMediaFolderStep(id);
    files += step.files;
    onProgress(files);
    if (step.done) return { files, done: true };
  }
  return { files, done: false };
}

function EmptyFolderDialog({
  folder,
  onChange,
  onDone,
  onStale,
}: Omit<Props, "dialog"> & { folder: { id: string; name: string } }) {
  const [contents, setContents] = useState<{ files: number; folders: number } | null>(null);
  const [typed, setTyped] = useState("");
  const [deleted, setDeleted] = useState(0);
  const stop = useRef(false);
  const { busy, error, setError, run } = useSubmit("Impossible de vider le dossier.");

  useEffect(() => {
    let active = true;
    getMediaFolderContents(folder.id)
      .then((data) => {
        if (active) setContents(data);
      })
      .catch((failure) => {
        if (active) setError(errorMessage(failure, "Impossible de lire le contenu du dossier."));
      });
    return () => {
      active = false;
    };
  }, [folder.id, setError]);

  const nothing = contents !== null && contents.files === 0 && contents.folders === 0;
  const matches = typed.trim().toLocaleLowerCase("fr") === folder.name.trim().toLocaleLowerCase("fr");

  const confirm = () =>
    void run(async () => {
      stop.current = false;
      try {
        const result = await emptyFolder(folder.id, setDeleted, () => stop.current);
        onDone(
          result.done
            ? `Dossier « ${folder.name} » vidé.`
            : `Arrêté : ${plural(result.files, "fichier")} supprimés, le reste est conservé.`,
        );
      } catch (failure) {
        // Some files may already be gone.
        onStale();
        throw failure;
      }
    });

  return (
    <Modal
      open
      onClose={() => !busy && onChange(null)}
      title={`Vider le dossier « ${folder.name} »`}
      primaryAction={{ content: "Tout supprimer", destructive: true, loading: busy, disabled: !contents || nothing || !matches, onAction: confirm }}
      secondaryActions={[
        busy
          ? { content: "Arrêter", onAction: () => (stop.current = true) }
          : { content: "Annuler", onAction: () => onChange(null) },
      ]}
    >
      <Modal.Section>
        <BlockStack gap="300">
          {error ? <Banner tone="critical">{error}</Banner> : null}
          {!contents ? (
            error ? null : (
              <InlineStack align="center">
                <Spinner size="small" accessibilityLabel="Lecture du contenu du dossier" />
              </InlineStack>
            )
          ) : nothing ? (
            <Text as="p">Ce dossier est déjà vide.</Text>
          ) : (
            <>
              <Text as="p" fontWeight="semibold">
                {`${plural(contents.files, "fichier")} et ${plural(contents.folders, "dossier")} seront supprimés. Le dossier « ${folder.name} » reste.`}
              </Text>
              <Banner tone="critical">
                Suppression définitive, sans corbeille : la boutique n’affichera plus ces images et documents.
              </Banner>
              <TextField
                label={`Pour confirmer, tapez : ${folder.name}`}
                value={typed}
                onChange={setTyped}
                autoComplete="off"
                disabled={busy}
              />
              {busy ? (
                <p role="status">
                  <Text as="span">{`${deleted.toLocaleString("fr-FR")} fichiers supprimés sur ${contents.files.toLocaleString("fr-FR")}. Gardez cette page ouverte.`}</Text>
                </p>
              ) : null}
            </>
          )}
        </BlockStack>
      </Modal.Section>
    </Modal>
  );
}

function DeleteFolderDialog({
  folder,
  onChange,
  onDone,
  onStale,
}: Omit<Props, "dialog"> & { folder: MediaFolder }) {
  const [contents, setContents] = useState<{ files: number; folders: number } | null>(null);
  const [agreed, setAgreed] = useState(false);
  const { busy, error, setError, run } = useSubmit("Suppression impossible.");

  useEffect(() => {
    let active = true;
    getMediaFolderContents(folder.id)
      .then((data) => {
        if (active) setContents(data);
      })
      .catch((failure) => {
        if (!active) return;
        setError(errorMessage(failure, "Impossible de lire le contenu du dossier."));
        // Without the count, only an empty folder can be deleted.
        setContents({ files: 0, folders: 0 });
      });
    return () => {
      active = false;
    };
  }, [folder.id, setError]);

  const files = contents?.files ?? 0;

  const confirm = () =>
    void run(async () => {
      try {
        if (files > 0) await emptyFolder(folder.id, () => {}, () => false);
        await deleteMediaFolder(folder.id);
      } catch (failure) {
        // Some files may already be gone.
        if (files > 0) onStale();
        throw failure;
      }
      onDone(files > 0 ? `Dossier « ${folder.name} » et ${plural(files, "fichier")} supprimés.` : "Dossier supprimé.");
    });

  return (
    <Modal
      open
      onClose={() => !busy && onChange(null)}
      title="Supprimer le dossier"
      primaryAction={{
        content: files > 0 ? `Supprimer le dossier et ${plural(files, "fichier")}` : "Supprimer",
        destructive: true,
        loading: busy,
        disabled: !contents || (files > 0 && !agreed),
        onAction: confirm,
      }}
      secondaryActions={[{ content: "Annuler", disabled: busy, onAction: () => onChange(null) }]}
    >
      <Modal.Section>
        <BlockStack gap="300">
          {error ? <Banner tone="critical">{error}</Banner> : null}
          {!contents ? (
            <InlineStack align="center">
              <Spinner size="small" accessibilityLabel="Lecture du contenu du dossier" />
            </InlineStack>
          ) : files > 0 ? (
            <>
              <Text as="p">
                {`Le dossier « ${folder.name} » contient ${plural(files, "fichier")}${contents.folders ? ` et ${plural(contents.folders, "sous-dossier")}` : ""}. Tout sera supprimé.`}
              </Text>
              <Banner tone="warning">
                La suppression est définitive : les pages et produits qui utilisent ces fichiers ne les afficheront plus.
              </Banner>
              <Checkbox
                label={files > 1 ? `Je veux supprimer définitivement ces ${files} fichiers` : "Je veux supprimer définitivement ce fichier"}
                checked={agreed}
                onChange={setAgreed}
                disabled={busy}
              />
            </>
          ) : (
            <Text as="p">{`Supprimer le dossier « ${folder.name} » et ses sous-dossiers vides ?`}</Text>
          )}
        </BlockStack>
      </Modal.Section>
    </Modal>
  );
}

function DeleteDialog({
  items,
  onChange,
  onDone,
  onStale,
}: Omit<Props, "dialog"> & { items: MediaItem[] }) {
  const { busy, error, run } = useSubmit("Suppression impossible.");
  const [remaining, setRemaining] = useState(items);

  const confirm = () =>
    void run(async () => {
      // One at a time; what failed stays listed so it can be tried again.
      const failed: MediaItem[] = [];
      let reason: unknown = null;
      for (const item of remaining) {
        try {
          await deleteMedia(item.path);
        } catch (failure) {
          failed.push(item);
          reason ??= failure;
        }
      }
      if (failed.length === 0) {
        onDone(items.length === 1 ? "Fichier supprimé." : `${plural(items.length, "fichier")} supprimés.`);
        return;
      }
      setRemaining(failed);
      if (failed.length < remaining.length) onStale();
      const detail = errorMessage(reason, "Suppression impossible.");
      throw new Error(items.length === 1 ? detail : `${plural(failed.length, "fichier")} non supprimé(s) : ${detail}`);
    });

  return (
    <Modal
      open
      onClose={() => !busy && onChange(null)}
      title={remaining.length === 1 ? "Supprimer le fichier" : `Supprimer ${plural(remaining.length, "fichier")}`}
      primaryAction={{ content: "Supprimer", destructive: true, loading: busy, onAction: confirm }}
      secondaryActions={[{ content: "Annuler", disabled: busy, onAction: () => onChange(null) }]}
    >
      <Modal.Section>
        <BlockStack gap="300">
          {error ? <Banner tone="critical">{error}</Banner> : null}
          <Text as="p">
            La suppression est définitive : les pages et produits qui utilisent {remaining.length === 1 ? "ce fichier ne l’afficheront" : "ces fichiers ne les afficheront"} plus.
          </Text>
          <ul className={styles.deleteList}>
            {remaining.map((item) => (
              <li key={item.id}>{item.name}</li>
            ))}
          </ul>
        </BlockStack>
      </Modal.Section>
    </Modal>
  );
}

function DetailsDialog({ item, onChange }: { item: MediaItem; onChange: Props["onChange"] }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const kind = kindOf(item);
  const facts: [string, string | null | undefined][] = [
    ["Type", `${KIND_LABELS[kind]}${item.fileType ? ` (${item.fileType})` : ""}`],
    ["Taille", formatBytes(item.fileSize)],
    ["Ajouté le", formatDate(item.createdAt)],
    ["Texte alternatif", item.altText],
    ["Description", item.description],
    ["Nom stocké", item.path],
  ];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(new URL(item.url, window.location.origin).href);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  };

  return (
    <Modal open size="large" onClose={() => onChange(null)} title={item.name}>
      <Modal.Section>
        <div className={styles.details}>
          <div className={styles.detailsPreview}>
            {kind === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.url} alt={item.altText ?? item.name} />
            ) : kind === "video" ? (
              <video src={item.url} controls preload="metadata" aria-label={item.name} />
            ) : (
              <Text as="p" tone="subdued">Pas d’aperçu pour ce document.</Text>
            )}
          </div>
          <BlockStack gap="400">
            <dl className={styles.facts}>
              {facts.map(([label, value]) =>
                value ? (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            <InlineStack gap="200">
              <Button variant="primary" icon={ClipboardIcon} onClick={() => void copy()}>Copier le lien</Button>
              <Button icon={ExternalIcon} url={item.url} external target="_blank">Ouvrir</Button>
              <Button icon={FolderIcon} onClick={() => onChange({ type: "move", items: [item] })}>Déplacer</Button>
              <Button icon={DeleteIcon} tone="critical" onClick={() => onChange({ type: "delete", items: [item] })}>Supprimer</Button>
            </InlineStack>
            <div role="status">
              {copied ? (
                <Text as="p" tone={copied === "yes" ? "success" : "critical"}>
                  {copied === "yes" ? "Lien copié." : "Copie impossible : ouvrez le fichier et copiez son adresse."}
                </Text>
              ) : null}
            </div>
          </BlockStack>
        </div>
      </Modal.Section>
    </Modal>
  );
}
