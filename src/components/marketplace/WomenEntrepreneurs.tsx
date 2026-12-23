import { Link } from "react-router-dom";
import { ArrowRight, Check } from "lucide-react";
import { WOMEN, applyLink } from "./content";
import { PHOTOS } from "./photos";
import { BTN, Eyebrow, Picture, Reveal } from "./shared";

/* Compact two-column section. Photos are licensed stock and say so. */
export default function WomenEntrepreneurs() {
  return (
    <section id="women" className="scroll-mt-20 py-9 lg:py-12" aria-labelledby="mp-women-title">
      <div className="shell grid items-center gap-8 lg:grid-cols-2 lg:gap-12">
        <Reveal className="grid grid-cols-[1.15fr_1fr] gap-3">
          <Picture photo={PHOTOS.tailor} className="aspect-[4/5]" sizes="(min-width: 1024px) 26vw, 52vw" />
          <div className="flex flex-col justify-end gap-3">
            <Picture photo={PHOTOS.workshopGroup} className="aspect-[4/3]" sizes="(min-width: 1024px) 22vw, 45vw" />
            <p className="text-[11.5px] leading-snug text-dark-600">Licensed photographs. They do not show Zolo Marketplace sellers.</p>
          </div>
        </Reveal>
        <Reveal>
          <Eyebrow>{WOMEN.eyebrow}</Eyebrow>
          <h2 id="mp-women-title" className="mt-2 font-display text-[30px] font-extrabold leading-[1.1] tracking-[-0.02em] text-dark-900 sm:text-[33px]">{WOMEN.title}</h2>
          <p className="mt-3 max-w-xl text-[15px] leading-[1.6] text-dark-600">{WOMEN.body}</p>
          <ul className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {WOMEN.points.map((p) => (
              <li key={p} className="flex items-start gap-2 text-[14px] leading-[1.4] text-dark-800"><Check className="mt-[2px] h-4 w-4 shrink-0 text-green-500" strokeWidth={3} aria-hidden /> {p}</li>
            ))}
          </ul>
          <Link to={applyLink({ journey: "BUSINESS", women: true })} className={`${BTN.primary} mt-6`}>{WOMEN.cta} <ArrowRight className="h-[18px] w-[18px]" aria-hidden /></Link>
          <p className="mt-3 max-w-xl text-[12.5px] leading-snug text-dark-600">{WOMEN.note}</p>
        </Reveal>
      </div>
    </section>
  );
}
