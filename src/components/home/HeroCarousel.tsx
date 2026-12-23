import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { useReducedMotion } from "framer-motion";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useLiveBanners } from "@/components/banners/live-banners";
import { BannerSlide } from "@/components/banners/BannerView";
import type { LiveBanner } from "@/lib/api/banners";
import { SLIDES, type Slide } from "./home-content";
import { HomePicture } from "./HomePicture";

/** How long each built-in slide stays before auto-advancing (admin slides set their own). */
const SLIDE_MS = 6500;
/** Show the built-in slides anyway if the banners request is this slow. */
const REVEAL_FALLBACK_MS = 1500;
/** More than this and the dots stop being usable (the server enforces the same cap). */
const MAX_SLIDES = 8;

/**
 * What the carousel shows. Admins manage hero slides in Website → Banners
 * (placement "Homepage hero carousel"): while at least one is live they are
 * the slides, in display order; with none live, the approved built-in slides
 * below show. Normally the live list is inlined into the page by the server,
 * so the right slides render on the first paint.
 */
type HeroItem =
  | { key: string; label: string; kind: "builtin"; slide: Slide; ms: number }
  | { key: string; label: string; kind: "banner"; banner: LiveBanner; ms: number };

const BUILT_IN: HeroItem[] = SLIDES.map((slide) => ({ key: slide.key, label: slide.title.join(" "), kind: "builtin", slide, ms: SLIDE_MS }));

const fromBanner = (b: LiveBanner): HeroItem => ({
  key: b.id, kind: "banner", banner: b, ms: b.durationMs || SLIDE_MS,
  label: b.heading ?? b.altText ?? "Featured",
});

const TONE: Record<Slide["tone"], string> = {
  warm: "bg-zolo-soft",
  green: "bg-green-50",
  neutral: "bg-zolo-surface",
};

/**
 * Hero carousel — admin-managed slides (or the built-in three), one visible at a time.
 *
 * Rotation stops while the pointer is over it or focus is inside it, after
 * any manual control is used, when the tab is hidden, and never starts under
 * prefers-reduced-motion. A visible pause/play button covers WCAG 2.2.2.
 * All slides share one grid cell, so the box is as tall as the tallest slide
 * from the first paint and switching never shifts the page.
 */
