import type { MediaItem } from "@/lib/api/media";

export type MediaKind = "image" | "video" | "file";

/** What the backend accepts, for the file chooser and to check dropped files. */
export const ACCEPT = "image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip";

export function isAccepted(file: File) {
  return /^(image|video)\//.test(file.type) || /\.(pdf|docx?|xlsx?|csv|txt|zip)$/i.test(file.name);
}

export function kindOf(item: MediaItem): MediaKind {
  const type = (item.fileType ?? "").toLowerCase();
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  return "file";
}

export const KIND_LABELS: Record<MediaKind, string> = { image: "Image", video: "Vidéo", file: "Document" };

export function extensionOf(item: MediaItem) {
  const match = /\.([a-z0-9]{1,5})$/i.exec(item.name) ?? /\.([a-z0-9]{1,5})$/i.exec(item.path);
  return match ? match[1].toUpperCase() : KIND_LABELS[kindOf(item)];
}

export function formatBytes(size?: number) {
  if (!size || size <= 0) return "Taille inconnue";
  const units = ["o", "Ko", "Mo", "Go"];
  let value = size;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toLocaleString("fr-FR", { maximumFractionDigits: value >= 10 || index === 0 ? 0 : 1 })} ${units[index]}`;
}

export function formatDate(iso?: string) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

export function plural(count: number, word: string) {
  return `${count.toLocaleString("fr-FR")} ${word}${count > 1 ? "s" : ""}`;
}

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
