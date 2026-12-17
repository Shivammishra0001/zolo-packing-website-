import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import type { Photo } from "./photos";

/* =========================================================
   Shared pieces for the Zolo Marketplace pages — built only from the
   site's tokens (src/index.css) and primitives (components/UI.tsx).
   ========================================================= */

/** One subtle reveal: fade + 10px, 350ms (DESIGN-SYSTEM.md › Motion). Off under reduced motion. */
export function Reveal({ children, className = "", delay = 0, id, as = "div" }: { children: ReactNode; className?: string; delay?: number; id?: string; as?: "div" | "li" }) {
  const reduce = useReducedMotion();
  if (reduce) {
    const Tag = as;
    return <Tag id={id} className={className}>{children}</Tag>;
  }
  const M = as === "li" ? motion.li : motion.div;
  return (
    <M
      id={id}
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.35, delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </M>
  );
}

/**
 * A photograph with reserved dimensions (no layout shift), AVIF sources and a
 * JPEG fallback. The parent sets the aspect ratio; the image covers it.
 */
export function Picture({
  photo, className = "", priority = false, sizes = "(min-width: 1024px) 50vw, 100vw", caption, captionTone = "light",
}: {
  photo: Photo; className?: string; priority?: boolean; sizes?: string; caption?: string; captionTone?: "light" | "dark";
}) {
  return (
    <figure className="m-0">
      <div className={`overflow-hidden rounded-card bg-dark-100 ${className}`}>
        <picture>
          <source type="image/avif" srcSet={photo.avif} sizes={sizes} />
          <img
            src={photo.jpg}
            alt={photo.alt}
            width={photo.width}
            height={photo.height}
            loading={priority ? "eager" : "lazy"}
            decoding={priority ? "sync" : "async"}
            fetchPriority={priority ? "high" : undefined}
            style={photo.focus ? { objectPosition: photo.focus } : undefined}
            className="block h-full w-full object-cover"
          />
        </picture>
      </div>
      {caption && (
        <figcaption className={`mt-2 text-xs leading-relaxed ${captionTone === "dark" ? "text-white/60" : "text-dark-500"}`}>{caption}</figcaption>
      )}
    </figure>
  );
}

/* ---------- The Zolo Rewards page's layout vocabulary (src/pages/EcoRewards.tsx) ----------
   Same eyebrow, heading sizes, button set and surfaces, so the two pages read
   as one system. Only shared tokens are used. */

export const BTN = {
  primary: "btn btn-primary",
  green: "btn btn-green",
  navy: "btn btn-navy",
  outline: "btn btn-outline",
  outlineOrange: "btn border-[1.5px] border-primary-500 bg-white text-primary-700 hover:bg-cream-200",
  outlineWhite: "btn border border-white/60 bg-transparent text-white hover:bg-white/10 focus-visible:ring-white/70",
  sm: "btn-sm",
} as const;

/** The hero/band background used by Zolo Rewards. */
export const MINT = "bg-[#f7fbf8]";
/** Icon disc used across both pages. */
export const ICON_DISC = "flex shrink-0 items-center justify-center rounded-full bg-[#e8f5ec] text-green-500";

export function Eyebrow({ children, tone = "green", className = "" }: { children: ReactNode; tone?: "green" | "orange" | "light"; className?: string }) {
  const color = tone === "orange" ? "text-primary-400" : tone === "light" ? "text-green-300" : "text-green-500";
  return <p className={`text-[12px] font-bold uppercase tracking-[0.18em] ${color} ${className}`}>{children}</p>;
}

/** Section head in the Rewards style: 28/31px extrabold, eyebrow above, muted lead. */
export function SectionHead({
  eyebrow, title, body, id, align = "center", tone = "light", className = "",
}: {
  eyebrow?: string; title: ReactNode; body?: ReactNode; id?: string; align?: "center" | "left"; tone?: "light" | "dark"; className?: string;
}) {
  const dark = tone === "dark";
  return (
    <Reveal className={`${align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-xl"} ${className}`}>
      {eyebrow && <Eyebrow tone={dark ? "light" : "green"}>{eyebrow}</Eyebrow>}
      <h2 id={id} className={`mt-1.5 text-balance font-display text-[28px] font-extrabold leading-[1.12] tracking-[-0.02em] sm:text-[31px] ${dark ? "text-white" : "text-dark-900"}`}>{title}</h2>
      {body && <p className={`mt-1.5 text-[15px] leading-[1.55] ${dark ? "text-white/80" : "text-dark-500"}`}>{body}</p>}
    </Reveal>
  );
}

/** A photograph that fills its (positioned) parent — for card media and the hero. */
export function Cover({ photo, sizes, priority = false, className = "" }: { photo: Photo; sizes: string; priority?: boolean; className?: string }) {
  return (
    <picture>
      <source type="image/avif" srcSet={photo.avif} sizes={sizes} />
      <img
        src={photo.jpg} alt={photo.alt} width={photo.width} height={photo.height}
        loading={priority ? "eager" : "lazy"} decoding={priority ? "sync" : "async"} fetchPriority={priority ? "high" : undefined}
        style={photo.focus ? { objectPosition: photo.focus } : undefined}
        className={`absolute inset-0 h-full w-full object-cover ${className}`}
      />
    </picture>
  );
}

/** Where a service is available. Dot + words, never colour alone. */
export function Availability({ state, children }: { state: "live" | "partial" | "planned"; children: ReactNode }) {
  const dot = state === "live" ? "bg-green-500" : state === "partial" ? "bg-amber-500" : "bg-dark-400";
  return (
    <p className="flex items-start gap-2 text-[12.5px] font-semibold leading-snug text-dark-700">
      <span aria-hidden className={`mt-[5px] h-2 w-2 shrink-0 rounded-full ${dot}`} />
      <span><span className="sr-only">Availability: </span>{children}</span>
    </p>
  );
}

/** Exact price from integer paise: ₹349.50 stays ₹349.50 (the admin `inrMinor`
    rounds to whole rupees, which would misstate a seller's price). */
export const priceFromMinor = (minor: number) =>
  "₹" + (minor / 100).toLocaleString("en-IN", { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 });
