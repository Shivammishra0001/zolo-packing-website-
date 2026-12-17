import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import type { Category } from "../../data/products";
import { SectionHeader } from "../UI";
import { CATEGORIES, CUSTOM_PACKAGING, type Img } from "./home-content";
import { categoryLink } from "./home-selection";
import { HomePicture } from "./HomePicture";

/** Shop Products — the eight categories plus Custom Packaging, as a 3 × 3 grid. */
export function ShopProductsGrid({ tree }: { tree: Category[] }) {
  const items = [
    ...CATEGORIES.map((c) => ({ key: c.key, name: c.name, blurb: c.blurb, image: c.image, to: categoryLink(c, tree) })),
    CUSTOM_PACKAGING,
  ];
  return (
    <section aria-labelledby="home-shop-title" className="bg-zolo-bg py-6 lg:py-8">
      <div className="shell">
        <SectionHeader size="compact" title={<span id="home-shop-title">Shop Products</span>} className="mb-4" />
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
          {items.map(({ key, ...it }) => <ShopTile key={key} {...it} />)}
        </ul>
      </div>
    </section>
  );
}

function ShopTile({ name, blurb, image, to }: { name: string; blurb: string; image: Img; to: string }) {
  return (
    <li>
      <Link to={to} className="group flex h-full items-center gap-4 rounded-lg border border-zolo-border bg-white p-3 transition-colors hover:border-zolo-orange">
        <span className="block aspect-square w-24 shrink-0 overflow-hidden rounded-md bg-white sm:w-28">
          <HomePicture image={image} className="h-full w-full object-cover" sizes="112px" />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-[15px] font-bold leading-snug text-zolo-ink sm:text-base">{name}</span>
          <span className="mt-1 text-sm leading-snug text-zolo-ink-2">{blurb}</span>
          <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-zolo-orange-dark">
            Shop Now <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
          </span>
        </span>
      </Link>
    </li>
  );
}
