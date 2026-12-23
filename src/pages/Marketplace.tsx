import { useEffect } from "react";
import Hero from "../components/marketplace/Hero";
import ServiceCards from "../components/marketplace/ServiceCards";
import Solutions from "../components/marketplace/Solutions";
import ImpactBanner from "../components/marketplace/ImpactBanner";
import HowItWorks from "../components/marketplace/HowItWorks";
import BusinessDiscovery from "../components/marketplace/BusinessDiscovery";
import WomenEntrepreneurs from "../components/marketplace/WomenEntrepreneurs";
import HelpingHand from "../components/marketplace/HelpingHand";
import Resources from "../components/marketplace/Resources";
import FinalCta from "../components/marketplace/FinalCta";
import { PAGE_DESCRIPTION, PAGE_TITLE } from "../components/marketplace/content";

/* =========================================================
   ZOLO MARKETPLACE — /marketplace (was /startup-hand; Helping Hand is a
   section here). Layout system: the Zolo Rewards page. Docs: docs/MARKETPLACE.md
   Recycling, pickups and reward points live on /zolo-rewards, never here.
   ========================================================= */
export default function Marketplace() {
  useEffect(() => {
    const prevTitle = document.title;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const prevDesc = meta?.getAttribute("content") ?? null;
    document.title = PAGE_TITLE;
    meta?.setAttribute("content", PAGE_DESCRIPTION);
    return () => {
      document.title = prevTitle;
      if (meta && prevDesc !== null) meta.setAttribute("content", prevDesc);
    };
  }, []);

  return (
    <main id="main" className="overflow-x-clip bg-white text-dark-900">
      <Hero />
      <ServiceCards />
      <Solutions />
      <ImpactBanner />
      <HowItWorks />
      <BusinessDiscovery />
      <WomenEntrepreneurs />
      <HelpingHand />
      <Resources />
      <FinalCta />
    </main>
  );
}
