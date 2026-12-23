// Admin → WhatsApp → Support: tickets the assistant raised for problems it
// must not settle itself (damaged goods, refunds, payment disputes, …). Staff
// start, resolve (with a note), close or reopen them. Customers are shown by
// name or the last four digits of their number — never the full phone.
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, LifeBuoy, Play, RotateCcw, XCircle } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Badge, Button, Dialog, Select } from "../../components/ui";
import { EmptyState, Panel } from "../../components/Panel";
import { formatDateTime } from "../../format";
import { adminWhatsAppApi, TICKET_CATEGORIES, type SupportTicket, type TicketCategory, type TicketList, type TicketStatus } from "@/lib/api/admin-whatsapp";
import { CATEGORY_LABEL, CharCount, errorText, maskPhone } from "./AgentShared";

const MAX_RESOLUTION = 1000;

const STATUS: Record<TicketStatus, { label: string; tone: "warning" | "info" | "success" | "neutral" }> = {
  OPEN: { label: "Open", tone: "warning" },
  IN_PROGRESS: { label: "In progress", tone: "info" },
  RESOLVED: { label: "Resolved", tone: "success" },
  CLOSED: { label: "Closed", tone: "neutral" },
};
const STATUSES = Object.keys(STATUS) as TicketStatus[];

const customerOf = (t: SupportTicket) => t.conversation?.contactName?.trim() || maskPhone(t.conversation?.phone) || "Unknown customer";

type Action = { label: string; icon: typeof Play; to: TicketStatus; primary?: boolean };
const ACTIONS: Record<TicketStatus, Action[]> = {
  OPEN: [{ label: "Start", icon: Play, to: "IN_PROGRESS", primary: true }, { label: "Resolve", icon: CheckCircle2, to: "RESOLVED" }, { label: "Close", icon: XCircle, to: "CLOSED" }],
  IN_PROGRESS: [{ label: "Resolve", icon: CheckCircle2, to: "RESOLVED", primary: true }, { label: "Close", icon: XCircle, to: "CLOSED" }],
  RESOLVED: [{ label: "Close", icon: XCircle, to: "CLOSED" }, { label: "Reopen", icon: RotateCcw, to: "OPEN" }],
  CLOSED: [{ label: "Reopen", icon: RotateCcw, to: "OPEN" }],
};

function TicketRow({ t, busy, onAction }: { t: SupportTicket; busy: boolean; onAction: (a: Action) => void }) {
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:px-5 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold erp-text">{t.ticketNumber}</span>
          <Badge tone="primary">{CATEGORY_LABEL[t.category] ?? t.category}</Badge>
          {t.priority === "high" && <Badge tone="danger">High priority</Badge>}
          <Badge tone={STATUS[t.status]?.tone ?? "neutral"} dot>{STATUS[t.status]?.label ?? t.status}</Badge>
        </div>
        <p className="mt-1 text-xs erp-text-muted">{customerOf(t)} · {formatDateTime(t.createdAt)}</p>
        <p className="mt-1 line-clamp-2 text-sm [overflow-wrap:anywhere] erp-text">“{t.summary}”</p>
        {t.resolution && <p className="mt-1 text-xs [overflow-wrap:anywhere] erp-text-muted">Resolution: {t.resolution}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {ACTIONS[t.status]?.map((a) => (
          <Button key={a.label} size="sm" variant={a.primary ? "primary" : "secondary"} icon={a.icon} disabled={busy} onClick={() => onAction(a)}
            aria-label={`${a.label} ${t.ticketNumber}`}>
            {a.label}
          </Button>
        ))}
      </div>
    </li>
  );
}

