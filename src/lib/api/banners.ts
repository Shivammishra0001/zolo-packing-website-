// Typed client for website banners.
//   Admin:  /api/v1/admin/banners/*  (CRUD, publish, revisions, streamed media upload)
//   Public: /api/v1/banners/live     (published, in-schedule snapshots only)
import { API_BASE, ApiError, NetworkError, request } from "./client";
import { refreshStoreSession } from "../auth/refresh";

export type BannerPlacement = "home_hero" | "marketplace" | "design_3d" | "rewards" | "category" | "promotion" | "services";
export type BannerDevice = "desktop" | "tablet" | "mobile";
export type BannerMediaType = "image" | "video";
export type BannerState = "draft" | "processing" | "failed" | "ready" | "live" | "scheduled" | "expired" | "archived";
export type TextAlign = "left" | "center" | "right";

/** Processed responsive image (all URLs public, versioned, immutable). */
export interface BannerImage {
  kind: "image";
  width: number | null;
  height: number | null;
  avif: { w: number; url: string }[];
  webp: { w: number; url: string }[];
  fallback: string;
  thumb: string | null;
}

export interface BannerVideo {
  kind: "video";
  url: string;
  mime: "video/mp4";
  width: number;
  height: number;
  durationMs: number;
  poster: Omit<BannerImage, "kind"> | null;
}

export type BannerMediaItem = BannerImage | BannerVideo;

/** What the storefront receives — the frozen published snapshot. */
export interface LiveBanner {
  id: string;
  version: number;
  placement: BannerPlacement;
  categoryId: string | null;
  mediaType: BannerMediaType;
  heading: string | null;
  description: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  altText: string | null;
  textAlign: TextAlign;
  textColor: string | null;
  backgroundColor: string | null;
  durationMs: number;
  startAt: string | null;
  endAt: string | null;
  displayOrder: number;
  media: { desktop: BannerMediaItem; tablet: BannerMediaItem | null; mobile: BannerMediaItem | null };
}

export type LivePlacements = Record<BannerPlacement, LiveBanner[]>;

export interface MediaAssetView {
  id: string;
  kind: BannerMediaType;
  status: "queued" | "processing" | "ready" | "failed";
  originalName: string;
  purpose: string | null;
  sizeBytes: number;
  outputBytes: number | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  error: string | null;
  thumbUrl: string | null;
  previewUrl: string | null;
  deliveredBytes: number | null;
  variantCount: number;
  legacy: boolean;
  createdAt: string;
  processedAt: string | null;
}

export interface BannerDraft {
  name: string;
  placement: BannerPlacement;
  categoryId: string | null;
  mediaType: BannerMediaType;
  desktopAssetId: string | null;
  tabletAssetId: string | null;
  mobileAssetId: string | null;
  posterAssetId: string | null;
  heading: string | null;
  description: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  altText: string | null;
  textAlign: TextAlign;
  textColor: string | null;
  backgroundColor: string | null;
  durationMs: number;
  startAt: string | null;
  endAt: string | null;
}

export interface AdminBanner extends BannerDraft {
  id: string;
  status: "draft" | "published" | "archived";
  state: BannerState;
  mediaState: "missing" | "processing" | "failed" | "ready";
  displayOrder: number;
  version: number;
  hasUnpublishedChanges: boolean;
  devices: Record<BannerDevice, boolean>;
  assets: Record<BannerDevice | "poster", MediaAssetView | null>;
  live: LiveBanner | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  draftUpdatedAt: string;
  createdBy: { id: string; name: string | null } | null;
  updatedBy: { id: string; name: string | null } | null;
}

export interface BannerRevision {
  id: string;
  version: number;
  createdAt: string;
  publishedBy: string | null;
  thumbUrl: string | null;
  heading: string | null;
  isLive: boolean;
}

export interface AdminBannerDetail extends AdminBanner { revisions: BannerRevision[] }

export interface DeviceSpec { ratio: [number, number]; minWidth: number; rec: [number, number] }
export interface PlacementSpec {
  label: string;
  video: boolean;
  text: boolean;
  multi: boolean;
  maxLive?: number;
  slot: boolean;
  devices: Record<BannerDevice, DeviceSpec>;
}
export interface BannerLimits { imageBytes: number; videoBytes: number; videoMaxSeconds: number; durationMs: [number, number] }

