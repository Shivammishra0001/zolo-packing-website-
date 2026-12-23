// Template list for Admin → WhatsApp: registry templates grouped by module,
// with Meta's approval state per language, a preview, 30-day usage and the
// admin's on/off switch. Turning one on starts real sends (still limited to
// test numbers while test mode is on), so it asks for confirmation first.
import { useMemo, useState } from "react";
import { Eye, EyeOff, Power, PowerOff } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Badge, Button, Dialog, Select, Toolbar } from "../../components/ui";
import { EmptyState, Panel } from "../../components/Panel";
import { formatDateTime } from "../../format";
import { adminWhatsAppApi, type TemplatePreview, type TemplateState, type TemplateVersion } from "@/lib/api/admin-whatsapp";

type Tone = "neutral" | "primary" | "success" | "warning" | "danger" | "info";

const META_TONE: Record<string, Tone> = { APPROVED: "success", PENDING: "warning", REJECTED: "danger", PAUSED: "danger", DISABLED: "danger", NOT_SUBMITTED: "neutral" };
const META_LABEL: Record<string, string> = { APPROVED: "Approved", PENDING: "In review", REJECTED: "Rejected", PAUSED: "Paused", DISABLED: "Disabled", NOT_SUBMITTED: "Not submitted" };
const LANGUAGE_LABEL: Record<string, string> = { en: "English", hi: "Hindi" };

const FILTERS = [
  { value: "all", label: "All templates" },
  { value: "ready", label: "Ready (wired to an event)" },
  { value: "draft", label: "Drafts (module not built)" },
  { value: "approved", label: "Approved by Meta" },
  { value: "review", label: "In review at Meta" },
  { value: "rejected", label: "Rejected" },
];

const hasStatus = (t: TemplateState, status: string) => t.versions.some((v) => v.status === status);

function matches(t: TemplateState, filter: string): boolean {
  if (filter === "ready") return t.status === "READY";
  if (filter === "draft") return t.status === "DRAFT";
  if (filter === "approved") return hasStatus(t, "APPROVED");
  if (filter === "review") return hasStatus(t, "PENDING");
  if (filter === "rejected") return hasStatus(t, "REJECTED");
  return true;
}

/** Why the switch is unavailable, or null when the admin may turn it on. */
function cannotEnable(t: TemplateState): string | null {
  if (t.status === "DRAFT") return "Its module is not built yet, so nothing would ever send it.";
  if (!hasStatus(t, "APPROVED")) return "Meta has not approved any language version yet.";
  return null;
}

function usageLine(t: TemplateState, days: number): string {
  const u = t.usage;
  const parts = [
    u.SENT || u.DELIVERED || u.READ ? `${(u.SENT ?? 0) + (u.DELIVERED ?? 0) + (u.READ ?? 0)} sent` : null,
    u.READ ? `${u.READ} read` : null,
    u.FAILED ? `${u.FAILED} failed` : null,
    u.SKIPPED ? `${u.SKIPPED} skipped` : null,
    u.PENDING ? `${u.PENDING} queued` : null,
  ].filter(Boolean);
  return parts.length ? `Last ${days} days: ${parts.join(" · ")}` : `Not used in the last ${days} days`;
}

function Preview({ preview, language }: { preview: TemplatePreview; language: string }) {
  return (
    <div className="rounded-lg border erp-border-soft erp-surface-2 p-3 text-sm" lang={language}>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide erp-text-faint">{LANGUAGE_LABEL[language] ?? language}</p>
      {preview.header && <p className="mb-1 font-semibold erp-text">{preview.header}</p>}
      <p className="whitespace-pre-wrap erp-text">{preview.body}</p>
      {preview.footer && <p className="mt-2 text-xs erp-text-faint">{preview.footer}</p>}
      {preview.buttons.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Buttons">
          {preview.buttons.map((b) => <li key={b} className="rounded-md border erp-border px-2 py-1 text-xs erp-text-muted">{b}</li>)}
        </ul>
      )}
    </div>
  );
}

function VersionBadge({ v }: { v: TemplateVersion }) {
  return (
    <span className="inline-flex flex-col gap-0.5">
      <Badge tone={META_TONE[v.status] ?? "neutral"}>{v.language.toUpperCase()} · {META_LABEL[v.status] ?? v.status}</Badge>
      {v.rejectedReason && <span className="text-[11px] text-red-600 dark:text-red-400">{v.rejectedReason}</span>}
    </span>
  );
}