function ResolveDialog({ ticket, busy, onClose, onResolve }: { ticket: SupportTicket | null; busy: boolean; onClose: () => void; onResolve: (note: string) => void }) {
  const [note, setNote] = useState("");
  useEffect(() => setNote(""), [ticket?.id]);
  const trimmed = note.trim();
  return (
    <Dialog
      open={ticket !== null}
      onClose={() => !busy && onClose()}
      title={`Resolve ${ticket?.ticketNumber ?? ""}`}
      description="Record what was done, for the team and for the customer's history."
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" icon={CheckCircle2} loading={busy} disabled={!trimmed || note.length > MAX_RESOLUTION} onClick={() => onResolve(trimmed)}>Resolve</Button>
        </>
      }
    >
      <div className="flex items-end justify-between gap-2">
        <label htmlFor="ticket-resolution" className="text-sm font-semibold erp-text">Resolution note</label>
        <CharCount value={note} max={MAX_RESOLUTION} />
      </div>
      <textarea id="ticket-resolution" rows={4} className="erp-input mt-1.5 w-full" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Replacement dispatched, AWB shared with the customer" />
    </Dialog>
  );
}

export function TicketsPanel({ onChanged }: { onChanged?: () => void }) {
  const toast = useToast();
  const [status, setStatus] = useState<"" | TicketStatus>("OPEN");
  const [category, setCategory] = useState<"" | TicketCategory>("");
  const [list, setList] = useState<TicketList | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resolving, setResolving] = useState<SupportTicket | null>(null);

  const load = useCallback(() => {
    setErr(null);
    adminWhatsAppApi.tickets({ status: status || undefined, category: category || undefined })
      .then(setList)
      .catch((e) => setErr(e instanceof Error ? e.message : "Could not load support tickets."));
  }, [status, category]);
  useEffect(load, [load]);

  const update = async (t: SupportTicket, to: TicketStatus, resolution?: string) => {
    setBusyId(t.id);
    try {
      await adminWhatsAppApi.updateTicket(t.id, { status: to, ...(resolution ? { resolution } : {}) });
      toast.success(`${t.ticketNumber} is ${STATUS[to].label.toLowerCase()}`);
      setResolving(null);
      load();
      onChanged?.();
    } catch (e) {
      toast.error("Could not update the ticket", errorText(e));
    } finally {
      setBusyId(null);
    }
  };

  const act = (t: SupportTicket, a: Action) => (a.to === "RESOLVED" ? setResolving(t) : update(t, a.to));

  return (
    <Panel title="Support tickets" bodyClassName="p-0" action={list ? <span className="text-xs erp-text-muted">{list.open} open or in progress</span> : undefined}>
      <div className="flex flex-wrap items-end gap-3 border-b erp-border-soft px-4 py-3 sm:px-5">
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor="ticket-status" className="text-xs font-semibold erp-text-muted">Status</label>
          <Select id="ticket-status" value={status} onChange={(v) => setStatus(v as "" | TicketStatus)}>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
            <option value="">All statuses</option>
          </Select>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor="ticket-category" className="text-xs font-semibold erp-text-muted">Category</label>
          <Select id="ticket-category" value={category} onChange={(v) => setCategory(v as "" | TicketCategory)}>
            <option value="">All categories</option>
            {TICKET_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </Select>
        </div>
      </div>

      {err ? (
        <EmptyState icon={LifeBuoy} title="Couldn't load support tickets" message={err} action={<Button onClick={load}>Retry</Button>} />
      ) : !list ? (
        <div className="p-6 text-center text-sm erp-text-muted">Loading…</div>
      ) : list.rows.length === 0 ? (
        <EmptyState icon={LifeBuoy} title="No tickets" message={status || category ? "Nothing matches these filters." : "The assistant has not raised a support ticket yet."} />
      ) : (
        <>
          <ul className="divide-y erp-border-soft" aria-label="Support tickets">
            {list.rows.map((t) => <TicketRow key={t.id} t={t} busy={busyId === t.id} onAction={(a) => act(t, a)} />)}
          </ul>
          {list.total > list.rows.length && (
            <p className="border-t erp-border-soft px-4 py-2 text-xs erp-text-faint sm:px-5">Showing the latest {list.rows.length} of {list.total}. Narrow the filters to see others.</p>
          )}
        </>
      )}

      <ResolveDialog
        ticket={resolving}
        busy={resolving !== null && busyId === resolving.id}
        onClose={() => setResolving(null)}
        onResolve={(note) => resolving && update(resolving, "RESOLVED", note)}
      />
    </Panel>
  );
}
