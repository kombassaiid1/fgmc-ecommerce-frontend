import { useRef, useState } from "react";

import { getMediaUploadProgress, uploadMedia, type MediaItem, type MediaOwner } from "@/lib/api/media";
import { errorMessage } from "./media-utils";

export type UploadState = { percent: number; index: number; count: number; name: string; message: string };
export type UploadResult = { uploaded: number; items: MediaItem[]; failures: { name: string; reason: string }[] };

function createUploadId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `upload-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Sends files one after the other, following the server's progress for the one being sent. */
export function useMediaUpload() {
  const [upload, setUpload] = useState<UploadState | null>(null);
  const running = useRef(false);

  const uploadFiles = async (files: File[], folderId: string | null, owner?: MediaOwner): Promise<UploadResult | null> => {
    if (files.length === 0 || running.current) return null;
    running.current = true;

    const totalBytes = files.reduce((sum, file) => sum + Math.max(file.size, 1), 0);
    let doneBytes = 0;
    const result: UploadResult = { uploaded: 0, items: [], failures: [] };

    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        const fileSize = Math.max(file.size, 1);
        const uploadId = createUploadId();
        const show = (filePercent: number, message: string) =>
          setUpload({
            percent: Math.min(100, Math.max(0, Math.round(((doneBytes + (filePercent / 100) * fileSize) / totalBytes) * 100))),
            index: index + 1,
            count: files.length,
            name: file.name,
            message,
          });
        show(0, "Envoi en cours...");

        let polling = true;
        const poll = (async () => {
          while (polling) {
            try {
              const state = await getMediaUploadProgress(uploadId);
              if (!polling) break;
              show(state.progress, state.message);
              if (state.status === "completed" || state.status === "failed") break;
            } catch {
              // The progress may not exist yet; the upload itself reports real failures.
            }
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
        })();

        try {
          result.items.push(await uploadMedia({ file, owner, folderId: folderId ?? undefined }, { uploadId, fileSize }));
          result.uploaded += 1;
        } catch (uploadError) {
          result.failures.push({ name: file.name, reason: errorMessage(uploadError, "Envoi impossible.") });
        } finally {
          polling = false;
          await poll;
          doneBytes += fileSize;
        }
      }
    } finally {
      running.current = false;
      setUpload(null);
    }
    return result;
  };

  return { upload, uploadFiles };
}
