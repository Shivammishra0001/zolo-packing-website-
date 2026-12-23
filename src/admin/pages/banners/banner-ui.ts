// Shared bits for Admin → Website → Banners.
import { ApiError } from "@/lib/api/client";
import type {
  AdminBanner, BannerDevice, BannerDraft, BannerMediaItem, BannerPlacement, BannerState, LiveBanner, MediaAssetView, PlacementSpec,
} from "@/lib/api/banners";

export const PLACEMENT_ORDER: BannerPlacement[] = ["home_hero", "promotion", "services", "marketplace", "design_3d", "rewards", "category"];

/** Short labels for tables; the long ones come from the server's specs. */
export const PLACEMENT_SHORT: Record<BannerPlacement, string> = {
  home_hero: "Homepage hero",
  promotion: "Promotion banner",
  services: "Services banner",
  marketplace: "Marketplace banner",
  design_3d: "3D design banner",
  rewards: "Zolo Rewards hero",
  category: "Category banner",
};

type Tone = "neutral" | "primary" | "success" | "warning" | "danger" | "info";
export const STATE_META: Record<BannerState, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  processing: { label: "Processing", tone: "warning" },
  failed: { label: "Media failed", tone: "danger" },
  ready: { label: "Ready to publish", tone: "primary" },
  live: { label: "Live", tone: "success" },
  scheduled: { label: "Scheduled", tone: "info" },
  expired: { label: "Expired", tone: "neutral" },
  archived: { label: "Archived", tone: "neutral" },
};

export const DEVICES: BannerDevice[] = ["desktop", "tablet", "mobile"];

export function fmtBytes(n: number | null | undefined): string {
  if (!n) return "—";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const recText = (spec: PlacementSpec, device: BannerDevice) => {
  const d = spec.devices[device];
  return `${d.rec[0]}×${d.rec[1]} recommended · at least ${d.minWidth}px wide`;
};

/** Admin copy for API errors — never a raw stack or code. */
export function friendlyError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.issues?.length) return e.issues.map((i) => i.message).join(" · ");
    if (e.status === 413) return e.message || "That file is too large.";
    if (e.status === 0) return e.message;
    return e.message;
  }
  if (e instanceof Error) return e.message;
  return "Something went wrong. Try again.";
}

export const EMPTY_DRAFT: BannerDraft = {
  name: "",
  placement: "home_hero",
  categoryId: null,
  mediaType: "image",
  desktopAssetId: null,
  tabletAssetId: null,
  mobileAssetId: null,
  posterAssetId: null,
  heading: null,
  description: null,
  ctaLabel: null,
  ctaUrl: null,
  altText: null,
  textAlign: "left",
  textColor: null,
  backgroundColor: null,
  durationMs: 6000,
  startAt: null,
  endAt: null,
};

export function draftOf(b: AdminBanner): BannerDraft {
  const out = { ...EMPTY_DRAFT };
  for (const k of Object.keys(EMPTY_DRAFT) as (keyof BannerDraft)[]) {
    (out as Record<string, unknown>)[k] = b[k] ?? EMPTY_DRAFT[k];
  }
  return out;
}

/** Turn an uploaded asset view into the media shape the storefront components draw. */
function itemFromAsset(a: MediaAssetView | null | undefined): BannerMediaItem | null {
  if (!a || a.status !== "ready" || !a.previewUrl) return null;
  const still = { width: a.width, height: a.height, avif: [], webp: [], fallback: a.previewUrl, thumb: a.thumbUrl };
  if (a.kind === "image") return { kind: "image", ...still };
  return {
    kind: "video", url: a.previewUrl, mime: "video/mp4", width: a.width ?? 0, height: a.height ?? 0, durationMs: a.durationMs ?? 0,
    poster: a.thumbUrl ? { ...still, fallback: a.thumbUrl, width: a.width, height: a.height } : null,
  };
}

/**
 * A LiveBanner-shaped object for previewing the DRAFT on one device. Only the
 * chosen device's media is set (as `desktop`) so the preview never depends on
 * the admin's own screen width.
 */
export function previewBanner(d: BannerDraft, assets: Partial<Record<BannerDevice | "poster", MediaAssetView | null>>, device: BannerDevice): LiveBanner | null {
  const order: BannerDevice[] = device === "mobile" ? ["mobile", "tablet", "desktop"] : device === "tablet" ? ["tablet", "desktop"] : ["desktop"];
  const chosen = order.map((dv) => itemFromAsset(assets[dv])).find(Boolean) ?? null;
  if (!chosen) return null;
  const poster = itemFromAsset(assets.poster);
  const media = chosen.kind === "video" && poster?.kind === "image" ? { ...chosen, poster } : chosen;
  return {
    id: "preview", version: 0, placement: d.placement, categoryId: d.categoryId, mediaType: d.mediaType,
    heading: d.heading, description: d.description, ctaLabel: d.ctaLabel, ctaUrl: d.ctaUrl, altText: d.altText,
    textAlign: d.textAlign, textColor: d.textColor, backgroundColor: d.backgroundColor, durationMs: d.durationMs,
    startAt: d.startAt, endAt: d.endAt, displayOrder: 0,
    media: { desktop: media, tablet: null, mobile: null },
  };
}
