import { Link } from "react-router-dom";
import { ArrowRight, Globe2, Megaphone, Package, Palette, type LucideIcon } from "lucide-react";
import { SectionHeader } from "../UI";
import { SERVICES } from "./home-content";

const ICONS: Record<(typeof SERVICES)[number]["key"], LucideIcon> = {
  branding: Palette,
  packaging: Package,
  promotion: Megaphone,
  export: Globe2,
};

/** Our Services — four equal cards, each linking to the page that delivers it. */
export function ServicesRow() {
  return (
    <section aria-labelledby="home-services-title" className="bg-zolo-bg py-6 lg:py-8">
      <div className="shell">
        <SectionHeader size="compact" title={<span id="home-services-title">Our Services</span>} className="mb-4" />
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          {SERVICES.map((s) => {
            const Icon = ICONS[s.key];
            return (
              <li key={s.key}>
                <Link to={s.to} className="group flex h-full flex-col rounded-lg border border-zolo-border bg-white p-3.5 transition-colors hover:border-zolo-orange sm:p-5">
                  <span className="flex h-11 w-11 items-center justify-center rounded-md border border-zolo-orange/40 bg-zolo-soft">
                    <Icon className="h-5 w-5 text-zolo-orange-dark" strokeWidth={1.75} aria-hidden />
                  </span>
                  <h3 className="mt-3 text-base font-bold text-zolo-ink">{s.name}</h3>
                  <p className="mt-1 flex-1 text-sm leading-relaxed text-zolo-ink-2">{s.text}</p>
                  <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-zolo-orange-dark">
                    Learn more <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
