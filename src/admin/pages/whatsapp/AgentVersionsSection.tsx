// Admin → WhatsApp → AI agent → Version history. Versions are immutable;
// "Activate" makes an older (or newer) one live again — a rollback that edits
// nothing. It asks first because it changes what customers are told.
import { useState } from "react";
import { History, Power } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Badge, Button } from "../../components/ui";
import { EmptyState, Panel } from "../../components/Panel";
import { formatDateTime } from "../../format";
import { adminWhatsAppApi, type AgentConfig, type AgentVersion } from "@/lib/api/admin-whatsapp";
import { ConfirmDialog, errorText } from "./AgentShared";

function summary(v: AgentVersion): string {
  const parts = [
    v.instructions ? "instructions" : null,
    v.salesPolicy ? "sales policy" : "no sales policy",
    `${v.escalation.categories.length} categories`,
    `${v.escalation.keywords.length} keywords`,
  ].filter(Boolean);
  return parts.join(" · ");
}

export function AgentVersionsSection({ config, onActivated }: { config: AgentConfig; onActivated: (next: AgentConfig) => void }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState<AgentVersion | null>(null);
  const [busy, setBusy] = useState(false);
  const live = config.active.version;

  const activate = async (v: AgentVersion) => {
    setBusy(true);
    try {
      const next = await adminWhatsAppApi.activateAgent(v.version);
      toast.success(`Version ${v.version} is live`, "The assistant uses it from the next customer message.");
      setConfirm(null);
      onActivated(next);
    } catch (e) {
      toast.error("Could not activate the version", errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Version history" bodyClassName="p-0">
      {config.versions.length === 0 ? (
        <EmptyState icon={History} title="No version published yet" message="The assistant uses its built-in instructions and the default escalation rules until you publish one." />
      ) : (
        <ul className="divide-y erp-border-soft" aria-label="Published versions">
          {config.versions.map((v) => (
            <li key={v.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold erp-text">Version {v.version}</span>
                  {v.version === live && <Badge tone="success" dot>Live</Badge>}
                  <span className="text-xs erp-text-faint">{formatDateTime(v.createdAt)}</span>
                </div>
                <p className={`mt-0.5 text-sm [overflow-wrap:anywhere] ${v.note ? "erp-text" : "erp-text-faint"}`}>{v.note || "No note"}</p>
                <p className="mt-0.5 text-xs erp-text-muted">{summary(v)}</p>
              </div>
              {v.version !== live && (
                <Button size="sm" icon={Power} className="self-start sm:self-center" onClick={() => setConfirm(v)}>Activate</Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={`Make version ${confirm?.version ?? ""} live?`}
        description="Its instructions, sales policy and escalation rules replace the live ones for every new customer message. Nothing is deleted; you can switch back at any time."
        confirmLabel="Activate"
        icon={Power}
        busy={busy}
        onConfirm={() => confirm && activate(confirm)}
      />
    </Panel>
  );
}
