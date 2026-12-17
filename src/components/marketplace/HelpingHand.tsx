import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, HandCoins, LifeBuoy, ShieldAlert } from "lucide-react";
import { HELPING_HAND, PARTNER } from "./content";
import { BTN, ICON_DISC, Reveal, SectionHead } from "./shared";

const ICON = { support: LifeBuoy, funding: HandCoins, resources: BookOpen } as const;

/* Helping Hand lives inside the Marketplace (it used to be its own page).
   Funding is interest-registration only: nothing here moves money. */
export default function HelpingHand() {
  return (
    <section id="helping-hand" className="scroll-mt-20 bg-[#f7fbf8] py-9 lg:py-10" aria-labelledby="mp-hh-title">
      <div className="shell">
        <SectionHead id="mp-hh-title" eyebrow={HELPING_HAND.eyebrow} title={HELPING_HAND.title} body={HELPING_HAND.body} />
        <ul className="mt-6 grid gap-4 md:grid-cols-3">
          {HELPING_HAND.options.map((o, i) => {
            const Icon = ICON[o.key as keyof typeof ICON] ?? LifeBuoy;
            const cls = `${o.key === "support" ? BTN.green : BTN.outline} ${BTN.sm}`;
            const label = <>{o.cta} <ArrowRight className="h-4 w-4" aria-hidden /></>;
            return (
              <Reveal as="li" key={o.key} delay={i * 0.05} className="flex flex-col rounded-[14px] border border-[#d6ecdc] bg-white p-5 shadow-[0_4px_14px_rgba(15,23,42,0.04)]">
                <span className={`${ICON_DISC} h-[52px] w-[52px]`}><Icon className="h-6 w-6" strokeWidth={1.75} aria-hidden /></span>
                <h3 className="mt-3.5 font-display text-[17px] font-extrabold text-dark-900">{o.title}</h3>
                <p className="mt-1.5 text-[14px] leading-[1.5] text-dark-600">{o.text}</p>
                <div className="mt-auto pt-4">
                  {o.to.startsWith("#") ? <a href={o.to} className={cls}>{label}</a> : <Link to={o.to} className={cls}>{label}</Link>}
                </div>
              </Reveal>
            );
          })}
        </ul>
        <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <p className="flex items-start gap-2.5 rounded-[12px] border border-dark-200 bg-white px-4 py-3 text-[13px] leading-[1.5] text-dark-700">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-dark-500" aria-hidden /> {HELPING_HAND.notFunding}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-green-700 px-4 py-3 text-white">
            <p className="text-[14px] font-semibold">{HELPING_HAND.partner}</p>
            <Link to={PARTNER} className={`${BTN.outlineWhite} ${BTN.sm}`}>{HELPING_HAND.partnerCta}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
