// Admin → WhatsApp → Sales: what the assistant recommended, the quote and
// custom-packaging requests it raised (they live in the quotation module), and
// which recommendations were followed by an order. Phone numbers are masked.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FileText, PackageSearch, ShoppingBag, Sparkles, Store } from "lucide-react";
import { Badge, Button } from "../../components/ui";
import { EmptyState, Panel } from "../../components/Panel";
import { MetricCard } from "../../components/MetricCard";
import { adminWhatsAppApi, type SalesOverview } from "@/lib/api/admin-whatsapp";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const quoteLink = (rfqNumber: string) => `/admin/quotes/${encodeURIComponent(rfqNumber)}`;

function CatalogueNote({ catalogue }: { catalogue: SalesOverview["catalogue"] }) {
  return (
    <Panel title="WhatsApp catalogue">
      <div className="flex items-start gap-3 text-sm">
        <Badge tone={catalogue.native === "configured" ? "info" : "warning"}>
          {catalogue.native === "configured" ? "Catalogue id set" : "Not connected"}
        </Badge>
        <p className="erp-text-muted">{catalogue.note}</p>
      </div>
    </Panel>
  );
}

function LeadsTable({ leads }: { leads: SalesOverview["leads"] }) {
  if (!leads.length) return <p className="text-sm erp-text-muted">No quote or custom packaging request has come from WhatsApp yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="erp-text-muted">
          <tr><th className="py-2 pr-3 font-medium">Request</th><th className="py-2 pr-3 font-medium">Type</th><th className="py-2 pr-3 font-medium">Customer</th><th className="py-2 pr-3 font-medium">Items</th><th className="py-2 font-medium">Raised</th></tr>
        </thead>
        <tbody className="divide-y erp-border-soft">
          {leads.map((l) => (
            <tr key={l.id}>
              <td className="py-2 pr-3"><Link className="font-semibold text-primary-600 hover:underline" to={quoteLink(l.rfqNumber)}>{l.rfqNumber}</Link></td>
              <td className="py-2 pr-3"><Badge tone={l.kind === "custom" ? "info" : "primary"}>{l.kind === "custom" ? "Custom / sourcing" : "Bulk quote"}</Badge></td>
              <td className="py-2 pr-3 erp-text">{l.customer || "—"}</td>
              <td className="max-w-72 py-2 pr-3 erp-text-muted">
                <span className="block truncate">{l.items.map((i) => `${i.productName} × ${i.quantity} ${i.unit}`).join(", ")}</span>
              </td>
              <td className="whitespace-nowrap py-2 erp-text-muted">{when(l.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RecommendationLog({ log }: { log: SalesOverview["log"] }) {
  if (!log.length) return <p className="text-sm erp-text-muted">The assistant has not recommended any products yet.</p>;
  return (
    <ul className="divide-y erp-border-soft">
      {log.map((r) => (
        <li key={r.id} className="py-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold erp-text">{r.customer.name || r.customer.phone}</span>
            <span className="erp-text-faint">{r.customer.phone}</span>
            <span className="erp-text-faint">· {when(r.at)}</span>
            {r.delivery !== "sent" && r.delivery !== "delivered" && r.delivery !== "read" && <Badge tone="warning">{r.delivery}</Badge>}
            {r.lead && <Link to={quoteLink(r.lead.rfqNumber)}><Badge tone="primary">{r.lead.rfqNumber}</Badge></Link>}
            {r.order && <Badge tone="success">Ordered · {r.order}</Badge>}
          </div>
          <p className="mt-1 line-clamp-2 erp-text-muted">“{r.requirement}”</p>
          <p className="mt-1 erp-text">
            {r.products.length ? r.products.map((p) => p.name).join(" · ") : <span className="erp-text-faint">No catalogue match — custom quote offered</span>}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function SalesPanel() {
  const [data, setData] = useState<SalesOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null);
    adminWhatsAppApi.sales().then(setData).catch((e) => setErr(e instanceof Error ? e.message : "Could not load WhatsApp sales."));
  }, []);
  useEffect(load, [load]);

  if (err) return <Panel><EmptyState icon={PackageSearch} title="Couldn't load WhatsApp sales" message={err} action={<Button onClick={load}>Retry</Button>} /></Panel>;
  if (!data) return <Panel><div className="p-6 text-center text-sm erp-text-muted">Loading…</div></Panel>;

  const { totals } = data;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard label={`Recommendations (${data.days} days)`} value={totals.recommendations} icon={Sparkles} detail="Latest 50 at most" />
        <MetricCard label="Bulk quote requests" value={totals.quoteRequests} icon={FileText} to="/admin/quotes" />
        <MetricCard label="Custom / sourcing leads" value={totals.customLeads} icon={Store} to="/admin/quotes" />
        <MetricCard label="Followed by an order" value={totals.ordersAfterRecommendation} icon={ShoppingBag} detail="Same customer, recommended product" />
      </div>
      <CatalogueNote catalogue={data.catalogue} />
      <Panel title="Requests raised on WhatsApp" action={<Button variant="secondary" onClick={load}>Refresh</Button>}>
        <LeadsTable leads={data.leads} />
      </Panel>
      <Panel title="Recommendation log">
        <RecommendationLog log={data.log} />
      </Panel>
    </div>
  );
}
