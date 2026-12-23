// Storefront rendering of admin-managed banners.
//
//   <BannerSlide>   one homepage-carousel slide (fixed hero proportions)
//   <SiteBanner>    a standalone banner (promotion / services / category);
//                   renders NOTHING when no banner is live, so the approved
//                   page sequence is unchanged until an admin publishes one
//   <SlotMedia>     media for an existing section's image slot (Marketplace,
//                   3D design, Zolo Rewards), with the section's own image as
//                   the fallback
import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import type { BannerMediaItem, BannerPlacement, LiveBanner } from "@/lib/api/banners";
import { BannerMedia } from "./BannerMedia";
import { pickCategoryBanner, useLiveBanners } from "./live-banners";

/** Default width/height ratios per placement (match the server's recommended sizes). */
export const DEFAULT_RATIO: Record<BannerPlacement, { m: number; t: number; d: number }> = {
  home_hero: { m: 8 / 7, t: 12 / 5, d: 32 / 9 },
  promotion: { m: 8 / 5, t: 3, d: 4 },
  services: { m: 8 / 5, t: 3, d: 4 },
  category: { m: 5 / 2, t: 15 / 4, d: 5 },
  marketplace: { m: 4 / 3, t: 1.6, d: 1.6 },
  design_3d: { m: 16 / 9, t: 1.6, d: 1.6 },
  rewards: { m: 4 / 3, t: 1.6, d: 1.88 },
};

const ratioOf = (m: BannerMediaItem | null | undefined) => (m?.width && m?.height ? m.width / m.height : null);

/** Reserve the box from the media's real shape (per device) so loading never shifts the page. */
function boxStyle(b: LiveBanner, fixed: boolean): CSSProperties {
  const def = DEFAULT_RATIO[b.placement];
  const d = fixed ? def.d : ratioOf(b.media.desktop) ?? def.d;
  const t = fixed ? def.t : ratioOf(b.media.tablet) ?? (b.media.tablet ? def.t : d);
  const m = fixed ? def.m : ratioOf(b.media.mobile) ?? (b.media.mobile ? def.m : Math.max(d / 2, def.m));
  return {
    "--ar-d": String(d), "--ar-t": String(t), "--ar-m": String(m),
    backgroundColor: b.backgroundColor ?? undefined,
  } as CSSProperties;
}

const isInternal = (url: string) => url.startsWith("/");

function BannerLink({ url, label, className, children }: { url: string; label?: string; className?: string; children: ReactNode }) {
  if (isInternal(url)) return <Link to={url} aria-label={label} className={className}>{children}</Link>;
  return <a href={url} target="_blank" rel="noopener noreferrer" aria-label={label} className={className}>{children}</a>;
}

