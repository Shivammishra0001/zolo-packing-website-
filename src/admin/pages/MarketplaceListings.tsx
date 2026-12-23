import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { BadgeCheck, ExternalLink, Eye, EyeOff, ImagePlus, Plus, Store, Trash2 } from "lucide-react";
import { Badge, Button, Dialog, PageHeader, Select, Tabs } from "../components/ui";
import { EmptyState, ErrorState, ListSkeleton, Panel } from "../components/Panel";
import { useToast } from "@/components/ui/Toast";
import { describeApiError } from "@/lib/api/client";
import { assetUrl } from "@/lib/asset-url";
import { INDIAN_STATES } from "@/lib/auth/constants";
import { relativeTime } from "../format";
import { adminListingsApi, type AdminListing, type EligibleApplication, type ListingStatus } from "@/lib/api/marketplace";
import { CATEGORY_LABEL } from "../../components/marketplace/content";
import { priceFromMinor } from "../../components/marketplace/shared";

/* =========================================================
   ADMIN — MARKETPLACE LISTINGS (/admin/marketplace)
   The public "Discover Emerging Businesses" directory is fed ONLY from here.
   - A listing can be created only from an application whose owner ticked
     "list my business" (consent). The server enforces it; this page just
     shows the eligible ones.
   - Publishing needs consent still in place and at least one active product.
   - Verified means a Zolo coordinator has checked the business; it is shown
     to the public as a badge, so only tick it after a real check.
   Every action is audit-logged server-side (marketplace.* events).
   ========================================================= */

const STATUS_TONE: Record<ListingStatus, "success" | "warning" | "neutral"> = { PUBLISHED: "success", DRAFT: "warning", HIDDEN: "neutral" };
const STATUS_LABEL: Record<ListingStatus, string> = { PUBLISHED: "Published", DRAFT: "Draft", HIDDEN: "Hidden" };
const MAX_IMAGE = 10 * 1024 * 1024;

const readBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("Could not read the image"));
    r.readAsDataURL(file);
  });

