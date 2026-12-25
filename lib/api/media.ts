import { getBackendBaseUrl } from "@/lib/backend-url";
import { ApiError, apiRequest } from "./http-client";

const API_BASE_URL = getBackendBaseUrl();

type MediaBasePath = "/media" | "/api/media" | "/v1/media" | "/api/v1/media";

let MEDIA_BASE_PATH: MediaBasePath = "/media";

export type MediaItem = {
  id: string;
  name: string;
  path: string;
  url: string;
  createdAt?: string;
  altText?: string | null;
  description?: string | null;
  fileType?: string;
  fileSize?: number;
  folderId?: string | null;
};

export type MediaFolder = {
  id: string;
  name: string;
  parentId: string | null;
  ownerType: string | null;
  ownerId: string | null;
  /** "container" | "image" | "file" | "video" for the automatic folders, null for the others. */
  kind: string | null;
  mediaCount: number;
  folderCount: number;
};

export type MediaFolderListing = {
  folders: MediaFolder[];
  /** Folders leading to the one listed, from the top down. */
  path: { id: string; name: string }[];
  meta?: { total: number; page: number; limit: number; totalPages: number };
};

/** The item (product, brand...) whose folder an upload goes to; its Images / Documents / Vidéos sub-folder is picked by file type. */
export type MediaOwner = {
  ownerType: string;
  ownerId: string;
  ownerName: string;
  /** Temporary id used while the item is unsaved; its folder is taken over by `ownerId`. */
  fromOwnerId?: string;
};

export type MediaListResponse = {
  data: MediaItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
};

type ListMediaParams = {
  page?: number;
  limit?: number;
  search?: string;
  /** "root" = unfiled files; a folder id = that folder; absent = every file. */
  folderId?: string;
};

type UploadMediaPayload = {
  file: File;
  originalName?: string;
  altText?: string;
  description?: string;
  folderId?: string;
  owner?: MediaOwner;
};

type UploadProgress = {
  loaded: number;
  total: number;
  percentage: number;
};

type UploadMediaOptions = {
  onProgress?: (progress: UploadProgress) => void;
  uploadId?: string;
  fileSize?: number;
};

export type BackendUploadProgress = {
  uploadId: string;
  progress: number;
  status: "receiving" | "processing" | "completed" | "failed";
  message: string;
  updatedAt: number;
  error?: string;
};

function buildUploadCandidates(): Array<{
  url: string;
  basePath: MediaBasePath;
}> {
  const paths: MediaBasePath[] = [MEDIA_BASE_PATH];
  if (!paths.includes("/media")) paths.push("/media");
  if (!paths.includes("/api/media")) paths.push("/api/media");
  if (!paths.includes("/v1/media")) paths.push("/v1/media");
  if (!paths.includes("/api/v1/media")) paths.push("/api/v1/media");
  return paths.map((basePath) => ({
    basePath,
    url: `${API_BASE_URL}${basePath}/upload`,
  }));
}

async function mediaRequest<T>({
  pathSuffix,
  method,
  body,
}: {
  pathSuffix: string;
  method: "GET" | "DELETE" | "POST" | "PATCH";
  body?: unknown;
}): Promise<T> {
  const candidates: MediaBasePath[] = [MEDIA_BASE_PATH];
  if (!candidates.includes("/media")) candidates.push("/media");
  if (!candidates.includes("/api/media")) candidates.push("/api/media");
  if (!candidates.includes("/v1/media")) candidates.push("/v1/media");
  if (!candidates.includes("/api/v1/media")) candidates.push("/api/v1/media");

  let lastError: unknown = null;
  for (const candidate of candidates) {
    try {
      const result = await apiRequest<T>({
        path: `${candidate}${pathSuffix}`,
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      MEDIA_BASE_PATH = candidate;
      return result;
    } catch (error) {
      lastError = error;
      if (!(error instanceof ApiError) || error.status !== 404) {
        throw error;
      }
    }
  }

  throw (lastError instanceof Error
    ? lastError
    : new ApiError("Media request failed.", 500));
}

export async function listMedia(
  params: ListMediaParams = {}
): Promise<MediaListResponse> {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.limit) query.set("limit", String(params.limit));
  if (params.search?.trim()) query.set("search", params.search.trim());
  if (params.folderId) query.set("folderId", params.folderId);
  const qs = query.toString();

  return mediaRequest<MediaListResponse>({
    pathSuffix: `${qs ? `?${qs}` : ""}`,
    method: "GET",
  });
}

export async function uploadMedia(
  payload: UploadMediaPayload,
  options?: UploadMediaOptions
): Promise<MediaItem> {
  const form = new FormData();
  form.append("file", payload.file);
  if (payload.originalName?.trim()) form.append("originalName", payload.originalName.trim());
  if (payload.altText?.trim()) form.append("altText", payload.altText.trim());
  if (payload.description?.trim()) form.append("description", payload.description.trim());
  if (payload.owner) {
    form.append("ownerType", payload.owner.ownerType);
    form.append("ownerId", payload.owner.ownerId);
    form.append("ownerName", payload.owner.ownerName);
    if (payload.owner.fromOwnerId) form.append("fromOwnerId", payload.owner.fromOwnerId);
  } else if (payload.folderId) {
    form.append("folderId", payload.folderId);
  }

  if (typeof XMLHttpRequest === "undefined") {
    return apiRequest<MediaItem>({
      path: `${MEDIA_BASE_PATH}/upload`,
      method: "POST",
      body: form,
    });
  }

  const uploadWithUrl = (url: string) =>
    new Promise<MediaItem>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", url);
      if (options?.uploadId) xhr.setRequestHeader("x-upload-id", options.uploadId);
      if (options?.fileSize && Number.isFinite(options.fileSize)) {
        xhr.setRequestHeader("x-file-size", String(Math.max(1, options.fileSize)));
      }

      xhr.upload.onprogress = (event) => {
        if (!options?.onProgress) return;
        const total = event.lengthComputable
          ? event.total
          : payload.file.size || event.loaded || 1;
        const loaded = event.loaded;
        const percentage = Math.min(100, Math.max(0, Math.round((loaded / total) * 100)));
        options.onProgress({ loaded, total, percentage });
      };

      xhr.onload = () => {
        const status = xhr.status;
        let parsed: unknown = null;
        try {
          parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          parsed = null;
        }

        if (status >= 200 && status < 300) {
          resolve(parsed as MediaItem);
          return;
        }

        const payloadError = parsed as { message?: string | string[] } | null;
        const responseText = xhr.responseText
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 400);
        const message = Array.isArray(payloadError?.message)
          ? payloadError.message.join(", ")
          : payloadError?.message ?? (responseText || `Upload echoue (HTTP ${status}).`);
        reject(new ApiError(message, status || 500));
      };

      xhr.onerror = () => reject(new ApiError("Erreur reseau pendant le televersement.", 0));
      xhr.onabort = () => reject(new ApiError("Televersement annule.", 0));
      xhr.send(form);
    });

  const candidates = buildUploadCandidates();
  let lastError: unknown = null;
  for (const candidate of candidates) {
    try {
      const result = await uploadWithUrl(candidate.url);
      MEDIA_BASE_PATH = candidate.basePath;
      return result;
    } catch (error) {
      lastError = error;
      if (!(error instanceof ApiError) || error.status !== 404) {
        throw error;
      }
    }
  }

  throw (lastError instanceof Error
    ? lastError
    : new ApiError("Upload echoue.", 500));
}