function TemplateRow({ t, days, onToggle }: { t: TemplateState; days: number; onToggle: (t: TemplateState) => void }) {
  const [open, setOpen] = useState(false);
  const blocked = cannotEnable(t);
  const synced = t.versions.map((v) => v.syncedAt).filter(Boolean).sort().pop();
  return (
    <li className="border-t erp-border-soft px-4 py-3 first:border-t-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold break-all erp-text">{t.name}</span>
            <Badge tone={t.category === "MARKETING" ? "primary" : "info"}>{t.category === "MARKETING" ? "Marketing" : "Utility"}</Badge>
            {t.status === "DRAFT" ? <Badge tone="neutral">Draft</Badge> : <Badge tone={t.enabled ? "success" : "neutral"} dot>{t.enabled ? "On" : "Off"}</Badge>}
          </div>
          <p className="mt-1 text-xs erp-text-muted">{t.event.key ? `Sent on ${t.event.key}` : t.event.where}</p>
          <div className="mt-2 flex flex-wrap gap-2">{t.versions.map((v) => <VersionBadge key={v.language} v={v} />)}</div>
          <p className="mt-2 text-xs erp-text-faint">{usageLine(t, days)}{synced ? ` · Meta status checked ${formatDateTime(synced)}` : ""}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="ghost" size="sm" icon={open ? EyeOff : Eye} onClick={() => setOpen((x) => !x)} aria-expanded={open}>
            {open ? "Hide" : "Preview"}
          </Button>
          {t.enabled ? (
            <Button size="sm" icon={PowerOff} onClick={() => onToggle(t)}>Turn off</Button>
          ) : (
            <Button size="sm" variant="primary" icon={Power} disabled={Boolean(blocked)} onClick={() => onToggle(t)} title={blocked ?? undefined}>Turn on</Button>
          )}
        </div>
      </div>
      {blocked && !t.enabled && <p className="mt-2 text-xs erp-text-faint">Can't turn on: {blocked}</p>}
      {open && <div className="mt-3 grid gap-3 md:grid-cols-2">{t.versions.map((v) => <Preview key={v.language} preview={v.preview} language={v.language} />)}</div>}
    </li>
  );
}

export function TemplatesPanel({ templates, days, testMode, onChanged }: { templates: TemplateState[]; days: number; testMode: boolean | null; onChanged: () => void }) {
  const toast = useToast();
  const [filter, setFilter] = useState("all");
  const [module, setModule] = useState("all");
  const [confirm, setConfirm] = useState<TemplateState | null>(null);
  const [busy, setBusy] = useState(false);

  const modules = useMemo(() => Array.from(new Map(templates.map((t) => [t.module, t.moduleLabel])).entries()), [templates]);
  const groups = useMemo(() => {
    const visible = templates.filter((t) => matches(t, filter) && (module === "all" || t.module === module));
    return modules.map(([key, label]) => ({ key, label, items: visible.filter((t) => t.module === key) })).filter((g) => g.items.length > 0);
  }, [templates, filter, module, modules]);

  const toggle = async (t: TemplateState, enabled: boolean) => {
    setBusy(true);
    try {
      await adminWhatsAppApi.setEnabled(t.name, enabled);
      toast.success(`${t.name} turned ${enabled ? "on" : "off"}`, enabled ? "It is sent the next time its event happens." : "No new messages will use it.");
      onChanged();
    } catch (e) {
      toast.error("Could not change the template", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  return (
    <>
      <Toolbar className="mb-4">
        <Select value={filter} onChange={setFilter} aria-label="Filter templates">
          {FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </Select>
        <Select value={module} onChange={setModule} aria-label="Filter by module">
          <option value="all">All modules</option>
          {modules.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select>
      </Toolbar>

      {groups.length === 0 ? (
        <Panel><EmptyState title="No templates match" message="Change the filters to see more templates." /></Panel>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <Panel key={g.key} title={<span className="flex items-center gap-2">{g.label} <Badge tone="neutral">{g.items.length}</Badge></span>} bodyClassName="p-0">
              <ul>{g.items.map((t) => <TemplateRow key={t.name} t={t} days={days} onToggle={(x) => (x.enabled ? toggle(x, false) : setConfirm(x))} />)}</ul>
            </Panel>
          ))}
        </div>
      )}

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={`Turn on ${confirm?.name ?? ""}?`}
        description="Customers will receive this message on WhatsApp whenever its event happens."
        footer={
          <>
            <Button onClick={() => setConfirm(null)}>Cancel</Button>
            <Button variant="primary" icon={Power} loading={busy} onClick={() => confirm && toggle(confirm, true)}>Turn on</Button>
          </>
        }
      >
        <ul className="list-disc space-y-1 pl-5 text-sm erp-text-muted">
          <li>Every message is checked against the live record before it is sent, and only goes to customers who have not turned WhatsApp off.</li>
          <li>Only Meta-approved language versions are used.</li>
          <li>
            {testMode === null
              ? "Test mode is checked again at send time."
              : testMode
                ? "Test mode is ON: only the approved test numbers will receive it."
                : "Test mode is OFF: every eligible customer will receive it."}
          </li>
        </ul>
      </Dialog>
    </>
  );
}