export interface BannerList { items: AdminBanner[]; specs: Record<BannerPlacement, PlacementSpec>; limits: BannerLimits }

export interface BannerListQuery { placement?: string; state?: string; mediaType?: string; search?: string; sort?: string }

const qs = (q: object) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const bannersApi = {
  specs: () => request<{ specs: Record<BannerPlacement, PlacementSpec>; limits: BannerLimits; videoProcessing: boolean }>("/admin/banners/specs"),
  list: (q: BannerListQuery = {}) => request<BannerList>(`/admin/banners${qs(q)}`),
  get: (id: string) => request<AdminBannerDetail>(`/admin/banners/${id}`),
  create: (body: Partial<BannerDraft>) => request<AdminBannerDetail>("/admin/banners", { method: "POST", body }),
  update: (id: string, body: Partial<BannerDraft>) => request<AdminBannerDetail>(`/admin/banners/${id}`, { method: "PATCH", body }),
  remove: (id: string) => request<{ id: string; deleted: true }>(`/admin/banners/${id}`, { method: "DELETE" }),
  publish: (id: string) => request<AdminBannerDetail>(`/admin/banners/${id}/publish`, { method: "POST" }),
  unpublish: (id: string) => request<AdminBannerDetail>(`/admin/banners/${id}/unpublish`, { method: "POST" }),
  archive: (id: string) => request<AdminBannerDetail>(`/admin/banners/${id}/archive`, { method: "POST" }),
  unarchive: (id: string) => request<AdminBannerDetail>(`/admin/banners/${id}/unarchive`, { method: "POST" }),
  duplicate: (id: string) => request<AdminBannerDetail>(`/admin/banners/${id}/duplicate`, { method: "POST" }),
  restore: (id: string, revisionId: string) =>
    request<AdminBannerDetail>(`/admin/banners/${id}/revisions/${revisionId}/restore`, { method: "POST" }),
  reorder: (placement: BannerPlacement, ids: string[]) =>
    request<BannerList>("/admin/banners/reorder", { method: "POST", body: { placement, ids } }),
  asset: (id: string) => request<MediaAssetView>(`/admin/banners/media/${id}`),
  live: () => request<{ placements: LivePlacements; generatedAt: string }>("/banners/live", { auth: false }),
};

export interface UploadHandle {
  promise: Promise<MediaAssetView>;
  abort: () => void;
}

/**
 * Stream a file to the media endpoint with upload progress. XHR rather than
 * fetch because fetch has no upload progress events. The body is the raw file
 * — no base64, no JSON — so a 100 MB video is never held in memory twice.
 */
export function uploadBannerMedia(
  file: File,
  { kind, purpose }: { kind: BannerMediaType; purpose: string },
  onProgress: (fraction: number) => void,
): UploadHandle {
  let xhr: XMLHttpRequest | null = null;
  let aborted = false;
  const send = (retried: boolean): Promise<MediaAssetView> =>
    new Promise((resolve, reject) => {
      const q = new URLSearchParams({ kind, purpose, name: file.name });
      xhr = new XMLHttpRequest();
      xhr.open("POST", `${API_BASE}/admin/banners/media?${q}`);
      const token = localStorage.getItem("zolo.store.accessToken");
      if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      xhr.onerror = () => reject(new NetworkError("Upload"));
      xhr.onabort = () => reject(new ApiError(0, "Upload cancelled.", "UPLOAD_CANCELLED"));
      xhr.onload = async () => {
        const x = xhr!;
        if (x.status === 401 && !retried && (await refreshStoreSession())) {
          send(true).then(resolve, reject);
          return;
        }
        let payload: { success?: boolean; data?: MediaAssetView; error?: string; code?: string } = {};
        try { payload = JSON.parse(x.responseText); } catch { /* non-JSON error page */ }
        if (x.status >= 200 && x.status < 300 && payload.data) resolve(payload.data);
        else reject(new ApiError(x.status, payload.error ?? `Upload failed (${x.status})`, payload.code));
      };
      if (aborted) { xhr.abort(); return; }
      xhr.send(file);
    });
  return {
    promise: send(false),
    abort: () => { aborted = true; xhr?.abort(); },
  };
}
