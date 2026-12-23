// Admin → WhatsApp → AI agent: how the assistant is doing over a period —
// reply count and speed, safety-check replacements, hand-offs, tickets,
// corrections and the lead funnel. Satisfaction is not collected, so it is
// never shown as a number.
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle, BarChart3, Clock, Gauge, LifeBuoy, MessageSquareReply, MessagesSquare, PencilLine,
  ShieldAlert, Smile, UserRound, CalendarClock, ArrowRightLeft,
} from "lucide-react";
import { Button, Select } from "../../components/ui";
import { EmptyState, Panel } from "../../components/Panel";
import { MetricCard } from "../../components/MetricCard";
import { adminWhatsAppApi, LEAD_STAGES, LEAD_STAGE_LABEL, type AgentMetrics } from "@/lib/api/admin-whatsapp";
import { formatSeconds } from "./AgentShared";

const PERIODS = ["7", "30", "90"] as const;
const PERCENT = 100;

function Funnel({ metrics }: { metrics: AgentMetrics }) {
  const max = Math.max(1, ...LEAD_STAGES.map((s) => metrics.funnel[s] ?? 0));
  const { conversion } = metrics;
  return (
    <div>
      <ul className="space-y-2" aria-label="Lead funnel">
        {LEAD_STAGES.map((stage) => {
          const count = metrics.funnel[stage] ?? 0;
          return (
            <li key={stage} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_3rem]">
              <span className="truncate erp-text-muted" title={LEAD_STAGE_LABEL[stage]}>{LEAD_STAGE_LABEL[stage]}</span>
              <span className="h-2.5 overflow-hidden rounded-full erp-surface-2" aria-hidden>
                <span
                  className={`block h-full rounded-full ${stage === "CLOSED_LOST" ? "bg-dark-300 dark:bg-dark-600" : stage === "ORDER_CONFIRMED" ? "bg-emerald-500" : "bg-primary-500"}`}
                  style={{ width: `${(count / max) * PERCENT}%` }}
                />
              </span>
              <span className="text-right font-semibold tabular-nums erp-text">{count}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-sm erp-text-muted">
        Conversion:{" "}
        <span className="font-semibold erp-text">{conversion.rate == null ? "—" : `${(conversion.rate * PERCENT).toFixed(1)}%`}</span>
        {" "}({conversion.won} won of {conversion.leads} lead{conversion.leads === 1 ? "" : "s"})
      </p>
    </div>
  );
}

function Tiles({ m }: { m: AgentMetrics }) {
  const { replies, conversations } = m;
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
      <MetricCard label="Replies sent" value={replies.count} icon={MessageSquareReply} />
      <MetricCard label="Median response" value={formatSeconds(replies.p50Ms)} icon={Clock} />
      <MetricCard label="90th percentile" value={formatSeconds(replies.p90Ms)} icon={Gauge} detail="9 in 10 replies were faster" />
      <MetricCard label="Replaced by safety check" value={replies.guardReplaced} icon={ShieldAlert} tone={replies.guardReplaced > 0 ? "warn" : "default"} detail={`${replies.rewritten} more fixed by a rewrite`} />
      <MetricCard label="AI unavailable" value={replies.aiUnavailable} icon={AlertTriangle} tone={replies.aiUnavailable > 0 ? "danger" : "default"} detail="Customer got a holding reply" />
      <MetricCard label="Active conversations" value={conversations.active} icon={MessagesSquare} />
      <MetricCard label="Waiting for a person" value={conversations.waitingForPerson} icon={UserRound} tone={conversations.waitingForPerson > 0 ? "warn" : "default"} />
      <MetricCard label="Follow-ups due" value={conversations.followUpsDue} icon={CalendarClock} />
      <MetricCard label="Hand-offs" value={conversations.handoffs} icon={ArrowRightLeft} />
      <MetricCard label="Open tickets" value={m.tickets.open} icon={LifeBuoy} detail={`${m.tickets.resolved} resolved`} />
      <MetricCard label="Corrections pending" value={m.corrections.pending} icon={PencilLine} detail={`${m.corrections.approved} approved`} />
      <MetricCard label="Customer satisfaction" value={<span className="text-base font-semibold erp-text-muted">Not collected yet</span>} icon={Smile} />
    </div>
  );
}

export function AgentMetricsSection() {
  const [days, setDays] = useState<string>("30");
  const [metrics, setMetrics] = useState<AgentMetrics | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    setErr(null);
    adminWhatsAppApi.metrics(Number(days))
      .then(setMetrics)
      .catch((e) => setErr(e instanceof Error ? e.message : "Could not load the assistant's performance."));
  }, [days]);
  useEffect(load, [load]);

  const periodPicker = (
    <div className="flex items-center gap-2">
      <label htmlFor="agent-metrics-days" className="text-xs font-semibold erp-text-muted">Period</label>
      <Select id="agent-metrics-days" value={days} onChange={setDays}>
        {PERIODS.map((d) => <option key={d} value={d}>Last {d} days</option>)}
      </Select>
    </div>
  );

  if (err) {
    return (
      <Panel title="Performance" action={periodPicker}>
        <EmptyState icon={BarChart3} title="Couldn't load performance" message={err} action={<Button onClick={load}>Retry</Button>} />
      </Panel>
    );
  }

  return (
    <div className="space-y-4">
      <Panel title="Performance" action={periodPicker}>
        {!metrics ? <div className="p-6 text-center text-sm erp-text-muted">Loading…</div> : <Tiles m={metrics} />}
      </Panel>
      {metrics && (
        <Panel title="Lead funnel (current stage of every conversation)">
          <Funnel metrics={metrics} />
        </Panel>
      )}
    </div>
  );
}
