import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, BadgeIndianRupee, HandHeart, Store, TrendingUp, Users } from "lucide-react";
import { HERO, JOIN } from "./content";
import { PHOTOS } from "./photos";
import { BTN, Cover, Eyebrow, MINT } from "./shared";

const BENEFIT_ICON = { affordable: BadgeIndianRupee, growth: TrendingUp, market: Store, women: Users } as const;

/* Same grid, height and photo bleed as the Zolo Rewards hero (EcoRewards.tsx). */
export default function Hero() {
  const reduce = useReducedMotion();
  const enter = reduce ? {} : { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5 } };
  return (
    <section className={`relative overflow-hidden ${MINT}`} aria-labelledby="mp-hero-title">
      <div className="shell grid lg:min-h-[400px] lg:grid-cols-[46%_54%] xl:min-h-[420px]">
        <motion.div {...enter} className="relative z-10 py-9 lg:py-11 lg:pr-8">
          <Eyebrow>{HERO.eyebrow}</Eyebrow>
          <h1 id="mp-hero-title" className="mt-3 font-display text-[40px] font-extrabold leading-[1.02] tracking-[-0.02em] text-dark-900 sm:text-[46px] lg:text-[40px] xl:text-[48px] 2xl:text-[54px]">
            {HERO.title[0]}
            <br />
            <span className="text-green-500">{HERO.title[1]}</span>
          </h1>
          <p className="mt-4 max-w-[470px] text-[15px] leading-[1.55] text-dark-700 sm:text-[17px] lg:text-[15px] xl:text-[17px]">{HERO.body}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to={JOIN} className={BTN.primary}><Store className="h-[18px] w-[18px]" aria-hidden /> {HERO.primary}</Link>
            <a href="#discover" className={BTN.outline}>{HERO.secondary} <ArrowRight className="h-[18px] w-[18px]" aria-hidden /></a>
          </div>
          <ul className="mt-7 grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-4 sm:gap-x-4" aria-label="What the Marketplace offers">
            {HERO.benefits.map(({ key, label }) => {
              const Icon = BENEFIT_ICON[key];
              return (
                <li key={key} className="flex items-center gap-2.5">
                  <Icon className="h-7 w-7 shrink-0 text-green-500" strokeWidth={1.75} aria-hidden />
                  <span className="text-[12.5px] font-semibold leading-[1.15] text-dark-900">{label[0]}<br />{label[1]}</span>
                </li>
              );
            })}
          </ul>
        </motion.div>

        <div className="relative -mx-[var(--shell-pad)] min-h-[300px] sm:min-h-[380px] lg:mx-0 lg:-mr-[var(--shell-pad)] lg:min-h-0">
          <Cover photo={PHOTOS.hero} priority sizes="(min-width: 1024px) 54vw, 100vw" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#f7fbf8] via-transparent to-transparent lg:via-[#f7fbf8]/0" aria-hidden />
          <p className="absolute bottom-2 left-[var(--shell-pad)] rounded bg-black/65 px-2 py-0.5 text-[11px] text-white lg:left-4">{HERO.photoNote}</p>
          <motion.a
            href="#helping-hand"
            {...(reduce ? {} : { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.35, duration: 0.5 } })}
            className="group absolute right-5 top-5 block w-[200px] rounded-[14px] bg-green-700 p-[18px] text-white shadow-[0_24px_50px_rgba(2,6,23,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:w-[216px] lg:right-[var(--shell-pad)] lg:top-3"
          >
            <HandHeart className="absolute right-[18px] top-[18px] h-6 w-6 text-[#bef264]" strokeWidth={1.75} aria-hidden />
            <span className="block font-display text-[21px] font-semibold leading-[1.15]">{HERO.card.title[0]}<br /><span className="font-extrabold">{HERO.card.title[1]}</span></span>
            <span className="mt-3.5 flex items-center justify-between rounded-[10px] bg-white px-3.5 py-2.5 text-[13.5px] font-bold text-dark-900">
              {HERO.card.link} <ArrowRight className="h-4 w-4 text-green-500 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
          </motion.a>
        </div>
      </div>
    </section>
  );
}
