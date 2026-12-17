import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import type { StoreProduct } from "../../lib/products";
import { ProductCard } from "../NewProductCard";
import { SectionHeader } from "../UI";

/**
 * Fixed card widths, chosen around ProductCard's own breakpoint: under 13rem
 * it shows one full-width "Add to Cart"; Add + Buy Now need ~260px side by
 * side. Fractional widths landed in between and truncated the label. 264px
 * gives ~5 cards at 1440px with the next one peeking.
 */
const ITEM = "w-[200px] sm:w-[264px]";

export function TrendingProducts({ products, loading, failed }: { products: StoreProduct[]; loading: boolean; failed: boolean }) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, products.length, loading]);

  const scroll = (dir: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: smooth ? "smooth" : "auto" });
  };

  const showControls = !loading && products.length > 0 && !(edges.start && edges.end);

  return (
    <section aria-labelledby="home-trending-title" className="bg-white py-6 lg:py-8">
      <div className="shell">
        <SectionHeader
          size="compact"
          title={<span id="home-trending-title">Trending Products</span>}
          subtitle="Picked by the Zolo team from our current range."
          className="mb-4"
          action={
            <div className="flex items-center gap-2">
              {showControls && (
                <>
                  <button type="button" onClick={() => scroll(-1)} disabled={edges.start} aria-label="Previous products" className="flex h-9 w-9 items-center justify-center rounded-md border border-zolo-border text-zolo-ink-2 hover:border-zolo-muted disabled:opacity-40">
                    <ChevronLeft className="h-4 w-4" aria-hidden />
                  </button>
                  <button type="button" onClick={() => scroll(1)} disabled={edges.end} aria-label="Next products" className="flex h-9 w-9 items-center justify-center rounded-md border border-zolo-border text-zolo-ink-2 hover:border-zolo-muted disabled:opacity-40">
                    <ChevronRight className="h-4 w-4" aria-hidden />
                  </button>
                </>
              )}
              <Link to="/products" className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm font-semibold text-zolo-orange-dark hover:bg-zolo-soft">
                View all <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          }
        />

        {failed && products.length === 0 ? (
          <p role="alert" className="rounded-lg border border-zolo-border bg-zolo-bg p-5 text-sm text-zolo-ink-2">
            We couldn't load products right now. Please refresh the page, or <Link to="/products" className="font-semibold text-zolo-orange-dark underline">browse the catalogue</Link>.
          </p>
        ) : loading ? (
          <ul className="flex gap-3 overflow-hidden lg:gap-4" aria-busy="true" aria-label="Loading products">
            {Array.from({ length: 5 }, (_, i) => (
              <li key={i} className={`${ITEM} shrink-0`}><div className="skeleton aspect-[3/4] rounded-lg" /></li>
            ))}
          </ul>
        ) : products.length === 0 ? (
          <p className="rounded-lg border border-zolo-border bg-zolo-bg p-5 text-sm text-zolo-ink-2">
            No products are highlighted yet. <Link to="/products" className="font-semibold text-zolo-orange-dark underline">Browse all products</Link>.
          </p>
        ) : (
          <ul
            ref={trackRef}
            onScroll={measure}
            className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:thin] lg:gap-4"
          >
            {products.map((p, i) => (
              <li key={p.id} className={`${ITEM} shrink-0 snap-start`}>
                <ProductCard product={p} index={i} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
