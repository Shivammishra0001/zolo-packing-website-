/* =========================================================
   Zolo Marketplace — photograph registry.

   Every photograph is self-hosted from src/assets/marketplace (AVIF at
   720/1440 px with an 800 px JPEG fallback), so the page never depends on a
   third-party CDN. Sources and licences are recorded in
   docs/MARKETPLACE.md › Asset licensing record.

   Vetting rules applied to every photo, by eye, before it was added:
   * a real photograph (no AI-generated people), Pexels Licence;
   * no legible third-party brand, logo or shop sign;
   * shows real small-business work: making, selling, packing, shipping;
   * none is presented as a Marketplace seller. Captions say so where a
     person is the subject.
   ========================================================= */

const assets = import.meta.glob("../../assets/marketplace/*", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const url = (file: string) => {
  const u = assets[`../../assets/marketplace/${file}`];
  if (!u) throw new Error(`Missing Marketplace asset: ${file}`);
  return u;
};

export interface Photo {
  /** AVIF srcset (720w, 1440w) */
  avif: string;
  /** JPEG fallback, 800 px wide */
  jpg: string;
  alt: string;
  /** Intrinsic ratio of the source, for width/height attributes */
  width: number;
  height: number;
  /** object-position for crops */
  focus?: string;
  /** Pexels page — the authoritative credit */
  source: string;
}

function photo(name: string, width: number, height: number, alt: string, source: string, focus?: string): Photo {
  return {
    avif: `${url(`${name}-720.avif`)} 720w, ${url(`${name}-1440.avif`)} 1440w`,
    jpg: url(`${name}-800.jpg`),
    alt, width, height, focus, source,
  };
}

export const PHOTOS = {
  hero: photo("hero-terracotta-seller", 1440, 1288,
    "A woman arranging terracotta lamps and pots at her market stall",
    "https://www.pexels.com/photo/18977427/", "28% 40%"),
  tailor: photo("home-tailor", 1440, 2245,
    "A woman sewing at a machine beside a window at home",
    "https://www.pexels.com/photo/3869086/", "50% 55%"),
  candleMaker: photo("candle-maker", 1440, 960,
    "Hands fitting a wick into an amber glass jar, with finished candles on the table",
    "https://www.pexels.com/photo/6755802/", "50% 45%"),
  loomArtisan: photo("loom-artisan", 1440, 960,
    "A woman in a green sari smiling at her loom in a weaving workshop",
    "https://www.pexels.com/photo/28382914/", "45% 40%"),
  workshopGroup: photo("workshop-group", 1440, 960,
    "Women working together along a long length of cloth in a workshop",
    "https://www.pexels.com/photo/11666259/", "50% 50%"),
  craftMarket: photo("craft-market-seller", 1440, 1080,
    "A woman seated among painted cloth and crafts she is selling at a market",
    "https://www.pexels.com/photo/22820069/", "60% 40%"),
} satisfies Record<string, Photo>;

export type PhotoKey = keyof typeof PHOTOS;
