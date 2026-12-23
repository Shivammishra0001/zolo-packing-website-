// Admin → WhatsApp notifications: the approved message templates, their
// Meta review state, the message log and customer consent. "Check Meta
// status" only reads from Kapso/Meta; submitting templates stays a deliberate
// server-side step (scripts/sync-whatsapp-templates.mjs --submit).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bot, CheckCircle2, Clock, FileText, LifeBuoy, MessageCircle, MessagesSquare, RefreshCw, ShieldCheck, ShoppingBag, XCircle } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Button, PageHeader, Tabs, type TabItem } from "../../components/ui";
import { EmptyState, Panel } from "../../components/Panel";
import { MetricCard } from "../../components/MetricCard";
import { adminWhatsAppApi, type TemplateOverview, type WhatsAppChannelStatus } from "@/lib/api/admin-whatsapp";
import { TemplatesPanel } from "./TemplatesPanel";
import { DeliveriesPanel } from "./DeliveriesPanel";
import { ConsentPanel } from "./ConsentPanel";
import { SalesPanel } from "./SalesPanel";
import { ConversationsPanel } from "./ConversationsPanel";
import { AgentPanel } from "./AgentPanel";
import { TicketsPanel } from "./TicketsPanel";

const TABS: TabItem[] = [
  { key: "conversations", label: "Conversations", icon: MessagesSquare },
  { key: "agent", label: "AI agent", icon: Bot },
  { key: "support", label: "Support", icon: LifeBuoy },
  { key: "templates", label: "Templates", icon: FileText },
  { key: "messages", label: "Message log", icon: MessageCircle },
  { key: "consent", label: "Consent", icon: ShieldCheck },
  { key: "sales", label: "Sales", icon: ShoppingBag },
];

function TestModeNote({ status }: { status: WhatsAppChannelStatus | null }) {
  if (!status) return null;
  const tone = status.testMode
    ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
    : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200";
  return (
    <p className={`mb-4 rounded-lg border p-3 text-sm ${tone}`} role="status">
      {!status.providerConfigured
        ? "WhatsApp is not configured, so nothing is sent. Set it up in Settings → WhatsApp."
        : status.testMode
          ? `Test mode is on: messages go only to ${status.testNumbers.length} approved test number${status.testNumbers.length === 1 ? "" : "s"}. Change this in the WhatsApp assistant settings.`
          : "Test mode is off: turned-on templates go to every eligible customer."}
    </p>
  );
}

const SERVER_LABEL = { graphforge: "GraphForge GPU", local: "local Ollama" } as const;

/** Where the assistant's replies and photo analysis run, and whether that server answers. */
function AssistantModelNote({ ai }: { ai?: WhatsAppChannelStatus["ai"] }) {
  if (!ai) return null;
  const missing = [ai.chatModelInstalled === false && ai.chatModel, ai.embedModelInstalled === false && ai.embedModel].filter(Boolean);
  const healthy = ai.reachable && missing.length === 0;
  const tone = healthy
    ? "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-600/40 dark:bg-slate-500/10 dark:text-slate-200"
    : "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200";
  const where = `Assistant replies: ${SERVER_LABEL[ai.source]} (chat "${ai.chatModel}", search "${ai.embedModel}"). Waste photos: ${SERVER_LABEL[ai.vision.source]} ("${ai.vision.model}").`;
  const problem = !ai.reachable
    ? ` Not reachable: ${ai.error ?? "no response"}. Customers get a holding reply until it is back.`
    : missing.length ? ` The server does not serve ${missing.join(", ")}.` : "";
  return <p className={`mb-4 rounded-lg border p-3 text-sm ${tone}`} role="status">{where}{problem}</p>;
}

