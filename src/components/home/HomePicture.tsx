import type { Img } from "./home-content";

/**
 * AVIF with a JPEG fallback, intrinsic width/height set so the browser
 * reserves the box before the file arrives (no layout shift). Lazy by
 * default; pass `priority` only for the first hero image.
 */
export function HomePicture({
  image, className = "", srcSet, sizes, priority = false,
}: {
  image: Img; className?: string; srcSet?: string; sizes?: string; priority?: boolean;
}) {
  return (
    <picture>
      <source type="image/avif" srcSet={srcSet ?? image.avif} sizes={sizes} />
      <img
        src={image.jpg}
        alt={image.alt}
        width={image.w}
        height={image.h}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : undefined}
        className={className}
      />
    </picture>
  );
}
