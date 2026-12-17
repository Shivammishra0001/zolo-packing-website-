import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, BadgeCheck, MapPin, MessageSquareText, Store, Users } from "lucide-react";
import { Breadcrumb, ErrorState } from "../components/UI";
import { ApiError } from "@/lib/api/client";
import { assetUrl } from "@/lib/asset-url";
import { directoryApi, type BusinessPage } from "@/lib/api/marketplace";
import { CATEGORY_LABEL } from "../components/marketplace/content";
import { BTN, Eyebrow, MINT, priceFromMinor } from "../components/marketplace/shared";

/* =========================================================
   MARKETPLACE STOREFRONT — /marketplace/business/:slug
   Published listings only (the API 404s anything else). Shows the business,
   never the person: no owner name, phone, email or address.
   Ordering: there is no checkout for Marketplace businesses yet, so the only
   action is an enquiry through Zolo's existing Contact page.
   ========================================================= */
export default function MarketplaceBusiness() {
  const { slug = "" } = useParams();
  const [state, setState] = useState<{ status: "loading" | "ready" | "missing" | "error"; biz?: BusinessPage }>({ status: "loading" });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setState({ status: "loading" });
    directoryApi.get(slug)
      .then((biz) => alive && setState({ status: "ready", biz }))
      .catch((e) => alive && setState({ status: e instanceof ApiError && e.status === 404 ? "missing" : "error" }));
    return () => { alive = false; };
  }, [slug, reload]);

  useEffect(() => {
    if (state.biz) {
      const prev = document.title;
      document.title = `${state.biz.name} — Zolo Marketplace`;
      return () => { document.title = prev; };
    }
  }, [state.biz]);

  const b = state.biz;
  return (
    <main id="main" className="bg-white text-dark-900">
      <section className={`${MINT} border-b border-dark-200`}>
        <div className="shell py-7 lg:py-9">
          <Breadcrumb items={[{ label: "Marketplace", to: "/marketplace" }, { label: b?.name ?? "Business" }]} />
          {state.status === "loading" && <div className="mt-5 h-24 max-w-xl animate-pulse rounded-card bg-white" aria-busy="true" />}
          {state.status === "error" && <div className="mt-5"><ErrorState message="We couldn't load this business right now." onRetry={() => setReload((n) => n + 1)} /></div>}
          {state.status === "missing" && (
            <div className="mt-5 max-w-xl" role="status">
              <h1 className="font-display text-[28px] font-extrabold">This business is not listed.</h1>
              <p className="mt-2 text-[15px] text-dark-600">It may have been removed, or the link is wrong.</p>
              <Link to="/marketplace#discover" className={`${BTN.outline} mt-5`}><ArrowLeft className="h-4 w-4" aria-hidden /> Browse businesses</Link>
            </div>
          )}
          {b && (
            <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
              <div>
                <Eyebrow>{CATEGORY_LABEL[b.category] ?? b.category}</Eyebrow>
                <h1 className="mt-2 font-display text-[32px] font-extrabold leading-[1.08] tracking-[-0.02em] sm:text-[38px]">{b.name}</h1>
                <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-dark-700">
                  <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" aria-hidden /> {b.city}, {b.state}</span>
                  {b.verified && <span className="inline-flex items-center gap-1 font-bold text-green-700"><BadgeCheck className="h-4 w-4" aria-hidden /> Verified by Zolo</span>}
                  {b.womenLed && <span className="inline-flex items-center gap-1 font-bold"><Users className="h-4 w-4 text-primary-600" aria-hidden /> Women-led</span>}
                </p>
                {b.description && <p className="mt-3 max-w-2xl text-[15px] leading-[1.6] text-dark-700">{b.description}</p>}
              </div>
              <div className="lg:text-right">
                <Link to="/contact" className={BTN.primary}><MessageSquareText className="h-[18px] w-[18px]" aria-hidden /> Enquire through Zolo</Link>
                <p className="mt-2 max-w-xs text-[12.5px] leading-snug text-dark-500 lg:ml-auto">Mention <strong>{b.name}</strong> in your message. Zolo puts you in touch — online ordering for Marketplace businesses is not available yet.</p>
              </div>
            </div>
          )}
        </div>
      </section>

      {b && (
        <section id="products" className="scroll-mt-20 py-9 lg:py-10" aria-labelledby="biz-products">
          <div className="shell">
            <h2 id="biz-products" className="font-display text-[24px] font-extrabold">Products <span className="text-[16px] font-semibold text-dark-500">({b.products.length})</span></h2>
            {b.products.length === 0 ? (
              <p className="mt-4 flex items-center gap-2 text-[15px] text-dark-600"><Store className="h-5 w-5" aria-hidden /> No products are listed right now.</p>
            ) : (
              <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {b.products.map((p) => (
                  <li key={p.id} className="flex flex-col overflow-hidden rounded-[14px] border border-dark-200 bg-white">
                    <div className="relative aspect-square bg-dark-50">
                      <img src={assetUrl(p.imageUrl)} alt={p.name} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
                    </div>
                    <div className="flex flex-1 flex-col p-4">
                      <h3 className="text-[15px] font-extrabold leading-snug">{p.name}</h3>
                      {p.description && <p className="mt-1 text-[13.5px] leading-[1.5] text-dark-600">{p.description}</p>}
                      <p className="mt-auto pt-3 text-[15px] font-bold tabular-nums">{p.priceMinor != null ? priceFromMinor(p.priceMinor) : <span className="font-semibold text-dark-500">Price on enquiry</span>}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/marketplace#discover" className="mt-8 inline-flex min-h-11 items-center gap-1.5 text-[14px] font-bold text-green-600 hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden /> More businesses</Link>
          </div>
        </section>
      )}
    </main>
  );
}