export default function WhatsAppNotifications() {
  const toast = useToast();
  const [tab, setTab] = useState("conversations");
  const [waiting, setWaiting] = useState<number | null>(null);
  const [openTickets, setOpenTickets] = useState<number | null>(null);
  const [overview, setOverview] = useState<TemplateOverview | null>(null);
  const [status, setStatus] = useState<WhatsAppChannelStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Chats waiting for a person, shown as the Conversations tab count.
  const loadWaiting = useCallback(() => {
    adminWhatsAppApi.conversations({ mode: "HUMAN" }).then((l) => setWaiting(l.total)).catch(() => setWaiting(null));
  }, []);
  // Tickets open or in progress, shown as the Support tab count.
  const loadOpenTickets = useCallback(() => {
    adminWhatsAppApi.tickets({ status: "OPEN" }).then((l) => setOpenTickets(l.open)).catch(() => setOpenTickets(null));
  }, []);
  const load = useCallback(() => {
    setErr(null);
    adminWhatsAppApi.templates().then(setOverview).catch((e) => setErr(e instanceof Error ? e.message : "Could not load templates."));
    adminWhatsAppApi.status().then(setStatus).catch(() => setStatus(null));
    loadWaiting();
    loadOpenTickets();
  }, [loadWaiting, loadOpenTickets]);
  const tabs = useMemo(() => TABS.map((t) => (
    t.key === "conversations" && waiting ? { ...t, count: waiting }
      : t.key === "support" && openTickets ? { ...t, count: openTickets }
      : t
  )), [waiting, openTickets]);
  useEffect(load, [load]);

  const sync = async () => {
    setSyncing(true);
    try {
      const r = await adminWhatsAppApi.sync();
      setOverview(r);
      toast.success("Meta status updated", `${r.versions} language versions checked.`);
    } catch (e) {
      toast.error("Could not check Meta status", e instanceof Error ? e.message : undefined);
    } finally {
      setSyncing(false);
    }
  };

  const counts = useMemo(() => {
    const versions = overview?.templates.flatMap((t) => t.versions) ?? [];
    return {
      approved: versions.filter((v) => v.status === "APPROVED").length,
      review: versions.filter((v) => v.status === "PENDING").length,
      rejected: versions.filter((v) => v.status === "REJECTED").length,
      on: overview?.templates.filter((t) => t.enabled).length ?? 0,
    };
  }, [overview]);

  return (
    <div className="shell-admin">
      <PageHeader
        breadcrumb={[{ label: "Home", to: "/admin" }, { label: "WhatsApp" }]}
        title="WhatsApp notifications"
        subtitle="Customer chats with the assistant, plus the Meta-approved templates for order, payment, recycling and seller updates: their review status, what was sent, and who agreed to receive it."
        actions={<Button icon={RefreshCw} loading={syncing} onClick={sync}>Check Meta status</Button>}
      />
      <TestModeNote status={status} />
      <AssistantModelNote ai={status?.ai} />

      {overview && (
        <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <MetricCard label="Approved versions" value={counts.approved} icon={CheckCircle2} />
          <MetricCard label="In review at Meta" value={counts.review} icon={Clock} />
          <MetricCard label="Rejected" value={counts.rejected} icon={XCircle} tone={counts.rejected > 0 ? "danger" : "default"} />
          <MetricCard label="Templates turned on" value={counts.on} icon={MessageCircle} />
        </div>
      )}

      <div className="mb-5"><Tabs tabs={tabs} active={tab} onChange={setTab} /></div>

      {tab === "conversations" && <ConversationsPanel onChanged={loadWaiting} />}
      {tab === "agent" && <AgentPanel />}
      {tab === "support" && <TicketsPanel onChanged={loadOpenTickets} />}

      {tab === "templates" && (
        err ? <Panel><EmptyState icon={FileText} title="Couldn't load templates" message={err} action={<Button onClick={load}>Retry</Button>} /></Panel>
          : !overview ? <Panel><div className="p-6 text-center text-sm erp-text-muted">Loading…</div></Panel>
          : <TemplatesPanel templates={overview.templates} days={overview.usageWindowDays} testMode={status?.testMode ?? null} onChanged={load} />
      )}
      {tab === "messages" && <DeliveriesPanel templateNames={overview?.templates.filter((t) => t.status === "READY").map((t) => t.name) ?? []} />}
      {tab === "consent" && <ConsentPanel />}
      {tab === "sales" && <SalesPanel />}
    </div>
  );
}
