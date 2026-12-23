// Admin → WhatsApp → AI agent → Corrections: staff rewrites of assistant
// replies (made in the Conversations tab). Each is created switched off; the
// assistant learns from one only after an admin approves it here. Rejecting
// deletes it; an approved one can be switched off and on again.
import { useState } from "react";
import { Check, PencilLine, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Badge, Button } from "../../components/ui";
import { EmptyState, Panel } from "../../components/Panel";
import { formatDateTime } from "../../format";
import { Switch } from "../marketing/shared";
import { adminWhatsAppApi, type KnowledgeEntry } from "@/lib/api/admin-whatsapp";
import { ConfirmDialog, errorText } from "./AgentShared";

function Example({ entry }: { entry: KnowledgeEntry }) {
  return (
    <div className="grid min-w-0 gap-2 md:grid-cols-2">
      <div className="min-w-0 rounded-lg erp-surface-2 p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide erp-text-faint">Customer asked</p>
        <p className="mt-1 whitespace-pre-wrap text-sm [overflow-wrap:anywhere] erp-text">{entry.question || "—"}</p>
      </div>
      <div className="min-w-0 rounded-lg border erp-border p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide erp-text-faint">Corrected answer</p>
        <p className="mt-1 whitespace-pre-wrap text-sm [overflow-wrap:anywhere] erp-text">{entry.content}</p>
      </div>
    </div>
  );
}

export function AgentCorrectionsSection({ entries, onSaved, onRemoved }: {
  entries: KnowledgeEntry[]; onSaved: (row: KnowledgeEntry) => void; onRemoved: (id: string) => void;
}) {
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<KnowledgeEntry | null>(null);
  const examples = entries.filter((e) => e.kind === "EXAMPLE");
  // Approval is recorded once; an approved correction switched off later stays in "Approved".
  const pending = examples.filter((e) => !e.active && !e.approvedAt);
  const approved = examples.filter((e) => e.active || e.approvedAt);

  const setActive = async (entry: KnowledgeEntry, active: boolean, done: string) => {
    setBusyId(entry.id);
    try {
      onSaved(await adminWhatsAppApi.updateKnowledge(entry.id, { active }));
      toast.success(done);
    } catch (e) {
      toast.error("Could not update the correction", errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const reject = async (entry: KnowledgeEntry) => {
    setBusyId(entry.id);
    try {
      await adminWhatsAppApi.deleteKnowledge(entry.id);
      toast.success("Correction rejected", "The assistant will not use it.");
      setRejecting(null);
      onRemoved(entry.id);
    } catch (e) {
      toast.error("Could not reject the correction", errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Panel title={<span className="flex items-center gap-2">Corrections {pending.length > 0 && <Badge tone="warning">{pending.length} waiting</Badge>}</span>}>
      <p className="mb-4 text-sm erp-text-muted">Corrections come from the Conversations tab. The assistant uses one only after you approve it.</p>

      <h3 className="mb-2 text-xs font-bold uppercase tracking-wide erp-text-muted">Waiting for approval</h3>
      {pending.length === 0 ? (
        <p className="mb-5 text-sm erp-text-faint">Nothing waiting.</p>
      ) : (
        <ul className="mb-5 space-y-3" aria-label="Corrections waiting for approval">
          {pending.map((entry) => (
            <li key={entry.id} className="rounded-lg border erp-border p-3">
              <p className="mb-2 text-xs erp-text-faint">Suggested {formatDateTime(entry.createdAt)}</p>
              <Example entry={entry} />
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="primary" icon={Check} loading={busyId === entry.id && !rejecting} disabled={busyId !== null} onClick={() => setActive(entry, true, "Correction approved")}>Approve</Button>
                <Button size="sm" variant="ghost" icon={X} disabled={busyId !== null} onClick={() => setRejecting(entry)}>Reject</Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <h3 className="mb-2 text-xs font-bold uppercase tracking-wide erp-text-muted">Approved</h3>
      {approved.length === 0 ? (
        <EmptyState icon={PencilLine} title="No approved corrections" message="Approved corrections teach the assistant how to answer similar questions." />
      ) : (
        <ul className="space-y-3" aria-label="Approved corrections">
          {approved.map((entry) => (
            <li key={entry.id} className="rounded-lg border erp-border p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs erp-text-faint">Approved {entry.approvedAt ? formatDateTime(entry.approvedAt) : ""}</p>
                <span className="flex items-center gap-2 text-xs erp-text-muted">
                  <Switch
                    checked={entry.active} disabled={busyId === entry.id} label={entry.active ? "Stop using this correction" : "Use this correction again"}
                    onChange={(on) => setActive(entry, on, on ? "Correction in use again" : "Correction turned off")}
                  />
                  {entry.active ? "In use" : "Off"}
                </span>
              </div>
              <Example entry={entry} />
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title="Reject this correction?"
        description="It is deleted and the assistant never uses it. The original conversation is not changed."
        confirmLabel="Reject"
        icon={X}
        danger
        busy={rejecting !== null && busyId === rejecting.id}
        onConfirm={() => rejecting && reject(rejecting)}
      />
    </Panel>
  );
}