export function HeroCarousel() {
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(!reduce);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const rootRef = useRef<HTMLElement>(null);

  const { banners, settled } = useLiveBanners("home_hero");
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setWaited(true), REVEAL_FALLBACK_MS);
    return () => window.clearTimeout(id);
  }, []);
  // Hidden (space still reserved) until we know which slides to show, so the
  // built-in slides never flash before the admin's.
  const revealed = settled || waited;
  const items = banners.length ? banners.slice(0, MAX_SLIDES).map(fromBanner) : BUILT_IN;
  const count = items.length;
  const current = index < count ? index : 0;

  useEffect(() => { if (reduce) setPlaying(false); }, [reduce]);

  const go = useCallback((next: number) => setIndex(((next % count) + count) % count), [count]);
  useEffect(() => { if (index >= count) setIndex(0); }, [index, count]);
  const manual = (next: number) => { setPlaying(false); go(next); };

  const running = playing && !hovered && !focused && revealed && count > 1;
  // One timer per slide, so each admin slide keeps its own duration.
  const currentMs = items[current]?.ms ?? SLIDE_MS;
  // A hidden tab doesn't advance; `wait` re-arms the timer instead of stalling it.
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => {
      if (document.hidden) setWait((w) => w + 1);
      else setIndex((i) => (i + 1) % count);
    }, currentMs);
    return () => window.clearTimeout(id);
  }, [running, count, current, currentMs, wait]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") { e.preventDefault(); manual(current - 1); }
    if (e.key === "ArrowRight") { e.preventDefault(); manual(current + 1); }
  };

  return (
    <section
      ref={rootRef}
      aria-roledescription="carousel"
      aria-label="Zolo Packaging highlights"
      className="bg-zolo-bg pt-4 sm:pt-6"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => { if (!rootRef.current?.contains(e.relatedTarget as Node)) setFocused(false); }}
      onKeyDown={onKey}
    >
      <div className="shell">
        <div className="relative overflow-hidden rounded-lg border border-zolo-border">
          <div
            className={`grid transition-opacity duration-300 motion-reduce:transition-none ${revealed ? "opacity-100" : "opacity-0"}`}
            aria-live={running ? "off" : "polite"}
            aria-busy={!revealed}
          >
            {items.map((item, i) => (
              <SlideFrame key={item.key} item={item} index={i} total={count} active={i === current} />
            ))}
          </div>

          {/* Controls stay left: the floating WhatsApp button owns the bottom-right corner. */}
          <div className="flex items-center gap-3 border-t border-zolo-border bg-white px-3 py-2 sm:px-4">
            <div className="flex items-center" role="group" aria-label="Choose slide">
              {items.map((item, i) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => manual(i)}
                  aria-label={`Slide ${i + 1}: ${item.label}`}
                  aria-current={i === current ? "true" : undefined}
                  className="group flex h-8 w-9 items-center justify-center"
                >
                  <span className={`block h-1.5 rounded-full transition-all motion-reduce:transition-none ${i === current ? "w-7 bg-zolo-orange-dark" : "w-3 bg-zolo-border group-hover:bg-zolo-muted"}`} />
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause slides" : "Play slides"} className="flex h-9 w-9 items-center justify-center rounded-md border border-zolo-border text-zolo-ink-2 hover:border-zolo-muted hover:text-zolo-ink">
                {playing ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
              </button>
              <button type="button" onClick={() => manual(current - 1)} aria-label="Previous slide" className="flex h-9 w-9 items-center justify-center rounded-md border border-zolo-border text-zolo-ink-2 hover:border-zolo-muted hover:text-zolo-ink">
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </button>
              <button type="button" onClick={() => manual(current + 1)} aria-label="Next slide" className="flex h-9 w-9 items-center justify-center rounded-md border border-zolo-border text-zolo-ink-2 hover:border-zolo-muted hover:text-zolo-ink">
                <ChevronRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** All slides share one grid cell, so the box is as tall as the tallest slide. */
function SlideFrame({ item, index, total, active }: { item: HeroItem; index: number; total: number; active: boolean }) {
  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={`${index + 1} of ${total}`}
      aria-hidden={!active}
      inert={!active}
      className={`col-start-1 row-start-1 transition-opacity duration-500 ease-out motion-reduce:transition-none ${active ? "opacity-100" : "pointer-events-none opacity-0"}`}
    >
      {item.kind === "builtin"
        ? <BuiltInSlide slide={item.slide} priority={index === 0} />
        : <BannerSlide banner={item.banner} priority={index === 0} active={active} />}
    </div>
  );
}

function BuiltInSlide({ slide, priority }: { slide: Slide; priority: boolean }) {
  return (
    <div className={`grid h-full lg:grid-cols-2 ${TONE[slide.tone]}`}>
      <div className="flex flex-col justify-center px-5 py-7 sm:px-8 sm:py-9 lg:px-10 lg:py-10">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-zolo-orange-dark">{slide.eyebrow}</p>
        <h2 className="mt-2 font-display text-[30px] font-extrabold leading-[1.1] tracking-[-0.02em] text-zolo-ink sm:text-4xl lg:text-[44px]">
          {slide.title[0]} <span className="text-zolo-orange-dark">{slide.title[1]}</span>
        </h2>
        <p className="mt-3 max-w-md text-[15px] leading-relaxed text-zolo-ink-2 sm:text-base">{slide.body}</p>
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5">
          {slide.points.map((p) => (
            <li key={p} className="flex items-center gap-1.5 text-sm font-medium text-zolo-ink">
              <Check className="h-4 w-4 text-zolo-green" aria-hidden /> {p}
            </li>
          ))}
        </ul>
        <div className="mt-6">
          <Link to={slide.cta.to} className="btn btn-primary rounded-md">
            {slide.cta.label} <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>
      <SlideMedia slide={slide} priority={priority} />
    </div>
  );
}

function SlideMedia({ slide, priority }: { slide: Slide; priority: boolean }) {
  const m = slide.media;
  if (m.kind === "photo") {
    return (
      <div className="relative h-52 sm:h-64 lg:h-auto lg:min-h-[340px]">
        <HomePicture
          image={m.image}
          srcSet={m.srcSet}
          sizes="(min-width: 1440px) 720px, (min-width: 1024px) 50vw, 100vw"
          priority={priority}
          className="absolute inset-0 h-full w-full object-cover"
        />
      </div>
    );
  }
  // Studio cut-outs on white: multiply drops the white so they sit on the tint.
  const many = m.images.length > 2;
  return (
    <div className="flex h-56 items-center justify-center gap-1 px-4 sm:h-72 lg:h-auto lg:min-h-[340px] lg:gap-2 lg:px-8">
      {m.images.map((im) => (
        <HomePicture
          key={im.jpg}
          image={im}
          sizes="(min-width: 1024px) 300px, 45vw"
          className={`h-auto object-contain mix-blend-multiply ${many ? "w-1/3 max-w-[240px]" : "w-1/2 max-w-[320px]"}`}
        />
      ))}
    </div>
  );
}
