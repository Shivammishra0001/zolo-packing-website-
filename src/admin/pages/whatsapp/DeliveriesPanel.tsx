// Template message log for Admin → WhatsApp. Reads the shared delivery log
// (/admin/settings/notifications/deliveries) filtered to template messages,
// and lets the admin retry a FAILED one. Nothing else can be re-sent: a
// message that already went out would reach the customer twice.
import { useCallback, useEffect, useState } from "react";
import { RotateCcw, Send } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Badge, Button, Pagination, Select, Toolbar } from "../../components/ui";
import { EmptyState, Panel } from "../../components/Panel";
import { DataTable, TableSkeleton, type Column } from "../../components/DataTable";
import { formatDateTime } from "../../format";
import { notificationSettingsApi, type DeliveryRow } from "@/lib/api/settings";
import { adminWhatsAppApi } from "@/lib/api/admin-whatsapp";

const PAGE_SIZE = 25;
type Tone = "neutral" | "success" | "warning" | "danger" | "info";
const STATUS_TONE: Record<string, Tone> = { PENDING: "warning", SENT: "info", DELIVERED: "success", READ: "success", FAILED: "danger", SKIPPED: "neutral" };
const STATUSES = ["PENDING", "SENT", "DELIVERED", "READ", "FAILED", "SKIPPED"];

export function DeliveriesPanel({ templateNames }: { templateNames: string[] }) {
  const toast = useToast();
  const [status, setStatus] = useState("");
  const [template, setTemplate] = useState("any");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<DeliveryRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);

  const load = useCallback(() => {
    setErr(null);
    notificationSettingsApi
      .deliveries({ channel: "whatsapp", template, status: status || undefined, take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE })
      .then((r) => { setRows(r.deliveries); setTotal(r.total); })
      .catch((e) => setErr(e instanceof Error ? e.message : "Could not load the message log."));
  }, [status, template, page]);
  useEffect(load, [load]);

  const retry = async (d: DeliveryRow) => {
    setRetrying(d.id);
    try {
      await adminWhatsAppApi.retry(d.id);
      toast.success("Queued again", "It is re-checked against the record before sending.");
      load();
    } catch (e) {
      toast.error("Could not retry", e instanceof Error ? e.message : undefined);
    } finally {
      setRetrying(null);
    }
  };

  const columns: Column<DeliveryRow>[] = [
    { key: "when", header: "When", render: (d) => <span className="whitespace-nowrap text-xs erp-text-muted">{formatDateTime(d.createdAt)}</span> },
    { key: "template", header: "Template", render: (d) => <span className="font-mono text-xs erp-text">{d.templateName}{d.language ? ` · ${d.language}` : ""}</span> },
    { key: "to", header: "Customer", render: (d) => <span className="block max-w-48 truncate text-xs erp-text">{d.customer?.name || d.customer?.email || d.recipient}</span>, hideBelow: "md" },
    { key: "status", header: "Status", render: (d) => <Badge tone={STATUS_TONE[d.status] ?? "neutral"}>{d.status}</Badge> },
    { key: "attempts", header: "Tries", render: (d) => <span className="text-xs tabular-nums erp-text-muted">{d.attempts ?? 0}</span>, hideBelow: "lg" },
    { key: "detail", header: "Detail", render: (d) => <span className="block max-w-72 truncate text-xs erp-text-muted" title={d.error ?? d.body ?? ""}>{d.error ?? d.body ?? "—"}</span>, hideBelow: "lg" },
    {
      key: "action",
      header: <span className="sr-only">Actions</span>,
      render: (d) => d.status === "FAILED"
        ? <Button size="sm" icon={RotateCcw} loading={retrying === d.id} onClick={() => retry(d)}>Retry</Button>
        : null,
    },
  ];

  return (
    <Panel
      title={<span className="flex items-center gap-2">Template messages {total > 0 && <Badge tone="neutral">{total}</Badge>}</span>}
      action={
        <Toolbar>
          <Select value={template} onChange={(v) => { setTemplate(v); setPage(1); }} aria-label="Template" className="h-9">
            <option value="any">All templates</option>
            {templateNames.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
          <Select value={status} onChange={(v) => { setStatus(v); setPage(1); }} aria-label="Status" className="h-9">
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}
          </Select>
        </Toolbar>
      }
      bodyClassName="p-0"
    >
      {err ? <EmptyState icon={Send} title="Couldn't load the message log" message={err} action={<Button onClick={load}>Retry</Button>} />
        : rows == null ? <div className="p-4"><TableSkeleton rows={6} cols={5} /></div>
        : rows.length === 0 ? <EmptyState icon={Send} title="No template messages" message="Each template message is recorded here with its real outcome: queued, sent, delivered, read, failed or skipped (with the reason)." />
        : (
          <>
            <DataTable caption="WhatsApp template messages" columns={columns} rows={rows} rowKey={(d) => d.id} />
            <Pagination page={page} pageCount={Math.max(1, Math.ceil(total / PAGE_SIZE))} total={total} pageSize={PAGE_SIZE} onPage={setPage} />
          </>
        )}
    </Panel>
  );
}
