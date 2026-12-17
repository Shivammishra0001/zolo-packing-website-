import { useEffect, useMemo, useState } from "react";
import { CampaignPopup, HomepageCampaignBanner, PromotionCards } from "@/components/marketing/campaigns";
import { useBuyerProducts } from "../lib/products";
import { useCategoryTree } from "../lib/categories";
import { isCatalogHydrated, onCatalogPersistError } from "@/admin/catalog-store";
import { CategoryStrip } from "../components/home/CategoryStrip";
import { HeroCarousel } from "../components/home/HeroCarousel";
import { ServicesRow } from "../components/home/ServicesRow";
import { TrendingProducts } from "../components/home/TrendingProducts";
import { pickTrending } from "../components/home/home-selection";
import { ShopProductsGrid } from "../components/home/ShopProductsGrid";
import { DesignBanner, MarketplaceBanner } from "../components/home/PromoBanners";

// ============================================================
// Home — the Zolo Packaging storefront landing page.
//
// Sequence (fixed by the redesign brief; header and footer live in App):
//   Shop by Category → Hero carousel → Our Services → Trending Products →
//   Shop Products (3 × 3) → Z4 Marketplace → Design Your Packaging in 3D
//
// Admin-managed campaign blocks (Marketing → Campaigns) sit after the hero
// and render nothing unless a campaign is live for that placement.
//
// Data rules:
//   * Products come only from the live catalogue — no demo array.
//   * "Trending" = the admin's Featured, then New Arrival picks, in admin
//     order. No ratings, reviews or sales ranks exist, so none are shown.
//   * Category tiles resolve to live category filters (home-content.ts).
// ============================================================

export default function Home() {
  const source = useBuyerProducts();
  const tree = useCategoryTree(source);
  const [catalogFailed, setCatalogFailed] = useState(false);
  useEffect(() => {
    const off = onCatalogPersistError(() => setCatalogFailed(true));
    return () => { off(); };
  }, []);
  const catalogLoading = !isCatalogHydrated() && !catalogFailed;
  const trending = useMemo(() => pickTrending(source), [source]);

  return (
    <main className="bg-zolo-bg">
      <h1 className="sr-only">Zolo Packaging — packaging, branding and promotion for businesses</h1>
      <CampaignPopup />

      <CategoryStrip tree={tree} />
      <HeroCarousel />

      <HomepageCampaignBanner />
      <PromotionCards />

      <ServicesRow />
      <TrendingProducts products={trending} loading={catalogLoading} failed={catalogFailed} />
      <ShopProductsGrid tree={tree} />
      <MarketplaceBanner />
      <DesignBanner />
    </main>
  );
}
