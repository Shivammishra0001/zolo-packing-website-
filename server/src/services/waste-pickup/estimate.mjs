// Waste weight and money estimates: pure, deterministic code.
//
// The vision model only DESCRIBES a photo (material, form, counts, pile size,
// condition). It never states a weight or a rate. This module turns those
// observations — preferably the customer's own numbers — into a weight RANGE
// using published paper weights, and prices it with the admin's recycling rule
// using the same integer maths as approval (calculateCredits). Final money is
// always recalculated from the weighed amount at pickup.
import { calculateCredits } from "../recycling.mjs";

// --- Calibration --------------------------------------------------------------
// Ranges, not points: the photo cannot show board grade or moisture.
//   Single-wall (3-ply) corrugated board: about 450-700 g per m2 of board.
//   Newsprint (~45 gsm) stacked flat: about 0.5-0.9 kg per cm of stack height
//     for a folded tabloid footprint (~38 x 30 cm).
//   A4 office paper (75-80 gsm): about 100 sheets per cm, 4.7-5 g a sheet.
// Pile-size bands are deliberately wide and always labelled as rough. Compare
// estimatedMin/MaxGrams with verifiedQuantityMilli on completed pickups to
// recalibrate these numbers over time.
export const CALIBRATION = Object.freeze({
  boardKgPerM2: [0.45, 0.70],
  flapAllowance: 1.1, // flaps and overlaps beyond the box's six faces
  unknownBoxGrams: [150, 900], // one box of unknown size
  flattenedPieceGrams: [80, 600], // one flattened piece of unknown size
  newspaperKgPerCm: [0.5, 0.9],
  officePaperKgPerCm: [0.45, 0.55],
  pileGrams: {
    handful: [200, 1_000],
    small_bag: [1_000, 5_000],
    waist_high_pile: [10_000, 40_000],
    large_pile: [30_000, 120_000],
  },
  customerWeightTolerance: 0.25, // a stated "about 20 kg" becomes 15-25 kg
  maxRangeRatio: 4, // wider than max = 4 x min is not a quote, it is a guess
});

const MAX_PLAUSIBLE_KG = 2_000;
const MAX_BOXES = 5_000;
const MAX_BOX_SIDE_CM = 300; // a carton side over 3 m is a typo, not a box
const CM_PER_INCH = 2.54;
const CM_PER_FOOT = 30.48;
const round2 = (n) => Math.round(n * 100) / 100;

/** The LAST match: notes accumulate, so a later message ("sorry, 25 boxes") corrects an earlier one. */
const lastMatch = (t, re) => [...t.matchAll(new RegExp(re.source, "g"))].pop() ?? null;

