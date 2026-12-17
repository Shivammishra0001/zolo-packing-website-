import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Search, Store, X } from "lucide-react";
import { ErrorState } from "../UI";
import { directoryApi, type BusinessCard as Card, type BusinessList } from "@/lib/api/marketplace";
import BusinessCard from "./BusinessCard";
import { CATEGORY_LABEL, DISCOVER, DISCOVER_CATEGORIES, JOIN } from "./content";
import { BTN, SectionHead } from "./shared";

type Filters = { q: string; category: string; state: string; verified: boolean; womenLed: boolean };
const NONE: Filters = { q: "", category: "", state: "", verified: false, womenLed: false };

/* Business discovery over GET /marketplace/businesses (published listings only).
   Two different empty states: nothing listed at all, and nothing matching. */
export default function BusinessDiscovery() {
  const [filters, setFilters] = useState<Filters>(NONE);
  const [draft, setDraft] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Card[]>([]);
  const [meta, setMeta] = useState<Pick<BusinessList, "total" | "facets"> | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "more">("loading");
  const [reload, setReload] = useState(0);
  const req = useRef(0);

  // Debounce typing into the search box.
  useEffect(() => {
    const t = window.setTimeout(() => { if (draft !== filters.q) { setPage(1); setFilters((f) => ({ ...f, q: draft })); } }, 350);
    return () => window.clearTimeout(t);
  }, [draft, filters.q]);

  useEffect(() => {
    const id = ++req.current;
    setStatus(page === 1 ? "loading" : "more");
    directoryApi.list({ ...filters, page })
      .then((r) => {
        if (id !== req.current) return;
        setItems((prev) => (page === 1 ? r.businesses : [...prev, ...r.businesses]));
        setMeta({ total: r.total, facets: r.facets });
        setStatus("ready");
      })
      .catch(() => { if (id === req.current) setStatus("error"); });
  }, [filters, page, reload]);

  const set = (patch: Partial<Filters>) => { setPage(1); setFilters((f) => ({ ...f, ...patch })); };
  const active = Boolean(filters.q || filters.category || filters.state || filters.verified || filters.womenLed);
  const clear = () => { setDraft(""); setPage(1); setFilters(NONE); };
  const countFor = (key: string) => meta?.facets.categories.find((c) => c.key === key)?.count ?? 0;
  const listedAtAll = (meta?.facets.categories.reduce((n, c) => n + c.count, 0) ?? 0) > 0;
  const onSearch = (e: FormEvent) => { e.preventDefault(); set({ q: draft }); };

  return (
    <section id="discover" className="scroll-mt-20 bg-cream-50 py-9 lg:py-10" aria-labelledby="mp-discover-title">
      <div className="shell">
        <div className="grid items-end gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
          <SectionHead id="mp-discover-title" align="left" eyebrow={DISCOVER.eyebrow} title={DISCOVER.title} body={DISCOVER.body} />
          <form role="search" onSubmit={onSearch} className="relative">
            <label htmlFor="mp-search" className="sr-only">{DISCOVER.searchLabel}</label>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-400" aria-hidden />
            <input id="mp-search" type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={DISCOVER.searchPlaceholder} maxLength={80}
              className="input h-11 w-full bg-white pl-10" />
          </form>
        </div>

        {/* Filters */}
        <div className="mt-5 space-y-3">
          <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
            {["", ...DISCOVER_CATEGORIES].map((key) => {
              const on = filters.category === key;
              const n = key ? countFor(key) : 0;
              return (
                <button key={key || "all"} type="button" aria-pressed={on} onClick={() => set({ category: key })}
                  className={`chip !h-10 cursor-pointer ${on ? "chip-active" : "bg-white"}`}>
                  {key ? CATEGORY_LABEL[key] : DISCOVER.allCategories}
                  {n > 0 && <span className={`ml-1 rounded-full px-1.5 text-[11px] tabular-nums ${on ? "bg-white/25" : "bg-dark-100 text-dark-600"}`}>{n}</span>}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <label className="flex items-center gap-2 text-[14px] font-semibold text-dark-800">
              {DISCOVER.location}
              <select value={filters.state} onChange={(e) => set({ state: e.target.value })} className="input h-10 min-h-0 w-auto bg-white py-0 pr-8 text-[14px]" disabled={!meta?.facets.states.length}>
                <option value="">{DISCOVER.anyLocation}</option>
                {meta?.facets.states.map((s) => <option key={s.state} value={s.state}>{s.state} ({s.count})</option>)}
              </select>
            </label>
            {([["verified", DISCOVER.verified], ["womenLed", DISCOVER.women]] as const).map(([k, label]) => (
              <label key={k} className="flex min-h-10 cursor-pointer items-center gap-2 text-[14px] font-semibold text-dark-800">
                <input type="checkbox" checked={filters[k]} onChange={(e) => set({ [k]: e.target.checked })} className="h-[18px] w-[18px] accent-green-600" />
                {label}
              </label>
            ))}
            <p className="ml-auto text-[13.5px] text-dark-600" role="status" aria-live="polite">
              {status === "ready" && meta ? `${meta.total} ${meta.total === 1 ? "business" : "businesses"}` : ""}
            </p>
            {active && <button type="button" onClick={clear} className="inline-flex min-h-10 items-center gap-1 text-[13.5px] font-bold text-green-600 hover:underline"><X className="h-4 w-4" aria-hidden /> {DISCOVER.clear}</button>}
          </div>
        </div>

        {/* Results */}
        <div className="mt-6">
          {status === "error" ? (
            <ErrorState message={DISCOVER.error} onRetry={() => setReload((n) => n + 1)} />
          ) : status === "loading" ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-hidden>
              {[0, 1, 2, 3].map((i) => <li key={i} className="h-[340px] animate-pulse rounded-[14px] border border-dark-200 bg-white" />)}
            </ul>
          ) : items.length === 0 ? (
            <div role="status" className="flex flex-col items-start gap-4 rounded-[14px] border border-dashed border-dark-300 bg-white p-6 sm:flex-row sm:items-center sm:p-7">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#e8f5ec] text-green-500"><Store className="h-6 w-6" strokeWidth={1.75} aria-hidden /></span>
              <div className="flex-1">
                <p className="font-display text-[17px] font-extrabold text-dark-900">{active && listedAtAll ? DISCOVER.noMatchTitle : DISCOVER.emptyTitle}</p>
                <p className="mt-1 max-w-2xl text-[14px] leading-[1.55] text-dark-600">{active && listedAtAll ? DISCOVER.noMatchBody : DISCOVER.emptyBody}</p>
              </div>
              {active && listedAtAll
                ? <button type="button" onClick={clear} className={`${BTN.outline} ${BTN.sm}`}>{DISCOVER.clear}</button>
                : <Link to={JOIN} className={`${BTN.primary} ${BTN.sm}`}>Join Marketplace <ArrowRight className="h-4 w-4" aria-hidden /></Link>}
            </div>
          ) : (
            <>
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {items.map((b) => <li key={b.slug}><BusinessCard b={b} /></li>)}
              </ul>
              {meta && items.length < meta.total && (
                <div className="mt-6 flex justify-center">
                  <button type="button" onClick={() => setPage((p) => p + 1)} disabled={status === "more"} className={`${BTN.outline} ${BTN.sm}`}>
                    {status === "more" ? "Loading…" : DISCOVER.loadMore}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
