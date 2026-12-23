// Admin → Website → Banners → create / edit one banner.
//
// The form edits a DRAFT. Visitors keep seeing the published version until
// "Publish" (or "Publish changes"); publishing is refused while media is still
// processing, so a half-ready replacement can never go live.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Archive, ArchiveRestore, Copy, EyeOff, Rocket, Save, Trash2 } from "lucide-react";
import {
  bannersApi, type AdminBannerDetail, type BannerDevice, type BannerDraft, type BannerLimits, type BannerPlacement,
  type MediaAssetView, type PlacementSpec,
} from "@/lib/api/banners";
import { fromStoreInput, STORE_TIME_ZONE_LABEL, toStoreInput } from "@/lib/store-time";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/utils/cn";
import { Badge, Button, Dialog, PageHeader, Select } from "../../components/ui";
import { ErrorState, Panel, Skeleton } from "../../components/Panel";
import { hydrateCategories, useCategories } from "../../categories-store";
import { AREA, FIELD, FIELD_ERR, Field, errorsFrom, type FormErrors } from "../marketing/shared";
import { BannerPreview } from "./BannerPreview";
import { BannerVersions } from "./BannerVersions";
import { MediaField } from "./MediaField";
import { DEVICES, EMPTY_DRAFT, PLACEMENT_ORDER, STATE_META, draftOf, friendlyError, recText } from "./banner-ui";

type Slot = BannerDevice | "poster";
type Assets = Record<Slot, MediaAssetView | null>;
const NO_ASSETS: Assets = { desktop: null, tablet: null, mobile: null, poster: null };
type Meta = { specs: Record<BannerPlacement, PlacementSpec>; limits: BannerLimits; videoProcessing: boolean };
type Confirm = null | { title: string; body: string; label: string; danger?: boolean; run: () => Promise<void> };

const ALIGNS = ["left", "center", "right"] as const;

