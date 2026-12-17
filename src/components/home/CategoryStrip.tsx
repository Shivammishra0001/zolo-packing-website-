import { Link } from "react-router-dom";
import type { Category } from "../../data/products";
import { CATEGORY_STRIP, type StripEntry } from "./home-content";
import { categoryLink } from "./home-selection";
import { HomePicture } from "./HomePicture";

/** Ringed circle: hairline ring, white gap, then the photo or label. */
const RING = "flex h-20 w-20 items-center justify-center rounded-full border-2 bg-white p-[5px] transition-[border-color,box-shadow] duration-200 sm:h-[88px] sm:w-[88px]";
const TILE = "group flex w-[96px] shrink-0 snap-start flex-col items-center gap-2.5 rounded-lg py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-zolo-orange-dark sm:w-[120px]";
const LABEL = "text-center text-[13px] font-bold leading-tight sm:text-[15px]";

/**
 * Shop by Category — one row of round category tiles on a soft orange band.
 * "All Stock" leads in the selected style (navy disc, orange ring) and opens
 * the whole catalogue; the rest resolve to live category filters, or to a
 * search when no live category matches (see categoryLink). Scrolls sideways
 * on small screens instead of wrapping.
 */
export function CategoryStrip({ tree }: { tree: Category[] }) {
  return (
    <section aria-labelledby="home-cat-title" className="bg-zolo-soft/60">
      <div className="shell py-5 sm:py-6">
        <h2 id="home-cat-title" className="font-display text-base font-bold text-zolo-ink sm:text-lg">Shop by Category</h2>
        <ul className="mt-3 flex snap-x snap-mandatory gap-1 overflow-x-auto pb-1 [scrollbar-width:none] sm:gap-2 [&::-webkit-scrollbar]:hidden">
          <li>
            <Link to="/products" className={TILE}>
              <span className={`${RING} border-zolo-orange ring-4 ring-zolo-orange/20`}>
                <span className="flex h-full w-full flex-col items-center justify-center rounded-full bg-zolo-navy leading-none">
                  <span className="font-display text-lg font-extrabold text-zolo-orange sm:text-xl">ZP</span>
                  <span className="mt-1 text-[10px] font-bold tracking-[0.08em] text-white sm:text-[11px]">ALL</span>
                </span>
              </span>
              <span className={`${LABEL} text-zolo-orange-dark`}>All Stock</span>
            </Link>
          </li>
          {CATEGORY_STRIP.map((c) => <StripTile key={c.key} entry={c} to={categoryLink(c, tree)} />)}
        </ul>
      </div>
    </section>
  );
}

function StripTile({ entry, to }: { entry: StripEntry; to: string }) {
  return (
    <li>
      <Link to={to} className={TILE}>
        <span className={`${RING} border-zolo-ring group-hover:border-zolo-orange`}>
          {entry.image ? (
            <span className="block h-full w-full overflow-hidden rounded-full">
              <HomePicture image={entry.image} sizes="88px" className="h-full w-full object-cover" />
            </span>
          ) : (
            <span className="flex h-full w-full items-center justify-center rounded-full bg-zolo-soft text-[13px] font-semibold text-zolo-ink sm:text-[15px]" aria-hidden>
              {entry.short ?? entry.name}
            </span>
          )}
        </span>
        <span className={`${LABEL} text-zolo-ink group-hover:text-zolo-orange-dark`}>{entry.name}</span>
      </Link>
    </li>
  );
}
