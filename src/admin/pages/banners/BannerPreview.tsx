// Device preview of a banner DRAFT, drawn with the storefront's own component
// at the device's real width and scaled to fit the panel — so what the admin
// sees is what visitors get, independent of the admin's screen size.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Monitor, Smartphone, Tablet } from "lucide-react";
import { BannerFrame, DEFAULT_RATIO } from "@/components/banners/BannerView";
import type { BannerDevice, BannerDraft, MediaAssetView, PlacementSpec } from "@/lib/api/banners";
import { cn } from "@/utils/cn";
import { previewBanner } from "./banner-ui";

const DEVICE_WIDTH: Record<BannerDevice, number> = { desktop: 1280, tablet: 768, mobile: 375 };
const DEVICE_ICON = { desktop: Monitor, tablet: Tablet, mobile: Smartphone } as const;
const RATIO_KEY = { desktop: "d", tablet: "t", mobile: "m" } as const;

/** Renders children at `width` px and scales them down to the available space. */
function Scaled({ width, children }: { width: number; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const s = Math.min(1, o.clientWidth / width);
      setScale(s);
      setHeight(i.offsetHeight * s);
    });
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, [width]);
  return (
    <div ref={outer} className="w-full overflow-hidden" style={{ height: height || undefined }}>
      <div ref={inner} style={{ width, transform: `scale(${scale})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}

export function BannerPreview({
  draft, assets, spec,
}: { draft: BannerDraft; assets: Partial<Record<BannerDevice | "poster", MediaAssetView | null>>; spec: PlacementSpec }) {
  const [device, setDevice] = useState<BannerDevice>("desktop");
  const banner = previewBanner(draft, assets, device);
  const fallbackNote = device !== "desktop" && !assets[device] ? `No ${device} file — the ${device === "mobile" && assets.tablet ? "tablet" : "desktop"} one is used${draft.placement === "home_hero" || !spec.slot ? " and cropped to fit" : ""}.` : null;
  const ratio = (() => {
    const def = DEFAULT_RATIO[draft.placement][RATIO_KEY[device]];
    if (draft.placement === "home_hero" || !banner) return def;
    const m = banner.media.desktop;
    return m.width && m.height ? m.width / m.height : def;
  })();

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div role="group" aria-label="Preview device" className="inline-flex rounded-lg border erp-border p-0.5">
          {(Object.keys(DEVICE_WIDTH) as BannerDevice[]).map((d) => {
            const Icon = DEVICE_ICON[d];
            return (
              <button
                key={d}
                type="button"
                onClick={() => setDevice(d)}
                aria-pressed={device === d}
                className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold capitalize", device === d ? "bg-primary-500 text-white" : "erp-text-muted hover:erp-surface-2")}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden /> {d}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] erp-text-muted">{DEVICE_WIDTH[device]} px</span>
      </div>

      <div className={cn("mx-auto rounded-lg border erp-border bg-white p-2", device === "mobile" ? "max-w-[260px]" : device === "tablet" ? "max-w-[420px]" : "")}>
        {banner ? (
          <Scaled width={DEVICE_WIDTH[device]}>
            <div className="overflow-hidden rounded-lg border border-zolo-border">
              <BannerFrame b={banner} priority hero={draft.placement === "home_hero"} preview={{ ratio, size: device === "mobile" ? "sm" : "lg" }} />
            </div>
          </Scaled>
        ) : (
          <div className="flex aspect-[16/6] items-center justify-center rounded-md erp-surface-2 px-4 text-center text-xs erp-text-muted">
            The preview appears once the desktop file has finished processing.
          </div>
        )}
      </div>
      {fallbackNote && <p className="text-[11px] erp-text-muted">{fallbackNote}</p>}
      {spec.slot && <p className="text-[11px] erp-text-muted">This placement replaces the image in an existing section; the section keeps its own heading and buttons.</p>}
    </div>
  );
}
