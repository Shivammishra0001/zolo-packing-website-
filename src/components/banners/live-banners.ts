// Live website banners for the storefront — one shared store, one request.
//
// Sources, in order of preference:
//   1. window.__ZOLO_BANNERS__ — inlined into index.html by server.mjs, so the
//      first render is already correct (no fetch before the LCP image, no shift).
//   2. GET /banners/live — refreshed in the background (60 s TTL).
//   3. The last-known-good copy in localStorage, when the API is down.
//   4. Nothing — every placement then shows its approved built-in content.
// Schedules are re-checked on read, so an expired banner never shows from a cache.
import { useEffect, useSyncExternalStore } from "react";
import { bannersApi, type BannerPlacement, type LiveBanner, type LivePlacements } from "@/lib/api/banners";

const STORAGE_KEY = "zolo.banners.lkg.v1";
const TTL_MS = 60_000;

interface State { placements: LivePlacements | null; settled: boolean }

declare global {
  interface Window { __ZOLO_BANNERS__?: { placements: LivePlacements } }
}

function readStored(): LivePlacements | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as LivePlacements) : null;
  } catch {
    return null;
  }
}

function store(p: LivePlacements) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch { /* private mode / quota */ }
}

const inlined = typeof window !== "undefined" ? window.__ZOLO_BANNERS__?.placements ?? null : null;
let state: State = inlined ? { placements: inlined, settled: true } : { placements: readStored(), settled: false };
let fetchedAt = inlined ? Date.now() : 0;
if (inlined) store(inlined);
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

function refresh() {
  if (inflight || (fetchedAt && Date.now() - fetchedAt < TTL_MS)) return;
  inflight = bannersApi
    .live()
    .then((d) => {
      state = { placements: d.placements, settled: true };
      store(d.placements);
    })
    .catch(() => {
      // API down: keep whatever we have (last-known-good or nothing → built-in).
      state = { ...state, settled: true };
    })
    .finally(() => {
      fetchedAt = Date.now();
      inflight = null;
      emit();
    });
}

// Start the request as soon as this module loads (with the page chunk), not
// after React mounts — the hero waits on it when the server did not inline it.
if (typeof window !== "undefined" && !inlined) refresh();

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};
const snapshot = () => state;

const inWindow = (b: LiveBanner, now: number) =>
  (!b.startAt || Date.parse(b.startAt) <= now) && (!b.endAt || Date.parse(b.endAt) > now);

/** Live banners for a placement (already ordered), plus whether the first answer is in. */
export function useLiveBanners(placement: BannerPlacement): { banners: LiveBanner[]; settled: boolean } {
  const s = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(refresh, []);
  const now = Date.now();
  const banners = (s.placements?.[placement] ?? []).filter((b) => b?.media?.desktop && inWindow(b, now));
  return { banners, settled: s.settled };
}

/**
 * The banner for a category page. `categoryIds` is most-specific first
 * (subcategory, then its parent); the all-categories banner is the last resort.
 */
export function pickCategoryBanner(banners: LiveBanner[], categoryIds: (string | null | undefined)[]): LiveBanner | null {
  for (const id of categoryIds) {
    const hit = id ? banners.find((b) => b.categoryId === id) : undefined;
    if (hit) return hit;
  }
  return banners.find((b) => !b.categoryId) ?? null;
}