/** Relative luminance of #rrggbb, 0 (black) – 1 (white). */
function luminance(hex: string | null): number {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return 1;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// On phones the text spans the whole banner, so the scrim does too; from
// tablet up a side gradient keeps the rest of the image clean.
const ALIGN = {
  left: { box: "items-start text-left", scrim: "bg-black/50 md:bg-transparent md:bg-gradient-to-r md:from-black/65 md:via-black/30 md:to-transparent", small: "bg-black/50" },
  center: { box: "items-center text-center", scrim: "bg-black/45", small: "bg-black/50" },
  right: { box: "items-end text-right", scrim: "bg-black/50 md:bg-transparent md:bg-gradient-to-l md:from-black/65 md:via-black/30 md:to-transparent", small: "bg-black/50" },
} as const;

/** "auto" follows the viewport; "sm"/"lg" force a size (admin device preview). */
type TextSize = "auto" | "sm" | "lg";
const HEADING: Record<TextSize, { hero: string; std: string }> = {
  auto: { hero: "text-[26px] sm:text-4xl lg:text-[44px]", std: "text-2xl sm:text-3xl" },
  sm: { hero: "text-[26px]", std: "text-2xl" },
  lg: { hero: "text-[44px]", std: "text-3xl" },
};

function Overlay({ b, hero, size = "auto" }: { b: LiveBanner; hero: boolean; size?: TextSize }) {
  if (!b.heading && !b.description && !b.ctaLabel) return null;
  const color = b.textColor ?? "#ffffff";
  const light = luminance(color) > 0.5;
  const a = ALIGN[b.textAlign] ?? ALIGN.left;
  return (
    <div className={`pointer-events-none absolute inset-0 flex flex-col justify-center gap-2 py-6 ${size === "auto" ? "px-5 sm:px-8 lg:px-12" : size === "sm" ? "px-5" : "px-12"} ${a.box} ${light ? (size === "sm" ? a.small : a.scrim) : ""}`} style={{ color }}>
      {b.heading && (
        <h2 className={`max-w-xl font-display font-extrabold leading-[1.1] tracking-[-0.02em] ${hero ? HEADING[size].hero : HEADING[size].std}`}>
          {b.heading}
        </h2>
      )}
      {b.description && <p className="max-w-md text-[15px] leading-relaxed opacity-95 sm:text-base">{b.description}</p>}
      {b.ctaLabel && b.ctaUrl && (
        <BannerLink url={b.ctaUrl} className="btn btn-primary pointer-events-auto mt-2 rounded-md">
          {b.ctaLabel} <ArrowRight className="h-4 w-4" aria-hidden />
        </BannerLink>
      )}
    </div>
  );
}

interface FrameProps {
  b: LiveBanner;
  priority: boolean;
  active?: boolean;
  hero?: boolean;
  sizes?: string;
  /** Admin preview: a fixed width/height ratio and text size instead of the viewport's. */
  preview?: { ratio: number; size: "sm" | "lg" };
}

export function BannerFrame({ b, priority, active = true, hero = false, sizes, preview }: FrameProps) {
  const hasText = Boolean(b.heading || b.description || b.ctaLabel);
  const alt = b.altText ?? (hasText ? "" : b.heading ?? "");
  const media = <BannerMedia media={b.media} alt={alt} priority={priority} active={active} sizes={sizes} />;
  // A link without a button label makes the whole banner the link.
  const wholeLink = b.ctaUrl && !b.ctaLabel;
  return (
    <div
      className={preview
        ? "relative w-full overflow-hidden bg-zolo-surface"
        : `relative w-full overflow-hidden bg-zolo-surface [aspect-ratio:var(--ar-m)] md:[aspect-ratio:var(--ar-t)] lg:[aspect-ratio:var(--ar-d)] ${hasText ? "min-h-[220px] sm:min-h-0" : ""}`}
      style={preview ? { aspectRatio: String(preview.ratio), backgroundColor: b.backgroundColor ?? undefined, minHeight: hasText && preview.size === "sm" ? 220 : undefined } : boxStyle(b, hero)}
    >
      {wholeLink ? (
        <BannerLink url={b.ctaUrl!} label={b.heading ?? b.altText ?? "Open"} className="absolute inset-0 block">
          <span className="absolute inset-0">{media}</span>
        </BannerLink>
      ) : (
        <div className="absolute inset-0">{media}</div>
      )}
      <Overlay b={b} hero={hero} size={preview?.size ?? "auto"} />
    </div>
  );
}

/** One slide of the homepage carousel. */
export function BannerSlide({ banner, priority, active }: { banner: LiveBanner; priority: boolean; active: boolean }) {
  return <BannerFrame b={banner} priority={priority} active={active} hero sizes="(min-width: 1440px) 1392px, 100vw" />;
}

/** A standalone banner for a placement; nothing at all when none is live. */
export function SiteBanner({
  placement, categoryIds = [], priority = false, shell = false, className = "",
}: {
  placement: "promotion" | "services" | "category";
  /** Category pages: most specific first (subcategory, then parent). */
  categoryIds?: (string | null | undefined)[];
  priority?: boolean;
  /** Wrap in the page's .shell container (when placed directly in a page). */
  shell?: boolean;
  className?: string;
}) {
  const { banners } = useLiveBanners(placement);
  const b = placement === "category" ? pickCategoryBanner(banners, categoryIds) : banners[0];
  if (!b) return null;
  const box = (
    <div className={`overflow-hidden rounded-lg border border-zolo-border ${className}`}>
      <BannerFrame b={b} priority={priority} sizes="(min-width: 1440px) 1392px, 100vw" />
    </div>
  );
  return shell ? <div className="shell">{box}</div> : box;
}

/**
 * The admin's media for an existing section's image slot, or the section's
 * own approved image when none is live. Fills the box the section reserves.
 */
export function SlotMedia({
  placement, fallback, sizes, priority = false,
}: { placement: "marketplace" | "design_3d" | "rewards"; fallback: ReactNode; sizes?: string; priority?: boolean }) {
  const { banners } = useLiveBanners(placement);
  const b = banners[0];
  if (!b) return <>{fallback}</>;
  return (
    <div className="absolute inset-0" style={{ backgroundColor: b.backgroundColor ?? undefined }}>
      <BannerMedia media={b.media} alt={b.altText ?? ""} sizes={sizes} priority={priority} />
    </div>
  );
}
