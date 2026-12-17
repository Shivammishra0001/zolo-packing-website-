import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { FINAL, JOIN } from "./content";
import { PHOTOS } from "./photos";
import { BTN, Cover, Eyebrow } from "./shared";

/* The Zolo Rewards closing band: dark green, photo at low opacity, orange
   eyebrow and highlight. No statistics box — this page shows only live figures. */
export default function FinalCta() {
  return (
    <section className="relative overflow-hidden bg-[#0b3d24] text-white" aria-labelledby="mp-final-title">
      <div className="absolute inset-0 opacity-40" aria-hidden><Cover photo={{ ...PHOTOS.workshopGroup, alt: "" }} sizes="100vw" /></div>
      <div className="absolute inset-0 bg-gradient-to-r from-[#052a19] via-[#0b3d24]/90 to-[#0b3d24]/45" aria-hidden />
      <div className="shell relative grid items-center gap-7 py-9 lg:grid-cols-[minmax(0,1.3fr)_auto] lg:py-10">
        <div>
          <Eyebrow tone="orange">{FINAL.eyebrow}</Eyebrow>
          <h2 id="mp-final-title" className="mt-2.5 font-display text-[30px] font-extrabold leading-[1.1] tracking-[-0.02em] sm:text-[34px]">
            {FINAL.title[0]} <span className="text-primary-500">{FINAL.title[1]}</span>
            <br />
            {FINAL.title[2]}
          </h2>
          <p className="mt-3 max-w-[500px] text-[14px] leading-[1.55] text-green-50">{FINAL.body}</p>
        </div>
        <div className="flex flex-wrap gap-3 lg:justify-end">
          <Link to={JOIN} className={`${BTN.primary} ${BTN.sm}`}>{FINAL.primary} <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          <Link to="/contact" className={`${BTN.outlineWhite} ${BTN.sm}`}>{FINAL.secondary}</Link>
        </div>
      </div>
    </section>
  );
}
