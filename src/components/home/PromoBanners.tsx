import { Link } from "react-router-dom";
import { ArrowRight, Box, HandCoins, Ruler, Store, Upload, BookOpen, type LucideIcon } from "lucide-react";
import { PHOTOS } from "../marketplace/photos";
import { Cover } from "../marketplace/shared";
import { DESIGN_BANNER, MARKETPLACE_BANNER } from "./home-content";
import { HomePicture } from "./HomePicture";
import { SlotMedia } from "../banners/BannerView";

const BENEFIT_ICONS: Record<string, LucideIcon> = { sell: Store, resources: BookOpen, fund: HandCoins };
const STEP_ICONS: LucideIcon[] = [Ruler, Upload, Box];

/** Z4 Marketplace — soft orange band with a licensed artisan photograph. */
export function MarketplaceBanner() {
  const b = MARKETPLACE_BANNER;
  return (
    <section aria-labelledby="home-mp-title" className="bg-white py-6 lg:py-8">
      <div className="shell">
        <div className="grid overflow-hidden rounded-lg border border-zolo-border bg-zolo-soft lg:grid-cols-[1.15fr_1fr]">
          <div className="px-5 py-7 sm:px-8 lg:px-10 lg:py-10">
            <h2 id="home-mp-title" className="font-display text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-zolo-ink sm:text-3xl">{b.title}</h2>
            <p className="mt-2 max-w-lg text-[15px] leading-relaxed text-zolo-ink-2 sm:text-base">{b.body}</p>
            <ul className="mt-5 grid gap-3 sm:grid-cols-3">
              {b.benefits.map((x) => {
                const Icon = BENEFIT_ICONS[x.key];
                return (
                  <li key={x.key}>
                    <Link to={x.to} className="group flex h-full flex-col rounded-md border border-zolo-orange/25 bg-white p-3 transition-colors hover:border-zolo-orange">
                      <Icon className="h-5 w-5 text-zolo-orange-dark" strokeWidth={1.75} aria-hidden />
                      <span className="mt-2 text-sm font-bold text-zolo-ink group-hover:text-zolo-orange-dark">{x.label}</span>
                      <span className="mt-0.5 text-[13px] leading-snug text-zolo-ink-2">{x.text}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Link to={b.cta.to} className="btn btn-primary mt-6 rounded-md">
              {b.cta.label} <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <figure className="relative m-0 min-h-[220px] sm:min-h-[280px]">
            {/* Admin → Banners → "Marketplace banner" replaces this image; the copy stays. */}
            <SlotMedia
              placement="marketplace"
              sizes="(min-width: 1024px) 620px, 100vw"
              fallback={
                <>
                  <Cover photo={PHOTOS.candleMaker} sizes="(min-width: 1024px) 620px, 100vw" />
                  <figcaption className="absolute inset-x-0 bottom-0 bg-zolo-ink/70 px-3 py-1.5 text-[11px] text-white">
                    Licensed photograph — not a Marketplace seller.
                  </figcaption>
                </>
              }
            />
          </figure>
        </div>
      </div>
    </section>
  );
}

/**
 * Design Your Packaging in 3D. There is no 3D designer in the app yet, so the
 * band says so and sends the visitor to the custom quote, which already takes
 * dimensions and artwork.
 */
export function DesignBanner() {
  const d = DESIGN_BANNER;
  return (
    <section id="design-3d" aria-labelledby="home-3d-title" className="scroll-mt-24 bg-white pb-8 lg:pb-10">
      <div className="shell">
        <div className="grid items-center gap-6 overflow-hidden rounded-lg bg-zolo-navy px-5 py-7 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-10 lg:px-10 lg:py-10">
          <div>
            <span className="inline-flex items-center rounded-md border border-white/25 px-2.5 py-1 text-xs font-semibold text-white/85">{d.badge}</span>
            <h2 id="home-3d-title" className="mt-3 font-display text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-white sm:text-3xl lg:text-[34px]">
              {d.title[0]} <span className="text-zolo-orange">{d.title[1]}</span>
            </h2>
            <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-white/80">{d.body}</p>
            <ol className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
              {d.steps.map((s, i) => {
                const Icon = STEP_ICONS[i];
                return (
                  <li key={s} className="flex items-center gap-2 text-sm font-medium text-white">
                    <Icon className="h-4 w-4 text-zolo-orange" aria-hidden /> {s}
                  </li>
                );
              })}
            </ol>
            <Link to={d.cta.to} className="btn btn-primary mt-6 rounded-md">
              {d.cta.label} <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <div className="relative aspect-[16/9] overflow-hidden rounded-md lg:aspect-[16/10]">
            <SlotMedia
              placement="design_3d"
              sizes="(min-width: 1024px) 560px, 90vw"
              fallback={<HomePicture image={d.image} sizes="(min-width: 1024px) 560px, 90vw" className="absolute inset-0 h-full w-full object-cover" />}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
