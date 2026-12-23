// The sales and support side of one WhatsApp conversation: lead stage and
// follow-up reminder (staff decide; nothing is sent to the customer), what the
// customer told the assistant (memory, clearable), and their support tickets.
import { useState } from "react";
import { BrainCircuit, Trash2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Badge, Button, Select } from "../../components/ui";
import {
  adminWhatsAppApi, LEAD_STAGES, LEAD_STAGE_LABEL, type ConversationDetail, type CustomerProfile, type LeadStage,
} from "@/lib/api/admin-whatsapp";

const PROFILE_LABEL: Record<keyof CustomerProfile, string> = {
  name: "Name", business: "Business", customerType: "Customer type", product: "Packaging", size: "Size", quantity: "Quantity",
  material: "Material", printing: "Printing", budget: "Budget", city: "City", pincode: "Pincode", timeline: "Needed by",
};
const humanise = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");
/** <input type="date"> value from an ISO time, in the browser's own day. */
const dayValue = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10) : "");

export function ConversationLead({ detail, onChanged }: { detail: ConversationDetail; onChanged: () => void }) {
  const toast = useToast();
  const [stage, setStage] = useState<LeadStage>(detail.leadStage);
  const [followUp, setFollowUp] = useState(dayValue(detail.followUpAt));
  const [busy, setBusy] = useState<"lead" | "memory" | null>(null);
  const dirty = stage !== detail.leadStage || followUp !== dayValue(detail.followUpAt);
  const facts = Object.entries(detail.profile ?? {}).filter(([, v]) => v) as [keyof CustomerProfile, string][];

  const saveLead = async () => {
    setBusy("lead");
    try {
      await adminWhatsAppApi.setLead(detail.id, { stage, followUpAt: followUp ? new Date(`${followUp}T10:00:00`).toISOString() : null });
      toast.success("Lead updated");
      onChanged();
    } catch (e) {
      toast.error("Could not update the lead", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const forget = async () => {
    if (!window.confirm("Forget what this customer told the assistant? Their messages stay; the assistant will ask again.")) return;
    setBusy("memory");
    try {
      await adminWhatsAppApi.clearMemory(detail.id);
      toast.success("Memory cleared");
      onChanged();
    } catch (e) {
      toast.error("Could not clear the memory", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label="Lead and support" className="mt-3 grid gap-3 rounded-lg border erp-border-soft p-3 text-sm md:grid-cols-3">
      <div className="min-w-0 space-y-2">
        <label htmlFor="wa-stage" className="block text-xs font-semibold erp-text-muted">Lead stage</label>
        <Select id="wa-stage" value={stage} onChange={(v) => setStage(v as LeadStage)}>
          {LEAD_STAGES.map((s) => <option key={s} value={s}>{LEAD_STAGE_LABEL[s]}</option>)}
        </Select>
        <label htmlFor="wa-followup" className="block text-xs font-semibold erp-text-muted">Follow-up reminder (staff only)</label>
        <input id="wa-followup" type="date" className="erp-input w-full" value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
        <Button size="sm" variant="primary" loading={busy === "lead"} disabled={!dirty} onClick={saveLead}>Save lead</Button>
      </div>

      <div className="min-w-0">
        <div className="mb-1 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1 text-xs font-semibold erp-text-muted"><BrainCircuit className="h-3.5 w-3.5" aria-hidden /> What the customer told us</p>
          {facts.length > 0 && <Button size="sm" variant="ghost" icon={Trash2} loading={busy === "memory"} onClick={forget} aria-label="Forget what the customer told the assistant" />}
        </div>
        {facts.length ? (
          <dl className="space-y-0.5 text-xs">
            {facts.map(([k, v]) => (
              <div key={k} className="flex gap-2"><dt className="shrink-0 erp-text-faint">{PROFILE_LABEL[k] ?? k}:</dt><dd className="min-w-0 [overflow-wrap:anywhere] erp-text">{v}</dd></div>
            ))}
          </dl>
        ) : <p className="text-xs erp-text-faint">Nothing yet. Only facts the customer wrote themselves are kept.</p>}
      </div>

      <div className="min-w-0">
        <p className="mb-1 text-xs font-semibold erp-text-muted">Support tickets</p>
        {detail.tickets.length ? (
          <ul className="space-y-1 text-xs">
            {detail.tickets.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold erp-text">{t.ticketNumber}</span>
                <span className="erp-text-muted">{humanise(t.category)}</span>
                <Badge tone={t.status === "OPEN" || t.status === "IN_PROGRESS" ? (t.priority === "high" ? "danger" : "warning") : "success"}>{humanise(t.status)}</Badge>
              </li>
            ))}
          </ul>
        ) : <p className="text-xs erp-text-faint">None. Problems the assistant cannot settle open a ticket here.</p>}
      </div>
    </section>
  );
}
