import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, HandHeart, Store, TrendingUp } from "lucide-react";
import { SERVICE_CARDS } from "./content";
import { PHOTOS, type PhotoKey } from "./photos";
import { BTN, Cover } from "./shared";

const ICON = { sell: Store, grow: TrendingUp, help: HandHeart } as const;
const PHOTO: Record<(typeof SERVICE_CARDS)[number]["key"], PhotoKey> = { sell: "craftMarket", grow: "candleMaker", help: "loomArtisan" };
const TINT = {
  green: { card: "border-[#d6ecdc] bg-green-100", badge: "bg-green-500 text-white" },
  orange: { card: "border-[#fde3c8] bg-cream-200", badge: "bg-primary-500 text-white" },
} as const;

/* The Zolo Rewards three-card row: image left 45%, equal heights, and the
   button pinned to the bottom so all three line up. */
export default function ServiceCards() {
  const reduce = useReducedMotion();
  const item = reduce ? {} : { initial: { opacity: 0, y: 18 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.15 } };
  return (
    <section id="services" className="scroll-mt-20 pt-5" aria-label="Sell, grow and get support">
      <ul className="shell grid gap-5 lg:grid-cols-3">
        {SERVICE_CARDS.map((c, i) => {
          const Icon = ICON[c.key];
          const tint = TINT[c.tint];
          const isHash = c.to.startsWith("#");
          const cls = `${BTN[c.button]} ${BTN.sm}`;
          const label = <>{c.cta} <ArrowRight className="h-4 w-4" aria-hidden /></>;
          return (
            <motion.li key={c.key} {...item} transition={{ duration: 0.45, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
              className={`grid overflow-hidden rounded-[18px] border ${tint.card} grid-cols-1 sm:grid-cols-[42%_1fr] lg:min-h-[300px]`}>
              <div className="relative h-44 overflow-hidden sm:h-auto">
                <Cover photo={PHOTOS[PHOTO[c.key]]} sizes="(min-width: 1024px) 14vw, (min-width: 640px) 40vw, 100vw" />
              </div>
              <article className="flex flex-col p-[18px] sm:pl-4" aria-labelledby={`mp-card-${c.key}`}>
                <div className="flex items-center gap-2.5">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${tint.badge}`}><Icon className="h-[18px] w-[18px]" aria-hidden /></span>
                  <h2 id={`mp-card-${c.key}`} className="font-display text-[17px] font-extrabold uppercase leading-[1.1] tracking-[-0.01em] text-dark-900">{c.title[0]}<br />{c.title[1]}</h2>
                </div>
                <p className="mt-2.5 text-[13px] leading-[1.45] text-dark-700">{c.text}</p>
                <ul className="mt-2.5 space-y-[5px]">
                  {c.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2 text-[13px] leading-[1.35] text-dark-800"><Check className="mt-[2px] h-[15px] w-[15px] shrink-0 text-green-500" strokeWidth={3} aria-hidden /> {b}</li>
                  ))}
                </ul>
                {"note" in c && c.note && <p className="mt-2.5 text-[11.5px] leading-snug text-dark-600">{c.note}</p>}
                <div className="mt-auto pt-4">
                  {isHash ? <a href={c.to} className={cls}>{label}</a> : <Link to={c.to} className={cls}>{label}</Link>}
                </div>
              </article>
            </motion.li>
          );
        })}
      </ul>
    </section>
  );
}
