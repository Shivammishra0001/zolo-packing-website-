import { ChevronRight, ClipboardList, MessagesSquare, Sparkles, Store, TrendingUp } from "lucide-react";
import { HOW } from "./content";
import { ICON_DISC, Reveal, SectionHead } from "./shared";

const ICONS = [ClipboardList, Store, Sparkles, MessagesSquare, TrendingUp];

/* The Zolo Rewards five-step row. Desktop: five connected cards with chevrons.
   Mobile: a vertical list joined by a line (the brief asks for vertical, not a
   sideways scroller). */
export default function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 pb-8 pt-9 lg:pb-9 lg:pt-10" aria-labelledby="mp-how-title">
      <div className="shell">
        <SectionHead id="mp-how-title" eyebrow={HOW.eyebrow} title={HOW.title} body={HOW.body} />
        <ol className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:gap-[26px]" aria-label="Steps to join the Marketplace">
          {HOW.steps.map((step, i) => {
            const Icon = ICONS[i];
            const last = i === HOW.steps.length - 1;
            return (
              <Reveal as="li" key={step.n} delay={i * 0.05} className={`relative ${last ? "sm:col-span-2 lg:col-span-1" : ""}`}>
                {/* mobile connector */}
                {!last && <span aria-hidden className="absolute left-[46px] top-[72px] h-[calc(100%-48px)] w-0.5 bg-green-200 sm:hidden" />}
                <article className="relative h-full rounded-[12px] border border-dark-200 bg-white px-5 py-5 shadow-[0_6px_18px_rgba(15,23,42,0.05)]">
                  <div className="flex items-center gap-3.5">
                    <span className={`${ICON_DISC} h-[52px] w-[52px]`}><Icon className="h-6 w-6" strokeWidth={1.75} aria-hidden /></span>
                    <div>
                      <p className="font-display text-[20px] font-semibold leading-none text-green-500"><span className="sr-only">Step </span>{step.n}</p>
                      <h3 className="mt-1 text-[14px] font-extrabold leading-tight text-dark-900">{step.title}</h3>
                    </div>
                  </div>
                  <p className="mt-3.5 text-[14px] leading-[1.5] text-dark-600">{step.text}</p>
                </article>
                {!last && <ChevronRight className="absolute -right-[22px] top-1/2 z-10 hidden h-[22px] w-[22px] -translate-y-1/2 text-green-500 lg:block" strokeWidth={3} aria-hidden />}
              </Reveal>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
