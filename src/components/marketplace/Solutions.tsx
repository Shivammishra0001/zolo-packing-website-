import { Link } from "react-router-dom";
import { ArrowRight, Check, Globe, Megaphone, Package, Stamp } from "lucide-react";
import { SOLUTIONS, SOLUTIONS_HEAD } from "./content";
import { Availability, BTN, ICON_DISC, Reveal, SectionHead } from "./shared";

const ICON = { branding: Stamp, packaging: Package, promotion: Megaphone, export: Globe } as const;

/* Four equal cards in the membership-tier card style of Zolo Rewards. Each says
   where the service is available today; Export is visibly guidance-only. */
export default function Solutions() {
  return (
    <section id="solutions" className="scroll-mt-20 pb-8 pt-9 lg:pb-9 lg:pt-10" aria-labelledby="mp-solutions-title">
      <div className="shell">
        <SectionHead id="mp-solutions-title" eyebrow={SOLUTIONS_HEAD.eyebrow} title={SOLUTIONS_HEAD.title} body={SOLUTIONS_HEAD.body} />
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-3 xl:gap-4">
          {SOLUTIONS.map((s, i) => {
            const Icon = ICON[s.key];
            const planned = s.availability === "planned";
            return (
              <Reveal as="li" key={s.key} delay={i * 0.05} className={`flex flex-col rounded-[14px] border p-5 shadow-[0_4px_14px_rgba(15,23,42,0.04)] xl:p-6 ${planned ? "border-dark-200 bg-dark-50" : "border-dark-200 bg-white"}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className={`${ICON_DISC} h-[54px] w-[54px]`}><Icon className="h-6 w-6" strokeWidth={1.75} aria-hidden /></span>
                  {planned && <span className="rounded-full border border-dark-300 bg-white px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-dark-600">Guidance only</span>}
                </div>
                <h3 className="mt-3.5 font-display text-[17px] font-extrabold text-dark-900">{s.title}</h3>
                <p className="mt-1 text-[14px] leading-[1.5] text-dark-600">{s.text}</p>
                <ul className="mt-4 space-y-[7px]">
                  {s.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2 text-[13.5px] leading-[1.35] text-dark-800"><Check className="mt-[2px] h-[15px] w-[15px] shrink-0 text-green-500" strokeWidth={3} aria-hidden /> {b}</li>
                  ))}
                </ul>
                <div className="mt-auto pt-5">
                  <div className="border-t border-dark-200 pt-3"><Availability state={s.availability}>{s.status}</Availability></div>
                  <Link to={s.to} className={`${BTN.outline} ${BTN.sm} mt-3 w-full`}>{s.cta} <ArrowRight className="h-4 w-4" aria-hidden /></Link>
                </div>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
