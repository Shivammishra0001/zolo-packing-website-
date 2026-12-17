import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, HeartHandshake, PackageCheck, Store, Users } from "lucide-react";
import { directoryApi, type MarketplaceStats } from "@/lib/api/marketplace";
import { IMPACT, JOIN } from "./content";
import { BTN } from "./shared";

const ITEMS = [
  { key: "registeredBusinesses", icon: Store },
  { key: "womenLed", icon: Users },
  { key: "productsListed", icon: PackageCheck },
  { key: "businessesSupported", icon: HeartHandshake },
] as const;

/* The Zolo Rewards impact strip, with LIVE counts only (GET /marketplace/stats).
   No figure is written in code; while everything is zero the strip says so
   instead of showing a row of noughts or an invented number. */
export default function ImpactBanner() {
  const [state, setState] = useState<{ status: "loading" | "ready" | "error"; stats?: MarketplaceStats }>({ status: "loading" });
  useEffect(() => {
    let alive = true;
    directoryApi.stats().then((stats) => alive && setState({ status: "ready", stats }), () => alive && setState({ status: "error" }));
    return () => { alive = false; };
  }, []);
  const s = state.stats;
  const empty = state.status === "ready" && s && ITEMS.every((i) => s[i.key] === 0);

  return (
    <section className="bg-green-800 py-6 text-white" aria-labelledby="mp-impact-title">
      <div className="shell grid items-center gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.15fr)_auto]">
        <div>
          <h2 id="mp-impact-title" className="font-display text-[22px] font-extrabold leading-tight sm:text-[24px]">{IMPACT.title}</h2>
          <p className="mt-1 text-[13px] text-green-100/90">{IMPACT.body}</p>
        </div>

        {state.status === "error" ? (
          <p className="text-[14px] text-green-100" role="status">{IMPACT.error}</p>
        ) : empty ? (
          <p className="max-w-xl text-[14px] leading-relaxed text-green-50" role="status">{IMPACT.empty}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-y-4 sm:grid-cols-4 sm:divide-x sm:divide-white/20" aria-label="Live Marketplace figures" aria-busy={state.status === "loading"}>
            {ITEMS.map(({ key, icon: Icon }) => (
              <li key={key} className="flex flex-col items-start gap-1 sm:px-4 sm:first:pl-0 xl:px-6">
                <Icon className="h-5 w-5 text-[#bef264]" strokeWidth={1.75} aria-hidden />
                {state.status === "loading" || !s ? (
                  <span className="block h-[26px] w-12 animate-pulse rounded bg-white/15" aria-hidden />
                ) : (
                  <p className="font-display text-[26px] font-extrabold leading-none tabular-nums">{s[key].toLocaleString("en-IN")}</p>
                )}
                <p className="text-[12px] text-green-100/90">{IMPACT.labels[key]}</p>
              </li>
            ))}
          </ul>
        )}

        <Link to={JOIN} className={`${BTN.primary} ${BTN.sm} justify-self-start lg:justify-self-end`}>{IMPACT.cta} <ArrowRight className="h-4 w-4" aria-hidden /></Link>
      </div>
      {!empty && state.status === "ready" && (
        <p className="shell mt-3 text-[11.5px] leading-snug text-green-100/75">{IMPACT.definitions}</p>
      )}
    </section>
  );
}
