import { Link } from "react-router-dom";
import { SectionHeader } from "../UI";
import { SERVICES, type HomeService } from "./home-content";
import { ServiceArt } from "./ServiceArt";
import { SiteBanner } from "../banners/BannerView";

/** Our Services — eight cards in a 2-column (phone) / 4-column (desktop) grid. */
export function ServicesRow() {
  return (
    <section aria-labelledby="home-services-title" className="bg-zolo-bg py-8 lg:py-12">
      <div className="shell">
        <SectionHeader align="center" title={<span id="home-services-title">Our Services</span>} className="mb-6 lg:mb-8" />
        {/* Website → Banners → "Services banner": nothing renders until one is live. */}
        <SiteBanner placement="services" className="mb-6 lg:mb-8" />
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-6">
          {SERVICES.map((s) => (
            <li key={s.key} className="h-full">
              <ServiceCard service={s} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function ServiceCard({ service: s }: { service: HomeService }) {
  return (
    <Link
      to={s.to}
      className="group flex h-full flex-col rounded-xl bg-white p-4 shadow-[0_4px_20px_rgba(15,23,42,0.06)] ring-1 ring-zolo-border/60 transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_30px_rgba(15,23,42,0.10)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zolo-orange motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-6"
    >
      <ServiceArt kind={s.key} className="h-auto w-full max-w-[150px]" />
      <h3 className="mt-3 text-base font-bold text-zolo-ink sm:text-[17px]">{s.name}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-zolo-ink-2">{s.text}</p>
    </Link>
  );
}
