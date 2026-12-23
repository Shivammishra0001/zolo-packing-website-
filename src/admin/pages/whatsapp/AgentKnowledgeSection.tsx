// Admin → WhatsApp → AI agent → Knowledge: business information and FAQs the
// assistant retrieves when answering. Entries are never deleted, only turned
// off, so what the assistant once said can still be traced.
import { useState } from "react";
import { BookOpen, Pencil, Plus } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Badge, Button, Select } from "../../components/ui";
import { EmptyState, Panel } from "../../components/Panel";
import { formatDateTime } from "../../format";
import { Switch } from "../marketing/shared";
import { adminWhatsAppApi, type KnowledgeEntry } from "@/lib/api/admin-whatsapp";
import { AgentKnowledgeDialog } from "./AgentKnowledgeDialog";
import { errorText } from "./AgentShared";

const KIND_LABEL = { FACT: "Business information", FAQ: "FAQ" } as const;
type Filter = "" | keyof typeof KIND_LABEL;

function EntryRow({ entry, busy, onToggle, onEdit }: { entry: KnowledgeEntry; busy: boolean; onToggle: (on: boolean) => void; onEdit: () => void }) {
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:px-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold [overflow-wrap:anywhere] erp-text">{entry.title}</span>
          <Badge tone={entry.kind === "FAQ" ? "info" : "primary"}>{entry.kind === "FAQ" ? "FAQ" : "Business information"}</Badge>
          {!entry.active && <Badge tone="neutral">Off</Badge>}
        </div>
        {entry.question && <p className="mt-1 text-sm [overflow-wrap:anywhere] erp-text-muted">Q: {entry.question}</p>}
        <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm [overflow-wrap:anywhere] erp-text">{entry.content}</p>
        <p className="mt-1 text-xs erp-text-faint">Updated {formatDateTime(entry.updatedAt)}</p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="flex items-center gap-2 text-xs erp-text-muted">
          <Switch checked={entry.active} disabled={busy} onChange={onToggle} label={`${entry.active ? "Turn off" : "Turn on"} ${entry.title}`} />
          {entry.active ? "In use" : "Off"}
        </span>
        <Button size="sm" variant="ghost" icon={Pencil} onClick={onEdit}>Edit</Button>
      </div>
    </li>
  );
}

export function AgentKnowledgeSection({ entries, onSaved }: { entries: KnowledgeEntry[]; onSaved: (row: KnowledgeEntry) => void }) {
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>("");
  const [editing, setEditing] = useState<KnowledgeEntry | "new" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const visible = entries.filter((e) => e.kind !== "EXAMPLE" && (!filter || e.kind === filter));

  const toggle = async (entry: KnowledgeEntry, active: boolean) => {
    setBusyId(entry.id);
    try {
      onSaved(await adminWhatsAppApi.updateKnowledge(entry.id, { active }));
      toast.success(active ? "Entry turned on" : "Entry turned off", active ? "The assistant can use it from the next message." : "The assistant no longer uses it.");
    } catch (e) {
      toast.error("Could not change the entry", errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Panel title="Knowledge" action={<Button size="sm" variant="primary" icon={Plus} onClick={() => setEditing("new")}>Add</Button>} bodyClassName="p-0">
      <div className="flex flex-wrap items-center gap-2 border-b erp-border-soft px-4 py-3 sm:px-5">
        <label htmlFor="agent-knowledge-kind" className="text-xs font-semibold erp-text-muted">Show</label>
        <Select id="agent-knowledge-kind" value={filter} onChange={(v) => setFilter(v as Filter)}>
          <option value="">All knowledge</option>
          <option value="FACT">{KIND_LABEL.FACT}</option>
          <option value="FAQ">{KIND_LABEL.FAQ}</option>
        </Select>
        <span className="text-xs erp-text-faint">Verified facts only: the assistant presents these to customers as true.</span>
      </div>
      {visible.length === 0 ? (
        <EmptyState icon={BookOpen} title="No entries" message={filter ? "Nothing of this type yet." : "Add business information or an FAQ the assistant may quote."} />
      ) : (
        <ul className="divide-y erp-border-soft" aria-label="Knowledge entries">
          {visible.map((entry) => (
            <EntryRow key={entry.id} entry={entry} busy={busyId === entry.id} onToggle={(on) => toggle(entry, on)} onEdit={() => setEditing(entry)} />
          ))}
        </ul>
      )}
      {editing && (
        <AgentKnowledgeDialog
          entry={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(row) => { onSaved(row); setEditing(null); }}
        />
      )}
    </Panel>
  );
}