export default function BannerEditor() {
  const { id: routeId } = useParams();
  const isNew = !routeId || routeId === "new";
  const navigate = useNavigate();
  const toast = useToast();
  const categories = useCategories();

  const [meta, setMeta] = useState<Meta | null>(null);
  const [detail, setDetail] = useState<AdminBannerDetail | null>(null);
  const [draft, setDraft] = useState<BannerDraft>(EMPTY_DRAFT);
  const [assets, setAssets] = useState<Assets>(NO_ASSETS);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);

  const adopt = useCallback((d: AdminBannerDetail) => {
    setDetail(d);
    setDraft(draftOf(d));
    setAssets({ ...NO_ASSETS, ...d.assets });
    setDirty(false);
    setErrors({});
  }, []);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [m, d] = await Promise.all([bannersApi.specs(), isNew ? Promise.resolve(null) : bannersApi.get(routeId!)]);
      setMeta(m);
      if (d) adopt(d);
    } catch (e) {
      setLoadError(friendlyError(e));
    }
  }, [adopt, isNew, routeId]);

  useEffect(() => { void load(); void hydrateCategories(); }, [load]);

  // Unsaved changes survive an accidental tab close only if the browser asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const spec = meta?.specs[draft.placement];
  const set = <K extends keyof BannerDraft>(k: K, v: BannerDraft[K]) => { setDraft((d) => ({ ...d, [k]: v })); setDirty(true); };

  const setAsset = useCallback((slot: Slot, a: MediaAssetView | null) => {
    setAssets((s) => ({ ...s, [slot]: a }));
    setDraft((d) => {
      const key = `${slot}AssetId` as const;
      if (d[key] === (a?.id ?? null)) return d;
      setDirty(true);
      return { ...d, [key]: a?.id ?? null };
    });
  }, []);

  // Stable per-slot handlers, so a MediaField's processing poll is not reset on every keystroke.
  const onSlot = useMemo(() => ({
    desktop: (a: MediaAssetView | null) => setAsset("desktop", a),
    tablet: (a: MediaAssetView | null) => setAsset("tablet", a),
    mobile: (a: MediaAssetView | null) => setAsset("mobile", a),
    poster: (a: MediaAssetView | null) => setAsset("poster", a),
  }), [setAsset]);

  // Files are validated for one placement's shape: changing it, or the media
  // type, means uploading again (the server enforces the same rule).
  const changePlacement = (p: BannerPlacement) => {
    const hadMedia = Object.values(assets).some(Boolean);
    setDraft((d) => ({
      ...d, placement: p, categoryId: p === "category" ? d.categoryId : null,
      mediaType: meta?.specs[p].video ? d.mediaType : "image",
      desktopAssetId: null, tabletAssetId: null, mobileAssetId: null, posterAssetId: null,
    }));
    setAssets(NO_ASSETS);
    setDirty(true);
    if (hadMedia) toast.info("Upload the media again", "Each placement has its own image size, so the files were cleared.");
  };
  const changeMediaType = (t: "image" | "video") => {
    setDraft((d) => ({ ...d, mediaType: t, desktopAssetId: null, tabletAssetId: null, mobileAssetId: null, posterAssetId: null }));
    setAssets(NO_ASSETS);
    setDirty(true);
  };

  const anyProcessing = Object.values(assets).some((a) => a && (a.status === "queued" || a.status === "processing"));
  const anyFailed = Object.values(assets).some((a) => a?.status === "failed");

  async function save(): Promise<string | null> {
    if (!draft.name.trim()) { setErrors({ name: "Give the banner a name." }); return null; }
    setBusy("save");
    try {
      const saved = isNew ? await bannersApi.create(draft) : await bannersApi.update(routeId!, draft);
      adopt(saved);
      if (isNew) navigate(`/admin/banners/${saved.id}`, { replace: true });
      return saved.id;
    } catch (e) {
      setErrors(errorsFrom(e, "Could not save the banner."));
      toast.error("Not saved", friendlyError(e));
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function act(name: string, fn: (id: string) => Promise<AdminBannerDetail>, done: string) {
    const id = dirty || isNew ? await save() : routeId!;
    if (!id) return;
    setBusy(name);
    try {
      adopt(await fn(id));
      toast.success(done);
    } catch (e) {
      toast.error("Could not complete that", friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  const scheduled = Boolean(draft.startAt && Date.parse(draft.startAt) > Date.now());
  const published = detail?.status === "published";
  const upToDate = published && !dirty && !detail?.hasUnpublishedChanges;
  const publishLabel = upToDate ? "Published" : published ? "Publish changes" : scheduled ? "Schedule" : "Publish now";
  const publishBlocked = anyProcessing ? "Media is still processing — publishing unlocks when it is ready. The live version stays up meanwhile."
    : anyFailed ? "A file failed to process. Replace it before publishing."
    : !assets.desktop ? "Add the desktop file first." : null;

  const title = useMemo(() => (isNew ? "New banner" : detail?.name || "Banner"), [detail?.name, isNew]);

  if (loadError) return <ErrorState message={loadError} onRetry={() => void load()} />;
  if (!meta || !spec || (!isNew && !detail)) return <div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-96 w-full" /></div>;

  const state = detail ? STATE_META[detail.state] : STATE_META.draft;
  const deviceHint = (d: BannerDevice) => `${recText(spec, d)}.${d !== "desktop" ? ` Optional — without it the ${d === "mobile" ? "tablet or desktop" : "desktop"} file is used.` : ""}`;

  return (
    <div>
      <PageHeader
        title={title}
        breadcrumb={[{ label: "Website" }, { label: "Banners", to: "/admin/banners" }, { label: title }]}
        subtitle={spec.label}
        actions={
          <>
            <Badge tone={state.tone} dot>{state.label}</Badge>
            {detail?.hasUnpublishedChanges && <Badge tone="warning">Unpublished changes</Badge>}
            {dirty && <Badge tone="info">Unsaved</Badge>}
          </>
        }
      />

      {errors.form && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">{errors.form}</p>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,440px)]">
        <div className="min-w-0 space-y-5">
          <Panel title="Details">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" required hint="Internal — visitors never see it." error={errors.name}>
                <input value={draft.name} onChange={(e) => set("name", e.target.value)} maxLength={120} className={cn(FIELD, errors.name && FIELD_ERR)} placeholder="Diwali gift boxes — hero" />
              </Field>
              <Field label="Placement" required hint={spec.multi ? `Rotates with up to ${spec.maxLive} live banners.` : "The first live banner by display order shows."}>
                <Select value={draft.placement} onChange={(v) => changePlacement(v as BannerPlacement)} className="w-full" aria-label="Placement">
                  {PLACEMENT_ORDER.map((p) => <option key={p} value={p}>{meta.specs[p].label}</option>)}
                </Select>
              </Field>
              {draft.placement === "category" && (
                <Field label="Category" hint="A category's own banner wins over the all-categories one." error={errors.categoryId}>
                  <Select value={draft.categoryId ?? ""} onChange={(v) => set("categoryId", v || null)} className="w-full" aria-label="Category">
                    <option value="">All category pages</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.parentId ? `— ${c.name}` : c.name}</option>)}
                  </Select>
                </Field>
              )}
            </div>
          </Panel>

          <Panel title="Media">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Media type">
                {(["image", "video"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={t === "video" && (!spec.video || !meta.videoProcessing)}
                    onClick={() => draft.mediaType !== t && changeMediaType(t)}
                    aria-pressed={draft.mediaType === t}
                    className={cn("min-h-9 rounded-lg border px-3 text-xs font-semibold capitalize disabled:cursor-not-allowed disabled:opacity-50", draft.mediaType === t ? "border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-primary-300" : "erp-border erp-text-muted hover:erp-surface-2")}
                  >
                    {t}
                  </button>
                ))}
                {!spec.video && <span className="text-[11px] erp-text-muted">This placement takes images only.</span>}
                {spec.video && !meta.videoProcessing && <span className="text-[11px] erp-text-muted">Video processing is not available on this server.</span>}
              </div>
              {DEVICES.map((d) => (
                <MediaField
                  key={`${draft.placement}-${draft.mediaType}-${d}`}
                  label={`${d[0].toUpperCase()}${d.slice(1)} ${draft.mediaType}`}
                  hint={deviceHint(d)}
                  required={d === "desktop"}
                  kind={draft.mediaType}
                  purpose={`${draft.placement}:${d}`}
                  limits={meta.limits}
                  asset={assets[d]}
                  onChange={onSlot[d]}
                />
              ))}
              {draft.mediaType === "video" && (
                <MediaField
                  key={`${draft.placement}-poster`}
                  label="Poster image"
                  hint="Optional — a frame is taken from the video automatically. Shown before the video plays, under reduced motion and on data saver."
                  kind="image"
                  purpose={`${draft.placement}:poster`}
                  limits={meta.limits}
                  asset={assets.poster}
                  onChange={onSlot.poster}
                />
              )}
              <Field
                label="Alt text"
                required={draft.mediaType === "image" && !draft.heading}
                hint="Describes the image for screen readers. Leave empty only if the heading already says it."
                error={errors.altText}
              >
                <input value={draft.altText ?? ""} onChange={(e) => set("altText", e.target.value || null)} maxLength={200} className={cn(FIELD, errors.altText && FIELD_ERR)} placeholder="Kraft mailer boxes stacked on a workbench" />
              </Field>
            </div>
          </Panel>

          {spec.text && (
            <Panel title="Text and button">
              <p className="mb-4 text-xs erp-text-muted">All optional — a banner can be just the image. Text sits over the media, so keep the busy part of the image away from it.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Heading" error={errors.heading} className="sm:col-span-2">
                  <input value={draft.heading ?? ""} onChange={(e) => set("heading", e.target.value || null)} maxLength={120} className={FIELD} />
                </Field>
                <Field label="Description" error={errors.description} className="sm:col-span-2">
                  <textarea value={draft.description ?? ""} onChange={(e) => set("description", e.target.value || null)} maxLength={300} className={AREA} />
                </Field>
                <Field label="Button text" error={errors.ctaLabel}>
                  <input value={draft.ctaLabel ?? ""} onChange={(e) => set("ctaLabel", e.target.value || null)} maxLength={40} className={FIELD} placeholder="Shop gift boxes" />
                </Field>
                <Field label="Button link" hint="A site path like /products, or a full https:// link. With no button text, the whole banner links here." error={errors.ctaUrl}>
                  <input value={draft.ctaUrl ?? ""} onChange={(e) => set("ctaUrl", e.target.value || null)} maxLength={500} className={cn(FIELD, errors.ctaUrl && FIELD_ERR)} placeholder="/products?category=gift-boxes" />
                </Field>
                <div>
                  <span className="mb-1.5 block text-xs font-semibold erp-text-muted">Text alignment</span>
                  <div className="inline-flex rounded-lg border erp-border p-0.5" role="group" aria-label="Text alignment">
                    {ALIGNS.map((a) => (
                      <button key={a} type="button" aria-pressed={draft.textAlign === a} onClick={() => set("textAlign", a)} className={cn("min-h-9 rounded-md px-3 text-xs font-semibold capitalize", draft.textAlign === a ? "bg-primary-500 text-white" : "erp-text-muted hover:erp-surface-2")}>{a}</button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <ColorField label="Text colour" value={draft.textColor} fallback="#ffffff" onChange={(v) => set("textColor", v)} error={errors.textColor} />
                  <ColorField label="Background" value={draft.backgroundColor} fallback="#f1f5f9" onChange={(v) => set("backgroundColor", v)} error={errors.backgroundColor} />
                </div>
              </div>
            </Panel>
          )}

          <Panel title="Schedule">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={`Start (${STORE_TIME_ZONE_LABEL})`} hint="Empty = as soon as it is published." error={errors.startAt}>
                <input type="datetime-local" value={toStoreInput(draft.startAt)} onChange={(e) => set("startAt", fromStoreInput(e.target.value))} className={FIELD} />
              </Field>
              <Field label={`Expiry (${STORE_TIME_ZONE_LABEL})`} hint="Empty = until unpublished." error={errors.endAt}>
                <input type="datetime-local" value={toStoreInput(draft.endAt)} onChange={(e) => set("endAt", fromStoreInput(e.target.value))} className={FIELD} />
              </Field>
              {spec.multi && (
                <Field label="Slide duration (seconds)" hint={`${meta.limits.durationMs[0] / 1000}–${meta.limits.durationMs[1] / 1000} s`} error={errors.durationMs}>
                  <input
                    type="number" min={meta.limits.durationMs[0] / 1000} max={meta.limits.durationMs[1] / 1000} step={0.5}
                    value={draft.durationMs / 1000}
                    onChange={(e) => set("durationMs", Math.round(Number(e.target.value || 6) * 1000))}
                    className={FIELD}
                  />
                </Field>
              )}
            </div>
          </Panel>
        </div>

        <aside className="min-w-0 space-y-5 lg:sticky lg:top-4 lg:self-start">
          <Panel title="Preview">
            <BannerPreview draft={draft} assets={assets} spec={spec} />
          </Panel>

          <Panel title="Publishing">
            <div className="space-y-3 text-sm">
              {detail?.live ? (
                <p className="erp-text-muted">Version {detail.version} is {detail.state === "live" ? "live" : detail.state}. Saving changes the draft only — visitors keep seeing version {detail.version} until you publish.</p>
              ) : (
                <p className="erp-text-muted">Not on the website. Save as a draft, then publish when the media is ready.</p>
              )}
              {publishBlocked && <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">{publishBlocked}</p>}
              <div className="flex flex-wrap gap-2">
                <Button icon={Save} onClick={() => void save()} loading={busy === "save"} disabled={!!busy || (!dirty && !isNew)}>Save draft</Button>
                <Button variant="primary" icon={Rocket} loading={busy === "publish"} disabled={!!busy || !!publishBlocked || upToDate || detail?.status === "archived"} onClick={() => void act("publish", bannersApi.publish, scheduled ? "Scheduled" : "Published")}>
                  {publishLabel}
                </Button>
              </div>
              {detail && (
                <div className="flex flex-wrap gap-2 border-t erp-border-soft pt-3">
                  {published && (
                    <Button size="sm" icon={EyeOff} disabled={!!busy} onClick={() => setConfirm({ title: "Take this banner off the website?", body: "It goes back to draft. Visitors see the next banner (or the built-in content) straight away.", label: "Unpublish", run: async () => act("unpublish", bannersApi.unpublish, "Unpublished") })}>Unpublish</Button>
                  )}
                  <Button size="sm" icon={Copy} disabled={!!busy} onClick={async () => { try { const c = await bannersApi.duplicate(detail.id); toast.success("Duplicated as a draft"); navigate(`/admin/banners/${c.id}`); } catch (e) { toast.error("Could not duplicate", friendlyError(e)); } }}>Duplicate</Button>
                  {detail.status === "archived" ? (
                    <Button size="sm" icon={ArchiveRestore} disabled={!!busy} onClick={() => void act("unarchive", bannersApi.unarchive, "Restored to drafts")}>Restore</Button>
                  ) : (
                    <Button size="sm" icon={Archive} disabled={!!busy} onClick={() => setConfirm({ title: "Archive this banner?", body: published ? "It comes off the website now. You can restore it from the archive later." : "You can restore it from the archive later.", label: "Archive", run: async () => act("archive", bannersApi.archive, "Archived") })}>Archive</Button>
                  )}
                  <Button
                    size="sm" variant="ghost" icon={Trash2} disabled={!!busy || published}
                    title={published ? "Unpublish it first" : undefined}
                    onClick={() => setConfirm({
                      title: `Delete “${detail.name}”?`, body: "The banner and its version history are removed from the admin. This cannot be undone here.", label: "Delete", danger: true,
                      run: async () => { await bannersApi.remove(detail.id); setDirty(false); toast.success("Deleted"); navigate("/admin/banners"); },
                    })}
                  >
                    Delete
                  </Button>
                </div>
              )}
              {detail?.updatedBy?.name && <p className="text-[11px] erp-text-faint">Last edited by {detail.updatedBy.name}.</p>}
            </div>
          </Panel>

          {detail && detail.revisions.length > 0 && (
            <BannerVersions
              revisions={detail.revisions}
              disabled={!!busy}
              onRestore={(r) => setConfirm({
                title: `Restore version ${r.version}?`,
                body: "It is published again straight away (as a new version), and the draft is reset to it. Unsaved edits are lost.",
                label: "Restore and publish",
                run: async () => { setBusy("restore"); try { adopt(await bannersApi.restore(detail.id, r.id)); toast.success(`Version ${r.version} is live again`); } finally { setBusy(null); } },
              })}
            />
          )}
        </aside>
      </div>

      <Dialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm?.title ?? ""}
        description={confirm?.body}
        footer={
          <>
            <Button onClick={() => setConfirm(null)}>Cancel</Button>
            <Button
              variant={confirm?.danger ? "danger" : "primary"}
              loading={busy === "confirm"}
              onClick={async () => {
                const c = confirm;
                if (!c) return;
                setConfirm(null);
                try { await c.run(); } catch (e) { toast.error("Could not complete that", friendlyError(e)); }
              }}
            >
              {confirm?.label}
            </Button>
          </>
        }
      />
    </div>
  );
}

function ColorField({ label, value, fallback, onChange, error }: { label: string; value: string | null; fallback: string; onChange: (v: string | null) => void; error?: string }) {
  return (
    <Field label={label} error={error}>
      <div className="flex items-center gap-1.5">
        <input type="color" value={value ?? fallback} onChange={(e) => onChange(e.target.value)} aria-label={`${label} picker`} className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border erp-border bg-transparent p-1" />
        <input value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} placeholder="Auto" maxLength={7} className={cn(FIELD, "min-w-0 font-mono text-xs", error && FIELD_ERR)} />
      </div>
    </Field>
  );
}
