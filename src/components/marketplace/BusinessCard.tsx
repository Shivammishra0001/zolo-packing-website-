import { Link } from "react-router-dom";
import { ArrowRight, BadgeCheck, MapPin, Store, Users } from "lucide-react";
import { assetUrl } from "@/lib/asset-url";
import type { BusinessCard as Card } from "@/lib/api/marketplace";
import { CATEGORY_LABEL, DISCOVER } from "./content";
import { BTN } from "./shared";

export const storePath = (slug: string) => `/marketplace/business/${encodeURIComponent(slug)}`;

/** One listed business. Everything shown comes from the published listing —
 *  never the owner's name, phone or address. */
export default function BusinessCard({ b }: { b: Card }) {
  const img = assetUrl(b.coverImageUrl);
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-[14px] border border-dark-200 bg-white shadow-[0_4px_14px_rgba(15,23,42,0.04)]" aria-labelledby={`biz-${b.slug}`}>
      <div className="relative aspect-[4/3] overflow-hidden bg-[#e8f5ec]">
        {img ? (
          <img src={img} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-green-500"><Store className="h-10 w-10" strokeWidth={1.5} aria-hidden /></span>
        )}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
          {b.verified && <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[11.5px] font-bold text-green-700"><BadgeCheck className="h-3.5 w-3.5" aria-hidden /> Verified</span>}
          {b.womenLed && <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[11.5px] font-bold text-dark-800"><Users className="h-3.5 w-3.5 text-primary-600" aria-hidden /> Women-led</span>}
        </div>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-green-600">{CATEGORY_LABEL[b.category] ?? b.category}</p>
        <h3 id={`biz-${b.slug}`} className="mt-1 font-display text-[16px] font-extrabold leading-snug text-dark-900">{b.name}</h3>
        <p className="mt-1 flex items-center gap-1 text-[13px] text-dark-600"><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden /> {b.city}, {b.state}</p>
        {b.description && <p className="mt-2 line-clamp-2 text-[13px] leading-[1.45] text-dark-600">{b.description}</p>}
        <p className="mt-2 text-[12.5px] font-semibold text-dark-500">{b.productCount} {b.productCount === 1 ? "product" : "products"}</p>
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 pt-4">
          <Link to={storePath(b.slug)} className={`${BTN.outline} ${BTN.sm}`} aria-label={`${DISCOVER.viewStore}: ${b.name}`}>{DISCOVER.viewStore}</Link>
          <Link to={`${storePath(b.slug)}#products`} className="inline-flex min-h-11 items-center gap-1 text-[13.5px] font-bold text-green-600 hover:underline" aria-label={`${DISCOVER.products}: ${b.name}`}>
            {DISCOVER.products} <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>
    </article>
  );
}