export default function MarketplaceListings() {
  const toast = useToast();
  const [tab, setTab] = useState("all");
  const [data, setData] = useState<{ businesses: AdminListing[]; eligibleApplications: EligibleApplication[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await adminListingsApi.list(tab)); }
    catch (e) { setError(describeApiError(e).message); }
  }, [tab]);
  useEffect(() => { void load(); }, [load]);

  /** Replace one listing in place after any action returns its new state. */
  const replace = (b: AdminListing) =>
    setData((d) => d && { ...d, businesses: d.businesses.some((x) => x.id === b.id) ? d.businesses.map((x) => (x.id === b.id ? b : x)) : [b, ...d.businesses] });

  const create = async (a: EligibleApplication) => {
    setCreating(a.id);
    try {
      const b = await adminListingsApi.create(a.id);
      setData((d) => d && { businesses: [b, ...d.businesses], eligibleApplications: d.eligibleApplications.filter((x) => x.id !== a.id) });
      toast.success("Draft listing created", "Add product photos, then publish it.");
      setOpenId(b.id);
    } catch (e) {
      toast.error("Could not create the listing", describeApiError(e).message);
    } finally { setCreating(null); }
  };

  const open = data?.businesses.find((b) => b.id === openId) ?? null;

  return (
    <div>
      <PageHeader
        title="Marketplace listings"
        subtitle="Businesses shown in “Discover Emerging Businesses” on /marketplace. Only applicants who agreed to be listed can appear."
        breadcrumb={[{ label: "Dashboard", to: "/admin" }, { label: "Marketplace" }]}
        actions={<a href="/marketplace#discover" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary-600 hover:underline"><ExternalLink className="h-4 w-4" aria-hidden /> View public directory</a>}
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel title="Listings" bodyClassName="p-0">
          <Tabs
            className="px-4"
            active={tab}
            onChange={setTab}
            tabs={[{ key: "all", label: "All" }, { key: "PUBLISHED", label: "Published" }, { key: "DRAFT", label: "Draft" }, { key: "HIDDEN", label: "Hidden" }]}
          />
          {error ? <ErrorState message={error} onRetry={load} /> : !data ? <div className="p-4"><ListSkeleton /></div> : data.businesses.length === 0 ? (
            <EmptyState icon={Store} title="No listings here" message={tab === "all" ? "Create one from an application that agreed to be listed." : "Nothing with this status."} />
          ) : (
            <ul className="divide-y erp-border">
              {data.businesses.map((b) => {
                const active = b.products.filter((p) => p.isActive).length;
                return (
                  <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-bold erp-text">
                        {b.name}
                        <Badge tone={STATUS_TONE[b.status]} dot>{STATUS_LABEL[b.status]}</Badge>
                        {b.verified && <Badge tone="info">Verified</Badge>}
                        {b.womenLed && <Badge tone="primary">Women-led</Badge>}
                        {!b.consent && <Badge tone="danger">Consent withdrawn</Badge>}
                      </p>
                      <p className="mt-0.5 text-xs erp-text-muted">
                        {CATEGORY_LABEL[b.category] ?? b.category} · {b.city}, {b.state} · {active} active product{active === 1 ? "" : "s"}
                        {b.application && <> · {b.application.applicationNumber}</>} · updated {relativeTime(b.updatedAt)}
                      </p>
                    </div>
                    <Button size="sm" onClick={() => setOpenId(b.id)}>Manage</Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title={`Ready to list${data ? ` (${data.eligibleApplications.length})` : ""}`}>
          <p className="mb-3 text-xs erp-text-muted">Applications whose owner agreed to be listed and that have no listing yet.</p>
          {!data ? <ListSkeleton rows={2} /> : data.eligibleApplications.length === 0 ? (
            <p className="text-sm erp-text-muted">None waiting. Applicants opt in on the application form or from their tracking page.</p>
          ) : (
            <ul className="space-y-2.5">
              {data.eligibleApplications.map((a) => (
                <li key={a.id} className="rounded-lg border erp-border p-3">
                  <p className="text-sm font-bold erp-text">{a.businessName || <span className="erp-text-muted">No business name yet</span>}</p>
                  <p className="mt-0.5 text-xs erp-text-muted">{a.applicationNumber} · {a.fullName} · {a.cityOrVillage}, {a.state}{a.womenLed ? " · women-led" : ""}</p>
                  {!a.businessName && <p className="mt-1 text-xs text-amber-700">Add a business name after creating the listing.</p>}
                  <Button size="sm" variant="primary" icon={Plus} className="mt-2" loading={creating === a.id} onClick={() => void create(a)}>Create draft listing</Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {open && <ManageDialog listing={open} onClose={() => setOpenId(null)} onChange={replace} />}
    </div>
  );
}

function ManageDialog({ listing: b, onClose, onChange }: { listing: AdminListing; onClose: () => void; onChange: (b: AdminListing) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [details, setDetails] = useState({ name: b.name, category: b.category, city: b.city, state: b.state, description: b.description ?? "" });
  const [prod, setProd] = useState({ name: "", description: "", price: "" });
  const [file, setFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const run = async (key: string, fn: () => Promise<AdminListing>, ok: string) => {
    setBusy(key);
    try { onChange(await fn()); toast.success(ok); return true; }
    catch (e) { toast.error("That didn't work", describeApiError(e).message); return false; }
    finally { setBusy(null); }
  };

  const saveDetails = (ev: FormEvent) => {
    ev.preventDefault();
    void run("details", () => adminListingsApi.update(b.id, { ...details, description: details.description.trim() || null }), "Details saved");
  };

  const addProduct = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!file) { toast.error("Choose a product photo"); return; }
    if (file.size > MAX_IMAGE) { toast.error("Image is larger than 10 MB"); return; }
    const rupees = prod.price.trim();
    if (rupees && !/^\d+(\.\d{1,2})?$/.test(rupees)) { toast.error("Price must be a number like 450 or 450.50"); return; }
    const added = await run("product", async () => adminListingsApi.addProduct(b.id, {
      name: prod.name.trim(), description: prod.description.trim() || null,
      // Rupees → paise without floating-point drift.
      priceMinor: rupees ? Number(rupees.split(".")[0]) * 100 + Number((rupees.split(".")[1] ?? "").padEnd(2, "0")) : null,
      fileName: file.name, mime: file.type, dataBase64: await readBase64(file),
    }), "Product added");
    if (added) { setProd({ name: "", description: "", price: "" }); setFile(null); if (fileRef.current) fileRef.current.value = ""; }
  };

  const activeCount = b.products.filter((p) => p.isActive).length;
  const field = "erp-input w-full";

  return (
    <Dialog
      open onClose={onClose} size="lg"
      title={<span className="flex flex-wrap items-center gap-2">{b.name} <Badge tone={STATUS_TONE[b.status]} dot>{STATUS_LABEL[b.status]}</Badge></span>}
      description={b.application ? `From application ${b.application.applicationNumber} (${b.application.applicantName}, ${b.application.status.toLowerCase().replace(/_/g, " ")}). The applicant's name and contact details are never shown publicly.` : undefined}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={BadgeCheck} loading={busy === "verify"} onClick={() => void run("verify", () => adminListingsApi.verify(b.id, !b.verified), b.verified ? "Verified badge removed" : "Marked as verified")}>
              {b.verified ? "Remove verified badge" : "Mark verified"}
            </Button>
            {b.status === "PUBLISHED" && <a href={`/marketplace/business/${b.slug}`} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 px-2 text-xs font-semibold text-primary-600 hover:underline"><ExternalLink className="h-3.5 w-3.5" aria-hidden /> View store</a>}
          </div>
          <div className="flex flex-wrap gap-2">
            {b.status !== "HIDDEN" && b.status !== "DRAFT" && <Button size="sm" icon={EyeOff} loading={busy === "HIDDEN"} onClick={() => void run("HIDDEN", () => adminListingsApi.setStatus(b.id, "HIDDEN"), "Listing hidden")}>Hide</Button>}
            {b.status !== "PUBLISHED" && (
              <Button size="sm" variant="primary" icon={Eye} loading={busy === "PUBLISHED"} disabled={!b.consent || activeCount === 0}
                title={!b.consent ? "The owner has withdrawn consent" : activeCount === 0 ? "Add at least one active product first" : undefined}
                onClick={() => void run("PUBLISHED", () => adminListingsApi.setStatus(b.id, "PUBLISHED"), "Listing published")}>
                Publish
              </Button>
            )}
          </div>
        </div>
      }
    >
      {!b.consent && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">The owner withdrew consent to be listed. The listing was hidden automatically and cannot be published.</p>}
      {b.status !== "PUBLISHED" && b.consent && activeCount === 0 && <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">Add at least one product photo before publishing.</p>}

      <form onSubmit={saveDetails} className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold erp-text-muted sm:col-span-2">Business name
          <input className={`${field} mt-1`} value={details.name} maxLength={120} required onChange={(e) => setDetails({ ...details, name: e.target.value })} />
        </label>
        <label className="text-xs font-semibold erp-text-muted" htmlFor="ml-cat">Category
          <Select id="ml-cat" className="mt-1 w-full" value={details.category} onChange={(v) => setDetails({ ...details, category: v })}>
            {Object.entries(CATEGORY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </label>
        <label className="text-xs font-semibold erp-text-muted" htmlFor="ml-state">State
          <Select id="ml-state" className="mt-1 w-full" value={details.state} onChange={(v) => setDetails({ ...details, state: v })}>
            {!INDIAN_STATES.includes(details.state as (typeof INDIAN_STATES)[number]) && <option value={details.state}>{details.state}</option>}
            {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </label>
        <label className="text-xs font-semibold erp-text-muted">City or village
          <input className={`${field} mt-1`} value={details.city} maxLength={80} required onChange={(e) => setDetails({ ...details, city: e.target.value })} />
        </label>
        <label className="text-xs font-semibold erp-text-muted sm:col-span-2">Public description <span className="font-normal">(what they make — no personal details)</span>
          <textarea className={`${field} mt-1`} rows={3} maxLength={600} value={details.description} onChange={(e) => setDetails({ ...details, description: e.target.value })} />
        </label>
        <div className="sm:col-span-2"><Button size="sm" type="submit" loading={busy === "details"}>Save details</Button></div>
      </form>

      <h3 className="mt-6 text-sm font-bold erp-text">Products ({b.products.length})</h3>
      {b.products.length === 0 ? <p className="mt-2 text-sm erp-text-muted">No products yet.</p> : (
        <ul className="mt-2 divide-y erp-border rounded-lg border erp-border">
          {b.products.map((p) => (
            <li key={p.id} className="flex items-center gap-3 p-2.5">
              <img src={assetUrl(p.imageUrl)} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold erp-text">{p.name} {!p.isActive && <Badge>Inactive</Badge>}</p>
                <p className="text-xs erp-text-muted">{p.priceMinor != null ? priceFromMinor(p.priceMinor) : "Price on enquiry"}</p>
              </div>
              <Button size="sm" variant="ghost" loading={busy === `t-${p.id}`} onClick={() => void run(`t-${p.id}`, () => adminListingsApi.updateProduct(p.id, { isActive: !p.isActive }), p.isActive ? "Product hidden" : "Product shown")}>
                {p.isActive ? "Deactivate" : "Activate"}
              </Button>
              <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Delete ${p.name}`} loading={busy === `d-${p.id}`}
                onClick={() => { if (window.confirm(`Delete “${p.name}” and its photo? This cannot be undone.`)) void run(`d-${p.id}`, () => adminListingsApi.deleteProduct(p.id), "Product deleted"); }} />
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={(e) => void addProduct(e)} className="mt-4 grid gap-3 rounded-lg border border-dashed erp-border p-3 sm:grid-cols-2">
        <p className="text-xs font-bold uppercase tracking-wide erp-text-muted sm:col-span-2">Add a product</p>
        <label className="text-xs font-semibold erp-text-muted">Name
          <input className={`${field} mt-1`} value={prod.name} maxLength={120} required minLength={2} onChange={(e) => setProd({ ...prod, name: e.target.value })} />
        </label>
        <label className="text-xs font-semibold erp-text-muted">Price in ₹ <span className="font-normal">(optional — blank shows “Price on enquiry”)</span>
          <input className={`${field} mt-1`} inputMode="decimal" value={prod.price} onChange={(e) => setProd({ ...prod, price: e.target.value })} placeholder="e.g. 450" />
        </label>
        <label className="text-xs font-semibold erp-text-muted sm:col-span-2">Short description <span className="font-normal">(optional)</span>
          <input className={`${field} mt-1`} value={prod.description} maxLength={400} onChange={(e) => setProd({ ...prod, description: e.target.value })} />
        </label>
        <label className="text-xs font-semibold erp-text-muted sm:col-span-2">Photo (JPG, PNG or WebP, up to 10 MB) — use the business's own photo
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" required className="mt-1 block w-full text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <div className="sm:col-span-2"><Button size="sm" type="submit" icon={ImagePlus} loading={busy === "product"} disabled={b.products.length >= 24}>Add product</Button></div>
      </form>
    </Dialog>
  );
}
