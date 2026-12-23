// Consent at a glance for Admin → WhatsApp. Counts only: the page shows how
// far notifications can reach without listing anyone's number.
import { useCallback, useEffect, useState } from "react";
import { BellOff, Megaphone, Phone, ShieldCheck, Users } from "lucide-react";
import { Button } from "../../components/ui";
import { EmptyState, Panel } from "../../components/Panel";
import { MetricCard } from "../../components/MetricCard";
import { adminWhatsAppApi, type ConsentSummary } from "@/lib/api/admin-whatsapp";

const SOURCE_LABEL: Record<string, string> = {
  registration: "At registration",
  checkout: "At checkout",
  settings: "In account settings",
  whatsapp_stop: "Replied STOP",
  unknown: "Not recorded",
};

export function ConsentPanel() {
  const [data, setData] = useState<ConsentSummary | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null);
    adminWhatsAppApi.consent().then(setData).catch((e) => setErr(e instanceof Error ? e.message : "Could not load consent."));
  }, []);
  useEffect(load, [load]);

  if (err) return <Panel><EmptyState icon={ShieldCheck} title="Couldn't load consent" message={err} action={<Button onClick={load}>Retry</Button>} /></Panel>;
  if (!data) return <Panel><div className="p-6 text-center text-sm erp-text-muted">Loading…</div></Panel>;

  const sources = Object.entries(data.bySource).sort((a, b) => b[1] - a[1]);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <MetricCard label="Active customers" value={data.customers} icon={Users} />
        <MetricCard label="With a phone number" value={data.withPhone} icon={Phone} />
        <MetricCard label="Turned WhatsApp off" value={data.optedOut} icon={BellOff} tone={data.optedOut > 0 ? "warn" : "default"} />
        <MetricCard label="Opt-in recorded" value={data.consentRecorded} icon={ShieldCheck} />
        <MetricCard label="Offers opt-in" value={data.marketingOptIn} icon={Megaphone} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Where opt-ins were recorded">
          {sources.length === 0 ? (
            <p className="text-sm erp-text-muted">No opt-in has been recorded yet.</p>
          ) : (
            <dl className="divide-y erp-border-soft text-sm">
              {sources.map(([source, count]) => (
                <div key={source} className="flex items-center justify-between py-2">
                  <dt className="erp-text-muted">{SOURCE_LABEL[source] ?? source}</dt>
                  <dd className="font-semibold tabular-nums erp-text">{count}</dd>
                </div>
              ))}
            </dl>
          )}
        </Panel>
        <Panel title="Who receives what">
          <ul className="list-disc space-y-2 pl-5 text-sm erp-text-muted">
            <li>Order, payment, delivery and refund updates go to customers who have not turned WhatsApp off.</li>
            <li>Offers go only to customers who opted in to them.</li>
            <li>A customer who replies STOP is switched off for both at once.</li>
            <li>While test mode is on, only the approved test numbers receive anything.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