export async function getMediaUploadProgress(
  uploadId: string
): Promise<BackendUploadProgress> {
  return mediaRequest<BackendUploadProgress>({
    pathSuffix: `/upload-progress/${encodeURIComponent(uploadId)}`,
    method: "GET",
  });
}

export async function deleteMedia(path: string): Promise<void> {
  const query = new URLSearchParams({ path });
  await mediaRequest<{ success: true }>({
    pathSuffix: `?${query.toString()}`,
    method: "DELETE",
  });
}

/** Deletes a file only if nothing on the site uses it any more; says whether it did. */
export async function deleteUnusedMedia(url: string): Promise<boolean> {
  const query = new URLSearchParams({ url });
  const result = await mediaRequest<{ deleted: boolean }>({ pathSuffix: `/unused?${query.toString()}`, method: "DELETE" });
  return result.deleted;
}

/** With a search, lists the matching folders of the whole library instead of the content of `parentId`. */
export async function listMediaFolders(parentId?: string | null, page = 1, search = ""): Promise<MediaFolderListing> {
  const query = new URLSearchParams({ page: String(page) });
  if (parentId) query.set("parentId", parentId);
  if (search.trim()) query.set("search", search.trim());
  return mediaRequest<MediaFolderListing>({ pathSuffix: `/folders?${query.toString()}`, method: "GET" });
}

/** The Images folder of a product, brand..., or null when it has no folder yet. */
export async function findOwnerImageFolder(ownerType: string, ownerId: string): Promise<{ folderId: string | null }> {
  const query = new URLSearchParams({ ownerType, ownerId });
  return mediaRequest<{ folderId: string | null }>({ pathSuffix: `/folders/owner?${query.toString()}`, method: "GET" });
}

export async function listAllMediaFolders(): Promise<{ id: string; label: string; kind: string | null }[]> {
  return mediaRequest({ pathSuffix: "/folders/all", method: "GET" });
}

export async function createMediaFolder(name: string, parentId?: string | null): Promise<MediaFolder> {
  return mediaRequest<MediaFolder>({ pathSuffix: "/folders", method: "POST", body: { name, parentId: parentId ?? null } });
}

export async function renameMediaFolder(id: string, name: string): Promise<MediaFolder> {
  return mediaRequest<MediaFolder>({ pathSuffix: `/folders/${encodeURIComponent(id)}`, method: "PATCH", body: { name } });
}

export async function deleteMediaFolder(id: string): Promise<void> {
  await mediaRequest<{ success: true }>({ pathSuffix: `/folders/${encodeURIComponent(id)}`, method: "DELETE" });
}

export async function getMediaFolderContents(id: string): Promise<{ files: number; folders: number }> {
  return mediaRequest({ pathSuffix: `/folders/${encodeURIComponent(id)}/contents`, method: "GET" });
}

/** Deletes a slice of what a folder holds; call again until `done`. Sent through the admin relay. */
export async function emptyMediaFolderStep(id: string): Promise<{ done: boolean; files: number }> {
  return apiRequest({ path: `/media/folders/${encodeURIComponent(id)}/children`, method: "DELETE", timeoutMs: 180000 });
}

export async function moveMediaToFolder(mediaIds: string[], folderId: string | null): Promise<{ moved: number }> {
  return mediaRequest<{ moved: number }>({ pathSuffix: "/move", method: "POST", body: { mediaIds, folderId } });
}

/** Creates (or renames, or takes over from a temporary id) the folder of a product, brand... and its sub-folders. */
export async function ensureOwnerFolder(
  owner: MediaOwner,
  options?: { createIfMissing?: boolean },
): Promise<{ folderId: string | null; name: string | null; subfolders: Record<string, string> }> {
  return mediaRequest({
    pathSuffix: "/folders/owner",
    method: "POST",
    body: { ownerType: owner.ownerType, ownerId: owner.ownerId, name: owner.ownerName, fromOwnerId: owner.fromOwnerId, createIfMissing: options?.createIfMissing },
  });
}
