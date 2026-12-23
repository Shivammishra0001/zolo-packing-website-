// Published versions of a banner, newest first, with one-click rollback.
import { History, RotateCcw } from "lucide-react";
import { assetUrl } from "@/lib/asset-url";
import type { BannerRevision } from "@/lib/api/banners";
import { formatStoreDateTime } from "@/lib/store-time";
import { Badge, Button } from "../../components/ui";
import { Panel } from "../../components/Panel";

export function BannerVersions({
  revisions, disabled, onRestore,
}: { revisions: BannerRevision[]; disabled: boolean; onRestore: (r: BannerRevision) => void }) {
  return (
    <Panel title={<span className="inline-flex items-center gap-1.5"><History className="h-4 w-4" aria-hidden /> Versions</span>}>
      <ul className="divide-y erp-border-soft">
        {revisions.map((r) => (
          <li key={r.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <div className="h-10 w-16 shrink-0 overflow-hidden rounded erp-surface-2">
              {r.thumbUrl && <img src={assetUrl(r.thumbUrl)} alt="" className="h-full w-full object-cover" loading="lazy" />}
            </div>
            <div className="min-w-0 flex-1 text-xs">
              <p className="font-semibold erp-text">
                Version {r.version} {r.isLive && <Badge tone="success" className="ml-1">Live</Badge>}
              </p>
              <p className="truncate erp-text-muted">{formatStoreDateTime(r.createdAt)}{r.publishedBy ? ` · ${r.publishedBy}` : ""}</p>
            </div>
            {!r.isLive && (
              <Button size="sm" variant="ghost" icon={RotateCcw} disabled={disabled} onClick={() => onRestore(r)}>Restore</Button>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
