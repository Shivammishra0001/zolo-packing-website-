// One media slot (desktop / tablet / mobile / poster) in the banner editor:
// streamed upload with progress and cancel, then live processing status.
import { useEffect, useRef, useState, type DragEvent } from "react";
import { AlertTriangle, CheckCircle2, Film, ImagePlus, Loader2, RefreshCw, Trash2, X } from "lucide-react";
import { assetUrl } from "@/lib/asset-url";
import { bannersApi, uploadBannerMedia, type BannerLimits, type BannerMediaType, type MediaAssetView, type UploadHandle } from "@/lib/api/banners";
import { cn } from "@/utils/cn";
import { Badge, Button } from "../../components/ui";
import { fmtBytes, friendlyError } from "./banner-ui";

const POLL_MS = 2000;
const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/avif";
const VIDEO_ACCEPT = "video/mp4,video/webm";

interface Props {
  label: string;
  hint: string;
  required?: boolean;
  kind: BannerMediaType;
  purpose: string; // "home_hero:desktop"
  limits: BannerLimits;
  asset: MediaAssetView | null;
  onChange: (asset: MediaAssetView | null) => void;
}

export function MediaField({ label, hint, required, kind, purpose, limits, asset, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const handleRef = useRef<UploadHandle | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const maxBytes = kind === "image" ? limits.imageBytes : limits.videoBytes;
  const inputId = `media-${purpose.replace(":", "-")}`;

  // Poll while the worker processes the file; the editor keeps the asset.
  const pending = asset && (asset.status === "queued" || asset.status === "processing");
  useEffect(() => {
    if (!pending || !asset) return;
    let cancelled = false;
    const id = window.setTimeout(async () => {
      try {
        const next = await bannersApi.asset(asset.id);
        if (!cancelled) onChange(next);
      } catch {
        if (!cancelled) onChange({ ...asset }); // re-arm the poll on a transient error
      }
    }, POLL_MS);
    return () => { cancelled = true; window.clearTimeout(id); };
  }, [pending, asset, onChange]);

  useEffect(() => () => handleRef.current?.abort(), []);

  const start = (file: File) => {
    setError(null);
    if (file.size > maxBytes) {
      setError(`That file is ${fmtBytes(file.size)}; the limit is ${fmtBytes(maxBytes)}.`);
      return;
    }
    const handle = uploadBannerMedia(file, { kind, purpose }, setProgress);
    handleRef.current = handle;
    setProgress(0);
    handle.promise
      .then((a) => onChange(a))
      .catch((e) => { if ((e as { code?: string })?.code !== "UPLOAD_CANCELLED") setError(friendlyError(e)); })
      .finally(() => { setProgress(null); handleRef.current = null; if (inputRef.current) inputRef.current.value = ""; });
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) start(file);
  };

  const uploading = progress !== null;
  const thumb = asset?.thumbUrl ? assetUrl(asset.thumbUrl) : null;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={inputId} className="text-xs font-semibold erp-text">
          {label} {required && <span className="text-red-500">*</span>}
        </label>
        <span className="text-[11px] erp-text-muted">{kind === "image" ? "JPEG, PNG, WebP, AVIF" : `MP4 or WebM · up to ${limits.videoMaxSeconds} s`} · max {fmtBytes(maxBytes)}</span>
      </div>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn("flex items-center gap-3 rounded-lg border border-dashed p-3 transition-colors", over ? "border-primary-500 bg-primary-50 dark:bg-primary-500/10" : "erp-border")}
      >
        <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md erp-surface-2">
          {thumb ? <img src={thumb} alt="" className="h-full w-full object-cover" /> : kind === "video" ? <Film className="h-5 w-5 erp-text-faint" aria-hidden /> : <ImagePlus className="h-5 w-5 erp-text-faint" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1 text-xs">
          {uploading ? (
            <>
              <p className="font-semibold erp-text">Uploading… {Math.round((progress ?? 0) * 100)}%</p>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full erp-surface-2" role="progressbar" aria-valuenow={Math.round((progress ?? 0) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`${label} upload`}>
                <div className="h-full bg-primary-500 transition-[width]" style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
              </div>
            </>
          ) : asset ? (
            <>
              <p className="truncate font-semibold erp-text" title={asset.originalName}>{asset.legacy ? "Image from the old campaign" : asset.originalName}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 erp-text-muted">
                <AssetStatus asset={asset} />
                {asset.width && asset.height && <span>{asset.width}×{asset.height}</span>}
                {asset.durationMs ? <span>· {(asset.durationMs / 1000).toFixed(1)} s</span> : null}
                {asset.status === "ready" && !asset.legacy && (asset.kind === "video"
                  ? <span>· {fmtBytes(asset.sizeBytes)} uploaded → {fmtBytes(asset.deliveredBytes)} H.264</span>
                  : <span>· {fmtBytes(asset.sizeBytes)} uploaded → {asset.variantCount} AVIF/WebP sizes</span>)}
              </div>
              {asset.status === "failed" && asset.error && <p className="mt-1 text-red-600 dark:text-red-400">{asset.error}</p>}
            </>
          ) : (
            <p className="erp-text-muted">Drop a file here or choose one.</p>
          )}
          {error && <p role="alert" className="mt-1 flex items-start gap-1 text-red-600 dark:text-red-400"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{error}</p>}
        </div>
        <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
          {uploading ? (
            <Button size="sm" variant="ghost" icon={X} onClick={() => handleRef.current?.abort()}>Cancel</Button>
          ) : (
            <>
              <Button size="sm" icon={asset ? RefreshCw : ImagePlus} onClick={() => inputRef.current?.click()}>{asset ? "Replace" : "Choose"}</Button>
              {asset && !required && <Button size="sm" variant="ghost" icon={Trash2} aria-label={`Remove ${label}`} onClick={() => onChange(null)} />}
            </>
          )}
        </div>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={kind === "image" ? IMAGE_ACCEPT : VIDEO_ACCEPT}
          className="sr-only"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) start(f); }}
        />
      </div>
      <p className="text-[11px] erp-text-muted">{hint}</p>
    </div>
  );
}

function AssetStatus({ asset }: { asset: MediaAssetView }) {
  if (asset.status === "ready") return <Badge tone="success"><CheckCircle2 className="h-3 w-3" aria-hidden /> Ready</Badge>;
  if (asset.status === "failed") return <Badge tone="danger">Failed</Badge>;
  return <Badge tone="warning"><Loader2 className="h-3 w-3 animate-spin" aria-hidden /> {asset.status === "queued" ? "Queued" : "Processing"}</Badge>;
}