/** Numbers the customer typed, parsed without a model. Implausible values are dropped. */
export function parseCustomerNumbers(text) {
  const t = String(text ?? "").toLowerCase();
  const out = {};
  const kg = lastMatch(t, /(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilo|kilos|kilogram|किलो)/);
  if (kg && Number(kg[1]) > 0 && Number(kg[1]) <= MAX_PLAUSIBLE_KG) out.weightKg = Number(kg[1]);
  const boxes = lastMatch(t, /(\d+)\s*(?:boxes|box|cartons?|dabb[ae]|dabbe|peti|pieces?|pcs|bundles?|डिब्बे)/);
  if (boxes && Number(boxes[1]) > 0 && Number(boxes[1]) <= MAX_BOXES) out.boxCount = Number(boxes[1]);
  const dims = lastMatch(t, /(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(cm|inch|inches|in|ft|feet|foot)?/);
  if (dims) {
    const unit = dims[4] ?? "cm";
    const factor = /^(inch|inches|in)$/.test(unit) ? CM_PER_INCH : /^(ft|feet|foot)$/.test(unit) ? CM_PER_FOOT : 1;
    const sides = [dims[1], dims[2], dims[3]].map((n) => round2(Number(n) * factor));
    if (sides.every((s) => s > 0 && s <= MAX_BOX_SIDE_CM)) out.boxDimsCm = sides;
  }
  const stack = lastMatch(t, /(\d+(?:\.\d+)?)\s*(?:cm|inch|in)\s*(?:high|tall|height|unch[ae]?|ऊँचा)/);
  if (stack && !dims) out.stackHeightCm = round2(Number(stack[1]) * (/inch|in/.test(stack[0]) ? CM_PER_INCH : 1));
  return out;
}

function boxBoardM2([l, w, h]) {
  return (2 * (l * w + l * h + w * h) * CALIBRATION.flapAllowance) / 10_000;
}

function conditionLimitations(o) {
  const notes = [];
  if (o.condition === "wet") notes.push("The material looks wet: wet paper weighs more and may be refused or reduced at pickup.");
  if (o.condition === "dirty_or_greasy") notes.push("Dirty or greasy paper (for example food boxes) may be refused at pickup.");
  if (o.condition === "mixed_with_non_paper" || o.non_paper_items?.length) {
    const items = o.non_paper_items?.length ? ` (${o.non_paper_items.slice(0, 4).join(", ")})` : "";
    notes.push(`Non-paper items${items} are not paid for and will be removed before weighing.`);
  }
  return notes;
}

/**
 * @param o        validated vision observations
 * @param numbers  parseCustomerNumbers() output
 * @returns {{ minGrams, maxGrams, basis, sufficient, limitations: string[], missing: string|null }}
 */
export function estimateWeight(o, numbers = {}) {
  const limitations = ["Estimated from a photo: the final amount is calculated only after the material is weighed at pickup."];
  limitations.push(...conditionLimitations(o));
  const range = (minG, maxG, basis, extra = []) => {
    // Clamped so no input can produce an implausible (or integer-overflowing) estimate.
    const cap = MAX_PLAUSIBLE_KG * 1000;
    const minGrams = Math.min(cap, Math.max(1, Math.round(minG)));
    const maxGrams = Math.min(cap, Math.max(minGrams, Math.round(maxG)));
    const ratioOk = maxGrams <= minGrams * CALIBRATION.maxRangeRatio;
    const sufficient = ratioOk && (basis !== "pile_size" || o.confidence !== "low");
    return { minGrams, maxGrams, basis, sufficient, limitations: [...limitations, ...extra], missing: sufficient ? null : MISSING[o.material] ?? MISSING.cardboard };
  };

  if (numbers.weightKg) {
    const t = CALIBRATION.customerWeightTolerance;
    return range(numbers.weightKg * 1000 * (1 - t), numbers.weightKg * 1000 * (1 + t), "customer_weight", ["Based on the weight you told us."]);
  }
  if (numbers.boxCount && numbers.boxDimsCm) {
    const m2 = boxBoardM2(numbers.boxDimsCm);
    const [lo, hi] = CALIBRATION.boardKgPerM2;
    return range(numbers.boxCount * m2 * lo * 1000, numbers.boxCount * m2 * hi * 1000, "box_dimensions", ["Assumes single-wall (3-ply) corrugated boxes."]);
  }
  if (numbers.stackHeightCm && (o.material === "newspaper" || o.material === "office_paper")) {
    const [lo, hi] = o.material === "newspaper" ? CALIBRATION.newspaperKgPerCm : CALIBRATION.officePaperKgPerCm;
    return range(numbers.stackHeightCm * lo * 1000, numbers.stackHeightCm * hi * 1000, "stack_height");
  }
  if (numbers.boxCount) {
    const [lo, hi] = o.form === "flattened_sheets" ? CALIBRATION.flattenedPieceGrams : CALIBRATION.unknownBoxGrams;
    return range(numbers.boxCount * lo, numbers.boxCount * hi, "box_count", ["Box size unknown: send the size (L x W x H) for a closer estimate."]);
  }
  const band = CALIBRATION.pileGrams[o.pile_size];
  if (band) return range(band[0], band[1], "pile_size", ["A rough estimate from the size of the pile in the photo."]);
  return { minGrams: null, maxGrams: null, basis: "none", sufficient: false, limitations, missing: MISSING[o.material] ?? MISSING.cardboard };
}

const MISSING = {
  cardboard: "How many boxes are there, and roughly what size (for example: 15 boxes, 40x30x30 cm)? Or the approximate weight in kg.",
  newspaper: "Roughly how high is the newspaper stack (for example: 30 cm high), or about how many kg?",
  office_paper: "Roughly how high is the paper stack (for example: 20 cm high), or about how many kg?",
  mixed_paper: "About how many kg is it, or how many bags/boxes?",
};

// --- Rates ---------------------------------------------------------------------
const MATERIAL_PATTERNS = {
  cardboard: /cardboard|corrugat|carton|box/i,
  newspaper: /newspaper|news\s*paper|akhbar|अखबार/i,
  office_paper: /office|white\s*paper|a4|copier|record/i,
  mixed_paper: /mixed|paper/i,
};
const WEIGHT_UNITS = new Set(["kg", "g"]);

const CANONICAL = { cardboard: "cardboard", newspaper: "newspaper", office_paper: "office paper", mixed_paper: "mixed paper" };

/**
 * The active, weight-priced rule for a vision material, or null. Never a default
 * rate. When several rules match, the choice is deterministic: the rule named
 * exactly like the material ("Cardboard"), then the oldest.
 */
export function matchRule(material, rules) {
  const pattern = MATERIAL_PATTERNS[material];
  if (!pattern) return null;
  const candidates = rules.filter((r) => r.isActive && !r.archivedAt && WEIGHT_UNITS.has(r.unit) && pattern.test(r.material));
  const exact = (r) => (r.material.trim().toLowerCase() === CANONICAL[material] ? 0 : 1);
  const age = (r) => (r.createdAt ? new Date(r.createdAt).getTime() : 0);
  return candidates.sort((a, b) => exact(a) - exact(b) || age(a) - age(b))[0] ?? null;
}

const toQtyMilli = (grams, unit) => (unit === "g" ? grams * 1000 : grams); // kg x 1000 = grams

/** Credits and paise for a weight range — rounded DOWN, exactly as on approval. */
export function quoteAmounts(rule, minGrams, maxGrams) {
  const lo = toQtyMilli(minGrams, rule.unit);
  const hi = toQtyMilli(maxGrams, rule.unit);
  const pay = (q) => (rule.payoutPerUnitMinor == null ? null : Math.floor((q * rule.payoutPerUnitMinor) / 1000));
  return {
    creditsMin: calculateCredits(lo, rule.creditsPerUnitX100),
    creditsMax: calculateCredits(hi, rule.creditsPerUnitX100),
    payoutMinMinor: pay(lo),
    payoutMaxMinor: pay(hi),
  };
}

/** Final cash for a verified quantity (milli-units), or null for a credits-only rule. */
export function calculatePayout(verifiedQuantityMilli, payoutPerUnitMinor) {
  return payoutPerUnitMinor == null ? null : Math.floor((verifiedQuantityMilli * payoutPerUnitMinor) / 1000);
}

// --- Distance ------------------------------------------------------------------
const EARTH_KM = 6371;
// No routing service is used (no paid API). Indian city roads run roughly
// 1.3-1.5x the straight-line distance; 1.4 is used and labelled "estimated".
export const ROAD_FACTOR = 1.4;
const rad = (d) => (d * Math.PI) / 180;

export function distanceKm(lat1, lng1, lat2, lng2) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(a));
}

export const roadDistanceKm = (lat1, lng1, lat2, lng2) => round2(distanceKm(lat1, lng1, lat2, lng2) * ROAD_FACTOR);
