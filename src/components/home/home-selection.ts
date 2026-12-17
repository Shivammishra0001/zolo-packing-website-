// Pure selection rules for the homepage (no JSX, no asset imports), so they
// can be unit-tested with node --test. See home-selection.test.mjs.
import type { Category } from "../../data/products";
import type { StoreProduct } from "../../lib/products";

/** The Trending rail never shows more than this many products. */
export const MAX_TRENDING = 15;
const UNORDERED = 999_999;

type Pickable = Pick<StoreProduct, "id" | "name" | "isFeatured" | "featuredOrder" | "isNewArrival" | "newArrivalOrder">;

/**
 * "Trending": the admin's Featured picks first, then their New Arrival picks,
 * each in the admin's own order (unordered last, then by name), no duplicates.
 * There is no sales-rank data, so nothing is computed from popularity and
 * nothing is chosen at random.
 */
export function pickTrending<T extends Pickable>(products: T[]): T[] {
  const byOrder = (key: "featuredOrder" | "newArrivalOrder") => (a: T, b: T) =>
    (a[key] ?? UNORDERED) - (b[key] ?? UNORDERED) || a.name.localeCompare(b.name);
  const featured = products.filter((p) => p.isFeatured).sort(byOrder("featuredOrder"));
  const seen = new Set(featured.map((p) => p.id));
  const fresh = products.filter((p) => p.isNewArrival && !seen.has(p.id)).sort(byOrder("newArrivalOrder"));
  return [...featured, ...fresh].slice(0, MAX_TRENDING);
}

/**
 * Resolve a curated category tile to a live catalogue link: a matching
 * top-level category with products, else a matching subcategory with
 * products, else a product search. Never a filter that shows nothing.
 */
export function categoryLink(entry: { match: RegExp; search: string }, tree: Category[]): string {
  const test = (name: string, slug: string) => entry.match.test(name) || entry.match.test(slug);
  const parent = tree.find((c) => c.count > 0 && test(c.name, c.slug));
  if (parent) return `/products?category=${encodeURIComponent(parent.slug)}`;
  for (const c of tree) {
    const sub = c.subcategories?.find((s) => s.count > 0 && test(s.name, s.slug));
    if (sub) return `/products?category=${encodeURIComponent(c.slug)}&subcategory=${encodeURIComponent(sub.slug)}`;
  }
  return `/products?search=${encodeURIComponent(entry.search)}`;
}
