import { useCallback, useEffect, useState } from "react";
import { Banknote, Bot, MapPin, Truck, UserCheck, Wand2 } from "lucide-react";
import { adminRecyclingApi, fmtRupees, type AdminRecyclingRequest, type PickupAssignmentStatus } from "@/lib/api/recycling";
import { adminPickupApi, type CollectorCandidate, type PickupNotice } from "@/lib/api/waste-pickup";
import { describeApiError } from "@/lib/api/client";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/utils/cn";
import { Badge, Button, KeyValue } from "../../components/ui";
import { Panel } from "../../components/Panel";
import { formatDateTime } from "../../format";
import { FIELD } from "../marketing/shared";

// The WhatsApp side of a recycling request: what the photo model saw, the
// estimate and rate the customer was quoted, where and when the pickup is, and
// who is collecting it. Every figure is the server's; the AI reports
// observations only, and weight/money come from the calculation rules.

const ASSIGNMENT_TONE: Record<PickupAssignmentStatus, "info" | "success" | "danger" | "neutral" | "warning"> = {
  OFFERED: "warning", ACCEPTED: "success", COMPLETED: "success", DECLINED: "danger", EXPIRED: "neutral", CANCELLED: "neutral",
};
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");
const words = (s?: string | null) => (s ? s.replace(/_/g, " ") : "—");

function noticeText(n?: PickupNotice) {
  if (!n) return undefined;
  return n.status === "SENT" || n.status === "DELIVERED" || n.status === "QUEUED"
    ? "The collector was sent Accept / Decline on WhatsApp."
    : `WhatsApp not sent (${n.error ?? n.status}). The team was notified in the app instead.`;
}

export function WhatsAppDetailsPanel({ r }: { r: AdminRecyclingRequest }) {
  const w = r.whatsapp;
  if (!w) return null;
  const a = w.analysis;
  const hasPin = w.location.latitude != null && w.location.longitude != null;
  return (
    <Panel title={<span className="flex items-center gap-2"><Bot className="h-4 w-4" aria-hidden /> WhatsApp estimate {w.quoteNumber && <span className="font-mono text-xs erp-text-faint">{w.quoteNumber}</span>}</span>}>
      <KeyValue items={[
        { label: "Conversation", value: w.conversationId ? <span className="font-mono text-xs">{w.conversationId}</span> : "—" },
        { label: "Estimated weight", value: w.estimatedMinKg != null && w.estimatedMaxKg != null ? `${w.estimatedMinKg.toFixed(1)}–${w.estimatedMaxKg.toFixed(1)} kg` : "—" },
        { label: "Quoted rate", value: w.rate ? [w.rate.payoutPerUnit != null ? `${fmtRupees(w.rate.payoutPerUnit)}/${w.rate.unit}` : null, w.rate.creditsPerUnit ? `${w.rate.creditsPerUnit} credits/${w.rate.unit}` : null].filter(Boolean).join(" + ") || "—" : "—" },
        { label: "Quoted amount", value: w.estimate ? [w.estimate.payoutMin != null ? `${fmtRupees(w.estimate.payoutMin)}–${fmtRupees(w.estimate.payoutMax)}` : null, w.estimate.creditsMax ? `${w.estimate.creditsMin}–${w.estimate.creditsMax} credits` : null].filter(Boolean).join(" + ") || "—" : "—" },
        { label: "Slot", value: w.slot.startsAt ? `${formatDateTime(w.slot.startsAt)}${w.slot.label ? ` (${w.slot.label})` : ""}` : "—" },
        { label: "Customer confirmed", value: w.customerConfirmedAt ? formatDateTime(w.customerConfirmedAt) : "—" },
        { label: "Collected", value: w.collectedAt ? formatDateTime(w.collectedAt) : "—" },
      ]} />
      <p className="mt-2 text-[11px] erp-text-faint">The quote told the customer that the final amount depends on the weight measured at pickup.</p>

      <div className="mt-4 rounded-lg border erp-border p-3">
        <div className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide erp-text-faint"><MapPin className="h-3.5 w-3.5" aria-hidden /> Location (shared by the customer)</div>
        <p className="text-sm erp-text">{w.location.address ?? "—"}{w.location.landmark && <span className="erp-text-muted"> · {w.location.landmark}</span>}</p>
        {hasPin && (
          <a href={`https://www.google.com/maps?q=${w.location.latitude},${w.location.longitude}`} target="_blank" rel="noreferrer noopener" className="mt-1 inline-block text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400">
            Open pin in Google Maps ({w.location.latitude!.toFixed(5)}, {w.location.longitude!.toFixed(5)})
          </a>
        )}
      </div>

      {a && (
        <div className="mt-4 rounded-lg border erp-border p-3">
          <div className="mb-2 text-xs font-bold uppercase tracking-wide erp-text-faint">
            AI photo analysis{w.analysisModel && <> · {w.analysisModel}</>}{w.analysisSeconds != null && <> · {w.analysisSeconds}s</>}
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="erp-text-muted">Material</dt><dd className="erp-text">{words(a.material)}</dd>
            <dt className="erp-text-muted">Form</dt><dd className="erp-text">{words(a.form)}</dd>
            <dt className="erp-text-muted">Items seen</dt><dd className="erp-text">{a.item_count_min != null ? `${a.item_count_min}–${a.item_count_max ?? a.item_count_min}` : "—"}</dd>
            <dt className="erp-text-muted">Pile size</dt><dd className="erp-text">{words(a.pile_size)}</dd>
            <dt className="erp-text-muted">Condition</dt><dd className="erp-text">{words(a.condition)}</dd>
            <dt className="erp-text-muted">Confidence</dt><dd className="erp-text">{words(a.confidence)}</dd>
          </dl>
          {a.reason && <p className="mt-2 text-sm erp-text-muted">“{a.reason}”</p>}
          {!!a.non_paper_items?.length && <p className="mt-1 text-xs erp-text-muted">Non-paper items: {a.non_paper_items.join(", ")}</p>}
          {w.customerNotes && <p className="mt-1 text-xs erp-text-muted">Customer said: “{w.customerNotes}”</p>}
          {!!w.limitations.length && (
            <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-amber-700 dark:text-amber-300">
              {w.limitations.map((l) => <li key={l}>{l}</li>)}
            </ul>
          )}
          <p className="mt-2 text-[11px] erp-text-faint">Observations only. The model never sets weight, rate or money.</p>
        </div>
      )}
    </Panel>
  );
}

