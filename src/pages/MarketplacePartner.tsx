import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Breadcrumb } from "../components/UI";
import { PartnerForm } from "../components/marketplace/PartnerForm";
import { MINT } from "../components/marketplace/shared";

/* =========================================================
   MARKETPLACE PARTNERS — /marketplace/partner
   Mentors, manufacturers, NGOs, sponsors and export partners offer help here.
   `?partner=TYPE` preselects the partner type (used by the Helping Hand CTAs).
   Submits to the existing partner-enquiry endpoint (rate-limited, honeypot,
   consent required); nothing is published from it.
   ========================================================= */
export default function MarketplacePartner() {
  useEffect(() => {
    const prev = document.title;
    document.title = "Partner with Zolo Marketplace";
    return () => { document.title = prev; };
  }, []);

  return (
    <main id="main" className="bg-white text-dark-900">
      <div className={`${MINT} border-b border-dark-200`}>
        <div className="shell flex flex-wrap items-center justify-between gap-3 py-4">
          <Breadcrumb items={[{ label: "Marketplace", to: "/marketplace" }, { label: "Partner with us" }]} />
          <Link to="/marketplace#helping-hand" className="inline-flex min-h-11 items-center gap-1.5 text-[14px] font-bold text-green-600 hover:underline">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Back to Marketplace
          </Link>
        </div>
      </div>
      <PartnerForm />
    </main>
  );
}
