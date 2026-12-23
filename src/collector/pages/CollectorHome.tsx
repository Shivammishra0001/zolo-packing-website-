import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, ClipboardList, RefreshCw } from "lucide-react";
import { collectorApi, kgRange, type CollectorHome as Home, type CollectorPickup } from "@/lib/api/waste-pickup";
import { describeApiError } from "@/lib/api/client";
import { Card, Empty, GhostButton } from "../../sales/ui";

const STATUS: Record<CollectorPickup["status"], { label: string; cls: string }> = {
  OFFERED: { label: "New offer", cls: "bg-amber-100 text-amber-800" },
  ACCEPTED: { label: "To collect", cls: "bg-green-100 text-green-800" },
  COMPLETED: { label: "Collected", cls: "bg-dark-100 text-dark-600" },
};
const REFRESH_MS = 30_000;

export default function CollectorHome() {
  const [data, setData] = useState<Home | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try { setError(null); setData(await collectorApi.home()); }
    catch (e) { setError(describeApiError(e).message); }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), REFRESH_MS); // new offers arrive while the app is open
    return () => clearInterval(t);
  }, [load]);

  const toggle = async () => {
    if (!data) return;
    setSaving(true);
    try {
      const { isAvailable } = await collectorApi.setAvailability(!data.collector.isAvailable);
      setData({ ...data, collector: { ...data.collector, isAvailable } });
    } catch (e) { setError(describeApiError(e).message); }
    finally { setSaving(false); }
  };

  const groups: CollectorPickup["status"][] = ["OFFERED", "ACCEPTED", "COMPLETED"];
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 pt-5">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dark-500">Zolo collector</p>
          <h1 className="text-xl font-extrabold text-dark-900">{data ? `Hello, ${data.collector.name}` : "Your pickups"}</h1>
        </div>
        <GhostButton onClick={() => void load()} aria-label="Refresh"><RefreshCw className="h-4 w-4" aria-hidden /></GhostButton>
      </header>

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}

      {data && (
        <Card className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-dark-900">{data.collector.isAvailable ? "You are available" : "You are not available"}</p>
            <p className="text-xs text-dark-500">{data.collector.isAvailable ? "New pickups can be offered to you." : "No new pickups will be offered."}</p>
          </div>
          <button type="button" role="switch" aria-checked={data.collector.isAvailable} aria-label="Available for pickups" disabled={saving} onClick={toggle}
            className={`relative h-11 w-[72px] shrink-0 rounded-full transition ${data.collector.isAvailable ? "bg-green-500" : "bg-dark-300"} disabled:opacity-50`}>
            <span className={`absolute top-1 h-9 w-9 rounded-full bg-white shadow transition-all ${data.collector.isAvailable ? "left-8" : "left-1"}`} />
          </button>
        </Card>
      )}

      {!data && !error && <div className="space-y-3">{[0, 1].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-dark-100" />)}</div>}
      {data && data.pickups.length === 0 && <Empty icon={<ClipboardList className="h-10 w-10" />} title="No pickups yet" body="Offers arrive here and on WhatsApp." />}

      {data && groups.map((g) => {
        const rows = data.pickups.filter((p) => p.status === g);
        if (!rows.length) return null;
        return (
          <section key={g} aria-labelledby={`grp-${g}`} className="space-y-2">
            <h2 id={`grp-${g}`} className="text-xs font-bold uppercase tracking-wide text-dark-500">{STATUS[g].label} ({rows.length})</h2>
            {rows.map((p) => (
              <Link key={p.assignmentId} to={`/collector/pickups/${p.assignmentId}`} className="card flex min-h-16 items-center gap-3 p-4 active:bg-dark-50">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-dark-900">{p.requestNumber}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>
                  </div>
                  <p className="mt-0.5 truncate text-sm text-dark-600">{p.material} · est. {kgRange(p.estimatedMinGrams, p.estimatedMaxGrams)}</p>
                  <p className="truncate text-xs text-dark-500">{p.slot}{p.distanceKm != null && ` · ~${p.distanceKm} km`}</p>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-dark-300" aria-hidden />
              </Link>
            ))}
          </section>
        );
      })}
    </main>
  );
}