export function CollectorAssignmentPanel({ r, onChanged }: { r: AdminRecyclingRequest; onChanged: () => void }) {
  const toast = useToast();
  const [candidates, setCandidates] = useState<CollectorCandidate[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const assignable = r.status === "PICKUP_SCHEDULED";
  const hasPin = r.whatsapp?.location.latitude != null;
  const active = r.whatsapp?.activeAssignment ?? null;

  const load = useCallback(async () => {
    if (!assignable || !hasPin) return;
    try { setLoadError(null); setCandidates((await adminPickupApi.candidates(r.id)).collectors); }
    catch (e) { setLoadError(describeApiError(e).message); }
  }, [r.id, assignable, hasPin]);
  useEffect(() => { void load(); }, [load]);

  const chosen = candidates?.find((c) => c.id === choice);
  const act = async (fn: () => Promise<{ notified?: PickupNotice; assigned?: boolean; skipped?: boolean }>, title: string) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res.skipped) toast.info("Nothing to do", "This pickup already has an open offer.");
      else if (res.assigned === false) toast.error("No eligible collector", "The team has been notified to assign one manually.");
      else toast.success(title, noticeText(res.notified));
      setChoice("");
      onChanged();
      await load();
    } catch (e) { toast.error("Assignment failed", describeApiError(e).message); }
    finally { setBusy(false); }
  };

  const history = r.whatsapp?.assignments ?? [];
  return (
    <Panel title={<span className="flex items-center gap-2"><Truck className="h-4 w-4" aria-hidden /> Collector</span>}>
      {active ? (
        <div className="rounded-lg border erp-border p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold erp-text">{active.collector.name || "Collector"}</span>
            <Badge tone={ASSIGNMENT_TONE[active.status]} dot>{label(active.status)}</Badge>
            <span className="text-xs erp-text-muted">{active.method === "AUTO" ? "auto-assigned" : "assigned by admin"}{active.distanceKm != null && ` · ~${active.distanceKm} km by road`}</span>
          </div>
          {active.status === "OFFERED" && <p className="mt-1 text-xs erp-text-muted">Waiting for them to accept, until {formatDateTime(active.expiresAt)}.</p>}
          {active.note && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">{active.note}</p>}
        </div>
      ) : (
        <p className="text-sm erp-text-muted">{assignable ? "No collector assigned yet." : "Assignment is available while the pickup is scheduled."}</p>
      )}

      {assignable && !hasPin && <p className="mt-3 text-sm erp-text-muted">This request has no map location, so collectors cannot be matched by distance.</p>}
      {assignable && hasPin && (
        <div className="mt-4 space-y-3">
          {loadError && <p role="alert" className="text-sm font-semibold text-red-600">{loadError}</p>}
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold erp-text-muted">{active ? "Reassign to" : "Assign to"}</span>
            <select value={choice} onChange={(e) => setChoice(e.target.value)} className={FIELD} disabled={!candidates || busy} aria-label="Collector">
              <option value="">{candidates ? (candidates.length ? "Select a collector…" : "No active collectors — add one under Collectors") : "Loading…"}</option>
              {(candidates ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · ~{c.distanceKm} km · {c.capacityKg} kg{c.eligible ? "" : ` — ${c.reason}`}
                </option>
              ))}
            </select>
          </label>
          {chosen && !chosen.eligible && (
            <p className="rounded-lg bg-amber-50 p-2.5 text-xs font-semibold text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              {chosen.name} is not eligible ({chosen.reason}). Assigning anyway records this override on the request.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={UserCheck} disabled={!choice || busy} loading={busy} onClick={() => void act(() => adminPickupApi.assign(r.id, choice), "Pickup offered")}>
              {active ? "Reassign" : "Assign"}
            </Button>
            {!active && (
              <Button icon={Wand2} disabled={busy} onClick={() => void act(() => adminPickupApi.autoAssign(r.id), "Offered to the nearest eligible collector")}>
                Auto-assign nearest
              </Button>
            )}
          </div>
          <p className="text-[11px] erp-text-faint">Distance is straight-line × 1.4 as a road estimate. No paid routing service is used.</p>
        </div>
      )}

      {history.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-xs font-semibold erp-text-muted">Assignment history ({history.length})</summary>
          <ul className="mt-2 divide-y erp-border text-xs">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-2 py-2">
                <Badge tone={ASSIGNMENT_TONE[h.status]}>{label(h.status)}</Badge>
                <span className="erp-text">{h.collector.name}</span>
                <span className="erp-text-faint">{h.method.toLowerCase()} · offered {formatDateTime(h.offeredAt)}{h.respondedAt && ` · answered ${formatDateTime(h.respondedAt)}`}</span>
                {h.note && <span className="w-full erp-text-muted">{h.note}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}

/** Cash payout record. Money moves outside the app; this is the audit trail. */
export function PayoutPanel({ r, onChanged }: { r: AdminRecyclingRequest; onChanged: (next: AdminRecyclingRequest) => void }) {
  const toast = useToast();
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const p = r.payout;
  if (p.status === "NOT_APPLICABLE" && p.perUnit == null) return null;

  const markPaid = async () => {
    setBusy(true);
    try { onChanged(await adminRecyclingApi.markPayoutPaid(r.id, reference.trim())); toast.success("Payout recorded", `Reference ${reference.trim()}`); setReference(""); }
    catch (e) { toast.error("Could not record the payout", describeApiError(e).message); }
    finally { setBusy(false); }
  };

  return (
    <Panel title={<span className="flex items-center gap-2"><Banknote className="h-4 w-4" aria-hidden /> Cash payout</span>}>
      <KeyValue items={[
        { label: "Rate", value: p.perUnit != null ? `${fmtRupees(p.perUnit)}/${r.unit}` : "—" },
        { label: "Amount", value: p.amount != null ? <span className="font-bold erp-text">{fmtRupees(p.amount)}</span> : "Calculated at approval" },
        { label: "Status", value: <Badge tone={p.status === "PAID" ? "success" : p.status === "DUE" ? "warning" : "neutral"} dot>{p.status === "DUE" ? "Due" : p.status === "PAID" ? "Paid" : "Not yet due"}</Badge> },
        ...(p.status === "PAID" ? [{ label: "Paid", value: `${p.paidAt ? formatDateTime(p.paidAt) : ""} · ${p.reference ?? ""}` }] : []),
      ]} />
      {r.status === "APPROVED" && p.status === "DUE" && (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="block min-w-56 flex-1">
            <span className="mb-1.5 block text-xs font-semibold erp-text-muted">UPI / bank / cash reference</span>
            <input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={120} placeholder="e.g. UPI 4011 2233 9988" className={FIELD} />
          </label>
          <Button variant="primary" icon={Banknote} disabled={busy || reference.trim().length < 3} loading={busy} onClick={markPaid}>Mark paid</Button>
        </div>
      )}
      <p className={cn("text-[11px] erp-text-faint", r.status === "APPROVED" && p.status === "DUE" ? "mt-2" : "mt-3")}>Pay the customer yourself (UPI, bank or cash), then record it here. The app does not transfer money.</p>
    </Panel>
  );
}
