// Admin → Website → Banners: every banner across the site.
//
// Reordering: pick ONE placement and sort by display order, then drag rows
// (or use the arrow buttons — the keyboard / single-pointer alternative).
// The order is live immediately; content changes still need publishing.
import { useCallback, useEffect, useMemo, useState, type DragEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, Copy, Eye, Film, GripVertical, Image as ImageIcon, Monitor, Pencil, Plus, Smartphone, Tablet, Trash2 } from "lucide-react";
import { assetUrl } from "@/lib/asset-url";
import { bannersApi, type AdminBanner, type BannerList, type BannerPlacement } from "@/lib/api/banners";
import { formatStoreDateTime } from "@/lib/store-time";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/utils/cn";
import { Badge, Button, Dialog, PageHeader, SearchInput, Select, Toolbar } from "../../components/ui";
import { EmptyState, ErrorState, Panel } from "../../components/Panel";
import { TableSkeleton } from "../../components/DataTable";
import { BannerPreview } from "./BannerPreview";
import { PLACEMENT_ORDER, PLACEMENT_SHORT, STATE_META, draftOf, friendlyError } from "./banner-ui";

const STATES = ["", "live", "scheduled", "ready", "processing", "failed", "draft", "expired", "archived"] as const;

export default function BannerManager() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const placement = params.get("placement") ?? "";
  const state = params.get("state") ?? "";
  const mediaType = params.get("media") ?? "";
  const sort = params.get("sort") ?? "order";
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [data, setData] = useState<BannerList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<AdminBanner[]>([]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [preview, setPreview] = useState<AdminBanner | null>(null);
  const [toDelete, setToDelete] = useState<AdminBanner | null>(null);
  const [deleting, setDeleting] = useState(false);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true });
  };

  const load = useCallback(async () => {
    setError(null);
    try {
      const d = await bannersApi.list({ placement, state: state || undefined, mediaType, search: params.get("q") ?? "", sort });
      setData(d);
      setRows(d.items);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [placement, state, mediaType, sort, params]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const id = window.setTimeout(() => { if ((params.get("q") ?? "") !== search) setParam("q", search.trim()); }, 300);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // Rows still processing refresh on their own.
  const processing = rows.some((r) => r.state === "processing");
  useEffect(() => {
    if (!processing) return;
    const id = window.setTimeout(() => void load(), 4000);
    return () => window.clearTimeout(id);
  }, [processing, load]);

  const canReorder = Boolean(placement) && sort === "order" && !state && !mediaType && !(params.get("q") ?? "");

  const saveOrder = async (next: AdminBanner[]) => {
    const before = rows;
    setRows(next);
    try {
      await bannersApi.reorder(placement as BannerPlacement, next.map((r) => r.id));
      toast.success("Order saved", "It is live on the website now.");
    } catch (e) {
      setRows(before);
      toast.error("Order not saved", friendlyError(e));
    }
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= rows.length || from === to) return;
    const next = [...rows];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    void saveOrder(next);
  };
  const onDrop = (e: DragEvent, overId: string) => {
    e.preventDefault();
    if (!dragId || dragId === overId) return;
    move(rows.findIndex((r) => r.id === dragId), rows.findIndex((r) => r.id === overId));
    setDragId(null);
  };

  const duplicate = async (b: AdminBanner) => {
    try {
      const c = await bannersApi.duplicate(b.id);
      toast.success("Duplicated as a draft");
      navigate(`/admin/banners/${c.id}`);
    } catch (e) {
      toast.error("Could not duplicate", friendlyError(e));
    }
  };
  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await bannersApi.remove(toDelete.id);
      toast.success("Banner deleted");
      setToDelete(null);
      void load();
    } catch (e) {
      toast.error("Could not delete", friendlyError(e));
    } finally {
      setDeleting(false);
    }
  };

  const counts = useMemo(() => {
    const live = rows.filter((r) => r.state === "live").length;
    return `${rows.length} banner${rows.length === 1 ? "" : "s"} · ${live} live`;
  }, [rows]);

  return (
    <div>
      <PageHeader
        title="Banners"
        breadcrumb={[{ label: "Website" }, { label: "Banners" }]}
        subtitle="Images and videos across the website. Edits stay in draft until you publish; the live version keeps showing until then."
        actions={<Link to="/admin/banners/new"><Button variant="primary" icon={Plus}>New banner</Button></Link>}
      />

      <Toolbar className="mb-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Search name or heading" className="w-full sm:w-64" />
        <Select value={placement} onChange={(v) => setParam("placement", v)} aria-label="Placement">
          <option value="">All placements</option>
          {PLACEMENT_ORDER.map((p) => <option key={p} value={p}>{PLACEMENT_SHORT[p]}</option>)}
        </Select>
        <Select value={state} onChange={(v) => setParam("state", v)} aria-label="Status">
          {STATES.map((s) => <option key={s} value={s}>{s ? STATE_META[s].label : "All statuses"}</option>)}
        </Select>
        <Select value={mediaType} onChange={(v) => setParam("media", v)} aria-label="Media type">
          <option value="">Images and video</option>
          <option value="image">Images</option>
          <option value="video">Video</option>
        </Select>
        <Select value={sort} onChange={(v) => setParam("sort", v === "order" ? "" : v)} aria-label="Sort">
          <option value="order">Display order</option>
          <option value="updated">Last updated</option>
          <option value="name">Name</option>
          <option value="start">Start date</option>
          <option value="end">Expiry date</option>
        </Select>
      </Toolbar>

      <Panel bodyClassName="p-0">
        {error ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : !data ? (
          <div className="p-4"><TableSkeleton rows={5} cols={6} /></div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ImageIcon}
            title="No banners here yet"
            message="Until a banner is published, each spot on the website shows its built-in content."
            action={<Link to="/admin/banners/new"><Button variant="primary" icon={Plus}>New banner</Button></Link>}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b erp-border-soft px-4 py-2.5 text-xs erp-text-muted">
              <span>{counts}</span>
              <span>{canReorder ? "Drag rows, or use the arrows, to change the order." : "To reorder, choose one placement and sort by display order."}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-sm">
                <thead>
                  <tr className="border-b erp-border-soft text-left text-[11px] font-semibold uppercase tracking-wide erp-text-faint">
                    {canReorder && <th className="w-16 px-3 py-2"><span className="sr-only">Order</span></th>}
                    <th className="px-3 py-2">Banner</th>
                    <th className="px-3 py-2">Placement</th>
                    <th className="px-3 py-2">Media</th>
                    <th className="px-3 py-2 text-center">Order</th>
                    <th className="px-3 py-2">Devices</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Schedule</th>
                    <th className="px-3 py-2">Updated</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((b, i) => (
                    <Row
                      key={b.id}
                      b={b}
                      index={i}
                      last={i === rows.length - 1}
                      reorder={canReorder}
                      dragging={dragId === b.id}
                      onDragStart={() => setDragId(b.id)}
                      onDragEnd={() => setDragId(null)}
                      onDrop={(e) => onDrop(e, b.id)}
                      onMove={(d) => move(i, i + d)}
                      onPreview={() => setPreview(b)}
                      onDuplicate={() => void duplicate(b)}
                      onDelete={() => setToDelete(b)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>

      <Dialog open={!!preview} onClose={() => setPreview(null)} size="xl" title={preview ? `Preview — ${preview.name}` : ""} description={preview?.hasUnpublishedChanges ? "Showing the draft, which has changes that are not published yet." : "Showing the current draft."}>
        {preview && data && <BannerPreview draft={draftOf(preview)} assets={preview.assets} spec={data.specs[preview.placement]} />}
      </Dialog>

      <Dialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title={toDelete ? `Delete “${toDelete.name}”?` : ""}
        description="The banner and its version history are removed from the admin. This cannot be undone here."
        footer={<><Button onClick={() => setToDelete(null)}>Cancel</Button><Button variant="danger" loading={deleting} onClick={() => void confirmDelete()}>Delete</Button></>}
      />
    </div>
  );
}

function Row({
  b, index, last, reorder, dragging, onDragStart, onDragEnd, onDrop, onMove, onPreview, onDuplicate, onDelete,
}: {
  b: AdminBanner; index: number; last: boolean; reorder: boolean; dragging: boolean;
  onDragStart: () => void; onDragEnd: () => void; onDrop: (e: DragEvent) => void; onMove: (delta: number) => void;
  onPreview: () => void; onDuplicate: () => void; onDelete: () => void;
}) {
  const meta = STATE_META[b.state];
  const thumb = b.assets.desktop?.thumbUrl;
  const live = b.status === "published";
  return (
    <tr
      draggable={reorder}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; onDragStart(); }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => { if (reorder) e.preventDefault(); }}
      onDrop={onDrop}
      className={cn("border-b erp-border-soft last:border-0 align-middle", dragging && "opacity-40")}
    >
      {reorder && (
        <td className="px-2 py-2">
          <div className="flex items-center gap-0.5">
            <GripVertical className="h-4 w-4 cursor-grab erp-text-faint" aria-hidden />
            <div className="flex flex-col">
              <button type="button" disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move ${b.name} up`} className="flex h-6 w-6 items-center justify-center rounded erp-text-muted hover:erp-surface-2 disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" aria-hidden /></button>
              <button type="button" disabled={last} onClick={() => onMove(1)} aria-label={`Move ${b.name} down`} className="flex h-6 w-6 items-center justify-center rounded erp-text-muted hover:erp-surface-2 disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" aria-hidden /></button>
            </div>
          </div>
        </td>
      )}
      <td className="px-3 py-2">
        <div className="flex items-center gap-3">
          <div className="h-11 w-20 shrink-0 overflow-hidden rounded-md erp-surface-2">
            {thumb ? <img src={assetUrl(thumb)} alt="" loading="lazy" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center"><ImageIcon className="h-4 w-4 erp-text-faint" aria-hidden /></div>}
          </div>
          <div className="min-w-0">
            <Link to={`/admin/banners/${b.id}`} className="block max-w-[220px] truncate font-semibold erp-text hover:text-primary-600">{b.name}</Link>
            {b.heading && <p className="max-w-[220px] truncate text-xs erp-text-muted">{b.heading}</p>}
          </div>
        </div>
      </td>
      <td className="px-3 py-2 text-xs erp-text">{PLACEMENT_SHORT[b.placement]}</td>
      <td className="px-3 py-2">
        <span className="inline-flex items-center gap-1 text-xs erp-text-muted">{b.mediaType === "video" ? <Film className="h-3.5 w-3.5" aria-hidden /> : <ImageIcon className="h-3.5 w-3.5" aria-hidden />}{b.mediaType === "video" ? "Video" : "Image"}</span>
      </td>
      <td className="px-3 py-2 text-center text-xs tabular-nums erp-text">{b.displayOrder + 1}</td>
      <td className="px-3 py-2">
        <span className="inline-flex items-center gap-1" aria-label={`Desktop${b.devices.tablet ? ", tablet" : ""}${b.devices.mobile ? ", mobile" : ""}`}>
          <Monitor className={cn("h-3.5 w-3.5", b.devices.desktop ? "erp-text" : "erp-text-faint opacity-40")} aria-hidden />
          <Tablet className={cn("h-3.5 w-3.5", b.devices.tablet ? "erp-text" : "erp-text-faint opacity-40")} aria-hidden />
          <Smartphone className={cn("h-3.5 w-3.5", b.devices.mobile ? "erp-text" : "erp-text-faint opacity-40")} aria-hidden />
        </span>
      </td>
      <td className="px-3 py-2">
        <div className="flex flex-col items-start gap-1">
          <Badge tone={meta.tone} dot>{meta.label}</Badge>
          {b.hasUnpublishedChanges && <span className="text-[11px] text-amber-600 dark:text-amber-400">Unpublished changes</span>}
        </div>
      </td>
      <td className="px-3 py-2 text-xs erp-text-muted">
        <div>{b.startAt ? formatStoreDateTime(b.startAt) : "Immediately"}</div>
        <div>{b.endAt ? `until ${formatStoreDateTime(b.endAt)}` : "No expiry"}</div>
      </td>
      <td className="px-3 py-2 text-xs erp-text-muted">
        <div>{formatStoreDateTime(b.updatedAt)}</div>
        {b.updatedBy?.name && <div className="truncate">{b.updatedBy.name}</div>}
      </td>
      <td className="px-3 py-2">
        <div className="flex justify-end gap-0.5">
          <IconBtn label={`Preview ${b.name}`} icon={Eye} onClick={onPreview} />
          <Link to={`/admin/banners/${b.id}`} aria-label={`Edit ${b.name}`} className="flex h-9 w-9 items-center justify-center rounded-lg erp-text-muted hover:erp-surface-2 hover:erp-text"><Pencil className="h-4 w-4" aria-hidden /></Link>
          <IconBtn label={`Duplicate ${b.name}`} icon={Copy} onClick={onDuplicate} />
          <IconBtn label={live ? "Unpublish before deleting" : `Delete ${b.name}`} icon={Trash2} onClick={onDelete} disabled={live} />
        </div>
      </td>
    </tr>
  );
}

function IconBtn({ label, icon: Icon, onClick, disabled }: { label: string; icon: typeof Eye; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className="flex h-9 w-9 items-center justify-center rounded-lg erp-text-muted hover:erp-surface-2 hover:erp-text disabled:cursor-not-allowed disabled:opacity-30">
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );
}
