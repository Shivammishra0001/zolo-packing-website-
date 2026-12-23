// Responsive banner media: <picture> with per-device AVIF/WebP sources, or a
// poster-first, muted, lazily-loaded video.
//
// Performance rules this file enforces:
//   * Only the first visible banner is eager/high priority; the rest lazy-load.
//   * The media always fills a box whose size the PARENT reserves, so nothing
//     shifts when it loads (CLS).
//   * Video: the poster paints first; the video file is not requested until
//     the banner is on screen (and active, in a carousel). It pauses when it
//     scrolls away or the tab is hidden, and never autoplays under
//     prefers-reduced-motion or Save-Data / 2G — the poster stays, with a play
//     button. A playback error falls back to the poster.
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { assetUrl } from "@/lib/asset-url";
import type { BannerImage, BannerMediaItem, BannerVideo, LiveBanner } from "@/lib/api/banners";

type Media = LiveBanner["media"];
type ImageLike = Omit<BannerImage, "kind">;

const MOBILE = "(max-width: 767px)";
const TABLET = "(max-width: 1023px)";

const srcSet = (list: { w: number; url: string }[]) => list.map((v) => `${assetUrl(v.url)} ${v.w}w`).join(", ");

function imageOf(m: BannerMediaItem | null | undefined): ImageLike | null {
  if (!m) return null;
  return m.kind === "image" ? m : m.poster;
}

function Sources({ image, media, sizes }: { image: ImageLike | null; media?: string; sizes: string }) {
  if (!image) return null;
  return (
    <>
      {image.avif.length > 0 && <source type="image/avif" media={media} srcSet={srcSet(image.avif)} sizes={sizes} />}
      {image.webp.length > 0 && <source type="image/webp" media={media} srcSet={srcSet(image.webp)} sizes={sizes} />}
      {/* Legacy (pre-pipeline) images have only a single fallback file. */}
      {image.avif.length === 0 && image.webp.length === 0 && media && <source media={media} srcSet={assetUrl(image.fallback)} />}
    </>
  );
}

/** The still image for every device — used for image banners and as the video poster. */
export function BannerPicture({
  media, alt, priority = false, sizes = "100vw", className = "",
}: { media: Media; alt: string; priority?: boolean; sizes?: string; className?: string }) {
  const desktop = imageOf(media.desktop);
  if (!desktop) return null;
  const mobile = imageOf(media.mobile);
  const tablet = imageOf(media.tablet);
  return (
    <picture>
      {mobile && <Sources image={mobile} media={MOBILE} sizes="100vw" />}
      {tablet && <Sources image={tablet} media={TABLET} sizes="100vw" />}
      <Sources image={desktop} sizes={sizes} />
      <img
        src={assetUrl(desktop.fallback)}
        alt={alt}
        width={desktop.width ?? undefined}
        height={desktop.height ?? undefined}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        className={`h-full w-full object-cover ${className}`}
      />
    </picture>
  );
}

function pickVideo(media: Media): BannerVideo | null {
  const match = (q: string) => typeof window !== "undefined" && window.matchMedia?.(q).matches;
  const all = [match(MOBILE) ? media.mobile : null, match(TABLET) ? media.tablet : null, media.desktop];
  return (all.find((m) => m?.kind === "video") as BannerVideo | undefined) ?? null;
}

function canAutoplay(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (c?.saveData || c?.effectiveType === "2g" || c?.effectiveType === "slow-2g") return false;
  return true;
}

/**
 * Banner media of either kind. `active` is false for hidden carousel slides —
 * their video is never requested.
 */
export function BannerMedia({
  media, alt, priority = false, active = true, sizes,
}: { media: Media; alt: string; priority?: boolean; active?: boolean; sizes?: string }) {
  if (media.desktop.kind !== "video") return <BannerPicture media={media} alt={alt} priority={priority} sizes={sizes} />;
  return <BannerVideoPlayer media={media} alt={alt} priority={priority} active={active} sizes={sizes} />;
}

function BannerVideoPlayer({
  media, alt, priority, active, sizes,
}: { media: Media; alt: string; priority: boolean; active: boolean; sizes?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [video] = useState(() => pickVideo(media));
  const [visible, setVisible] = useState(false);
  const [wanted, setWanted] = useState(canAutoplay); // user intent: play or not
  const [started, setStarted] = useState(false); // src attached
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const shouldPlay = Boolean(video) && !failed && wanted && visible && active;
  useEffect(() => { if (shouldPlay) setStarted(true); }, [shouldPlay]);

  useEffect(() => {
    const v = ref.current;
    if (!v || !started) return;
    const sync = () => {
      if (shouldPlay && !document.hidden) void v.play().catch(() => setPlaying(false));
      else v.pause();
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [shouldPlay, started]);

  return (
    <div ref={boxRef} className="relative h-full w-full">
      <BannerPicture media={media} alt={alt} priority={priority} sizes={sizes} />
      {video && !failed && started && (
        <video
          ref={ref}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 motion-reduce:transition-none ${playing ? "opacity-100" : "opacity-0"}`}
          src={assetUrl(video.url)}
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden
          onPlaying={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onError={() => { setFailed(true); setPlaying(false); }}
        />
      )}
      {video && !failed && (
        <button
          type="button"
          onClick={() => setWanted((w) => !w)}
          aria-label={wanted ? "Pause video" : "Play video"}
          className="absolute left-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm hover:bg-black/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {wanted ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
        </button>
      )}
    </div>
  );
}
