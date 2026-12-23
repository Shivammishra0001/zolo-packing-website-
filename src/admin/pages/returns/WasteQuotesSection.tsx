import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ImageOff, MessageCircle } from "lucide-react";
import { adminPickupApi, kgRange, WASTE_QUOTE_STATUS_LABEL, type WasteQuote, type WasteQuoteStatus } from "@/lib/api/waste-pickup";
import { describeApiError } from "@/lib/api/client";
import { Badge } from "../../components/ui";
import { EmptyState, ErrorState, ListSkeleton } from "../../components/Panel";
import { formatDateTime } from "../../format";
import { FIELD } from "../marketing/shared";

// Every WhatsApp photo estimate, including those that never became a booking
// (rejected photos, no rate, outside the service area, cancelled). Useful for
// checking the model's judgement and for calibrating the weight estimates.

const TONE: Record<WasteQuoteStatus, "info" | "success" | "danger" | "neutral" | "warning" | "primary"> = {
  ANALYSING: "info", NEEDS_INFO: "warning", QUOTED: "primary", AWAITING_LOCATION: "info", AWAITING_ADDRESS: "info", AWAITING_SLOT: "info",
  SCHEDULED: "success", REJECTED: "danger", NOT_SERVICEABLE: "warning", CANCELLED: "neutral", EXPIRED: "neutral",
};
const inr = (minor: number | null) => (minor == null ? null : `₹${(minor / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);
/** Show the last 4 digits only: enough to match a chat, not enough to expose the number in a list. */
const maskPhone = (p: string) => (p.length > 4 ? `•••• ${p.slice(-4)}` : p);

function QuotePhoto({ quoteId, index, quoteNumber }: { quoteId: string; index: number; quoteNumber: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true; let made: string | null = null;
    adminPickupApi.quotePhoto(quoteId, index)
      .then((b) => { if (!alive) return; made = URL.createObjectURL(b); setUrl(made); })
      .catch(() => alive && setFailed(true));
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [quoteId, index]);
  return (
    <a href={url ?? undefined} target="_blank" rel="noreferrer" className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border erp-border erp-surface-2">
      {url ? <img src={url} alt={`${quoteNumber} photo ${index + 1}`} className="h-full w-full object-cover" /> : failed ? <ImageOff className="h-4 w-4 erp-text-faint" aria-hidden /> : <span className="h-full w-full animate-pulse erp-surface-2" />}
    </a>
  );
}

export default function WasteQuotesSection() {
  const [status, setStatus] = useState<WasteQuoteStatus | "all">("all");
  const [rows, setRows] = useState<WasteQuote[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setError(null); setRows((await adminPickupApi.quotes(status)).quotes); }
    catch (e) { setError(describeApiError(e).message); }
  }, [status]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="erp-card card-shadow">
      <div className="flex flex-col gap-3 border-b erp-border p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-sm erp-text-muted">Photo estimates sent on WhatsApp. Weights come from the calibration table and the customer's numbers; rates come from Recycling Rules. The photo model only describes what it sees.</p>
        <select value={status} onChange={(e) => setStatus(e.target.value as WasteQuoteStatus | "all")} className={`${FIELD} sm:w-52`} aria-label="Estimate status">
          <option value="all">All estimates</option>
          {(Object.keys(WASTE_QUOTE_STATUS_LABEL) as WasteQuoteStatus[]).map((s) => <option key={s} value={s}>{WASTE_QUOTE_STATUS_LABEL[s]}</option>)}
        </select>
      </div>
      <div className="p-4">
        {rows === null && !error && <ListSkeleton rows={4} />}
        {error && <ErrorState message={error} onRetry={() => void load()} />}
        {rows?.length === 0 && <EmptyState icon={MessageCircle} title="No WhatsApp estimates" message="They appear when a customer sends a photo of waste to the WhatsApp number." />}
        {!!rows?.length && (
          <ul className="divide-y erp-border">
            {rows.map((q) => {
              const money = q.payoutMinMinor != null ? `${inr(q.payoutMinMinor)}–${inr(q.payoutMaxMinor)}` : null;
              const credits = q.creditsMax ? `${q.creditsMin}–${q.creditsMax} credits` : null;
              return (
                <li key={q.id} className="flex flex-col gap-3 py-4 sm:flex-row">
                  <div className="flex gap-2">{q.photos.slice(0, 3).map((p) => <QuotePhoto key={p.index} quoteId={q.id} index={p.index} quoteNumber={q.quoteNumber} />)}</div>
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold erp-text">{q.quoteNumber}</span>
                      <Badge tone={TONE[q.status]} dot>{WASTE_QUOTE_STATUS_LABEL[q.status]}</Badge>
                      <span className="text-xs erp-text-faint">{maskPhone(q.phone)} · {formatDateTime(q.createdAt)}</span>
                    </div>
                    <p className="mt-1 erp-text">
                      {q.material ?? q.analysis?.material?.replace(/_/g, " ") ?? "—"} · {kgRange(q.estimatedMinGrams, q.estimatedMaxGrams)}
                      {(money || credits) && <> · {[money, credits].filter(Boolean).join(" + ")}</>}
                    </p>
                    {q.analysis?.reason && <p className="mt-0.5 truncate text-xs erp-text-muted" title={q.analysis.reason}>AI: “{q.analysis.reason}” ({q.analysis.confidence ?? "?"} confidence{q.analysisMs != null && `, ${Math.round(q.analysisMs / 1000)}s`})</p>}
                    {q.closedReason && <p className="mt-0.5 text-xs erp-text-muted">Closed: {q.closedReason.replace(/_/g, " ")}</p>}
                    {q.recyclingRequestId && <Link to={`/admin/returns/recycling/${q.recyclingRequestId}`} className="mt-1 inline-block text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400">Open recycling request</Link>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
