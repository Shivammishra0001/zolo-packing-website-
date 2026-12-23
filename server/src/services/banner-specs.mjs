// What each banner placement accepts. One table drives the server's checks,
// the admin form's hints and the storefront's fallbacks, so a rule is never
// written twice.
//
// `slot` placements replace the IMAGE of an existing, approved section (the
// Marketplace and 3D-design homepage banners, the Zolo Rewards hero); the
// section's own copy stays, so heading/CTA fields do not apply to them.
// `multi` placements rotate several live banners (the homepage carousel);
// the rest show the first live banner by display order.

export const DEVICES = ["desktop", "tablet", "mobile"];

/** ratio = width / height; [min, max] accepted, `rec` is the recommended pixel size. */
export const PLACEMENTS = {
  home_hero: {
    label: "Homepage hero carousel",
    video: true, text: true, multi: true, maxLive: 8, slot: false,
    devices: {
      desktop: { ratio: [2.6, 4.6], minWidth: 1280, rec: [1600, 450] },
      tablet: { ratio: [1.6, 3.2], minWidth: 768, rec: [1200, 500] },
      mobile: { ratio: [0.8, 1.6], minWidth: 600, rec: [800, 700] },
    },
  },
  marketplace: {
    label: "Marketplace banner (homepage)",
    video: true, text: false, multi: false, slot: true,
    devices: {
      desktop: { ratio: [1.0, 2.4], minWidth: 800, rec: [1240, 760] },
      tablet: { ratio: [1.0, 2.4], minWidth: 768, rec: [1240, 760] },
      mobile: { ratio: [0.9, 2.0], minWidth: 600, rec: [800, 600] },
    },
  },
  design_3d: {
    label: "3D packaging design banner (homepage)",
    video: true, text: false, multi: false, slot: true,
    devices: {
      desktop: { ratio: [1.3, 2.0], minWidth: 720, rec: [1120, 700] },
      tablet: { ratio: [1.3, 2.0], minWidth: 720, rec: [1120, 700] },
      mobile: { ratio: [1.3, 2.0], minWidth: 600, rec: [800, 450] },
    },
  },
  rewards: {
    label: "Zolo Rewards hero",
    video: true, text: false, multi: false, slot: true,
    devices: {
      desktop: { ratio: [1.4, 2.6], minWidth: 1200, rec: [1728, 918] },
      tablet: { ratio: [1.2, 2.6], minWidth: 768, rec: [1200, 760] },
      mobile: { ratio: [0.9, 1.8], minWidth: 600, rec: [800, 600] },
    },
  },
  category: {
    label: "Product category banner",
    video: false, text: true, multi: false, slot: false,
    devices: {
      desktop: { ratio: [3.0, 8.0], minWidth: 1200, rec: [1600, 320] },
      tablet: { ratio: [2.2, 6.0], minWidth: 768, rec: [1200, 320] },
      mobile: { ratio: [1.5, 3.5], minWidth: 600, rec: [800, 320] },
    },
  },
  promotion: {
    label: "Promotional campaign banner (homepage, below the hero)",
    video: true, text: true, multi: false, slot: false,
    devices: {
      desktop: { ratio: [2.5, 6.0], minWidth: 1200, rec: [1600, 400] },
      tablet: { ratio: [1.8, 4.0], minWidth: 768, rec: [1200, 400] },
      mobile: { ratio: [0.9, 2.2], minWidth: 600, rec: [800, 500] },
    },
  },
  services: {
    label: "Services banner (homepage, Our Services)",
    video: true, text: true, multi: false, slot: false,
    devices: {
      desktop: { ratio: [2.5, 6.0], minWidth: 1200, rec: [1600, 400] },
      tablet: { ratio: [1.8, 4.0], minWidth: 768, rec: [1200, 400] },
      mobile: { ratio: [0.9, 2.2], minWidth: 600, rec: [800, 500] },
    },
  },
};

export const PLACEMENT_KEYS = Object.keys(PLACEMENTS);

export const LIMITS = {
  imageBytes: 10 * 1024 * 1024,
  videoBytes: 100 * 1024 * 1024,
  maxImageSide: 8000,
  maxImagePixels: 40_000_000, // ~ 8000×5000; bounds sharp's memory on a 512 MB box
  videoMaxSeconds: Number(process.env.BANNER_VIDEO_MAX_SECONDS) || 30,
  videoMaxWidth: 1280,
  videoTargetBytes: 5 * 1024 * 1024,
  durationMs: [3000, 15000],
};

/** "home_hero:desktop" → { placement, device } or null. "poster" uses the desktop shape. */
export function parsePurpose(purpose) {
  const [placement, device] = String(purpose ?? "").split(":");
  if (!PLACEMENTS[placement]) return null;
  if (device !== "poster" && !DEVICES.includes(device)) return null;
  return { placement, device };
}

export function specFor(purpose) {
  const p = parsePurpose(purpose);
  if (!p) return null;
  return PLACEMENTS[p.placement].devices[p.device === "poster" ? "desktop" : p.device];
}

const fmt = (n) => (Math.round(n * 100) / 100).toString();

/**
 * Admin-readable reason a WxH file does not fit the purpose, or null when it
 * does. Used for images at upload time and for videos once probed.
 */
export function shapeProblem(purpose, width, height) {
  const spec = specFor(purpose);
  if (!spec || !width || !height) return null;
  const { placement, device } = parsePurpose(purpose);
  const where = `${PLACEMENTS[placement].label} (${device})`;
  const ratio = width / height;
  const [min, max] = spec.ratio;
  const rec = `${spec.rec[0]}×${spec.rec[1]}`;
  if (width < spec.minWidth) {
    return `This file is ${width}px wide; ${where} needs at least ${spec.minWidth}px (recommended ${rec}).`;
  }
  if (ratio < min || ratio > max) {
    return `This file is ${width}×${height} (${fmt(ratio)}:1); ${where} needs a shape between ${fmt(min)}:1 and ${fmt(max)}:1 (recommended ${rec}).`;
  }
  return null;
}

/** Responsive widths worth generating for a source this wide. */
export function targetWidths(sourceWidth) {
  const ladder = [480, 800, 1200, 1600, 2400];
  const widths = ladder.filter((w) => w < sourceWidth);
  widths.push(Math.min(sourceWidth, 2400));
  return [...new Set(widths)];
}
