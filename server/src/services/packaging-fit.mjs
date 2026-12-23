// Size-based packaging recommendations, decided in code rather than by the
// model: read the item size a customer typed ("10x8x4 inch", "25 × 20 cm"),
// and pick catalogue products whose stored length/width/height can hold it.
//
// A size with no unit is NEVER guessed (10x8x4 is 4x bigger in inches than
// cm); the assistant asks instead. Only products with real 3-axis dimensions
// (Product.length/width/height + dimUnit) are considered.
import { UNIT_ALIASES } from "./catalog-normalize.mjs";

const UNITS = { ...UNIT_ALIASES, centimeters: "cm", centimetre: "cm", centimetres: "cm", millimeters: "mm", "इंच": "in", "सेमी": "cm", "सेंटीमीटर": "cm", "मिमी": "mm" };
const MM_PER_UNIT = { mm: 1, cm: 10, in: 25.4 };
const NUM = String.raw`(\d{1,4}(?:\.\d{1,2})?)`;
const SEP = String.raw`\s*(?:x|×|\*|by)\s*`;
const UNIT = String.raw`(inches|inch|in|centimeters|centimetres|centimetre|centimeter|cm|millimeters|millimeter|mm|"|इंच|सेमी|सेंटीमीटर|मिमी)?`;
// Two or three numbers joined by x/×/*/by, then an optional unit that must not
// run into another word ("10x8 in stock" still reads the unit; "10x8 inside" does not).
const SIZE_RE = new RegExp(`(?<![\\d.])${NUM}${SEP}${NUM}(?:${SEP}${NUM})?\\s*${UNIT}(?![a-z])`, "i");
export const MAX_FIT_RESULTS = 3;
// "Box" in any of the ways customers write it. A pouch can hold a 20×15×8 cm
// item geometrically, but it is not what someone asking for a box wants.
const BOX_WORDS = /\b(box|boxes|carton|cartons|dabba|dabbe|dibba|dibbe|daba)\b|डिब्बा|डिब्बे|डब्बा|बॉक्स|कार्टन/i;
const BOX_PRODUCT = /box|carton|mailer|crate/i;

const sortDesc = (values) => [...values].sort((a, b) => b - a);
const fmt = (n) => Number(n.toFixed(2)).toString();

/**
 * The first item size in a message, or null.
 * @returns {{ dims: number[], unit: "in"|"cm"|"mm"|null, label: string, text: string } | null}
 *   dims as typed (2 or 3 values); unit null when the customer gave none;
 *   text is the matched phrase, so callers can remove it before reading a quantity.
 */
export function findItemSize(message) {
  const m = SIZE_RE.exec(String(message ?? ""));
  if (!m) return null;
  const dims = [m[1], m[2], m[3]].filter(Boolean).map(Number);
  if (dims.some((d) => !(d > 0))) return null;
  const unit = m[4] ? UNITS[m[4].toLowerCase()] ?? null : null;
  return { dims, unit, label: `${dims.map(fmt).join(" × ")}${unit ? ` ${unit}` : ""}`, text: m[0] };
}

/** True when the customer is asking for a box/carton rather than any packaging. */
export function wantsBox(message) {
  return BOX_WORDS.test(String(message ?? ""));
}

export function toMm(values, unit) {
  const factor = MM_PER_UNIT[unit];
  return factor ? values.map((v) => v * factor) : null;
}

/** Product's stored box size in mm, largest first, or null when it has none. */
function productMm(p) {
  if (!(p.length > 0 && p.width > 0 && p.height > 0)) return null;
  const mm = toMm([p.length, p.width, p.height], p.dimUnit);
  return mm ? sortDesc(mm) : null;
}

/**
 * Products whose listed size holds the item in some orientation, smallest
 * (least empty space) first. A 2D item (L × W) only has to fit the base.
 */
export function fittingProducts(products, item, { boxesOnly = false, limit = MAX_FIT_RESULTS } = {}) {
  if (!item?.unit) return [];
  const itemMm = sortDesc(toMm(item.dims, item.unit));
  return products
    .filter((p) => !boxesOnly || BOX_PRODUCT.test(`${p.name} ${p.productType ?? ""} ${p.category ?? ""}`))
    .map((p) => ({ p, mm: productMm(p) }))
    .filter(({ mm }) => mm && itemMm.every((d, i) => mm[i] >= d))
    .sort((a, b) => a.mm.reduce((x, y) => x * y, 1) - b.mm.reduce((x, y) => x * y, 1))
    .slice(0, limit)
    .map(({ p }) => p);
}

/** The instruction the assistant gets about the customer's size, or null. */
export function sizeNote(item, fits) {
  if (!item) return null;
  if (!item.unit) return `The customer gave a size (${item.label}) without a unit. Ask whether it is in cm or inches before recommending a size; do not guess.`;
  if (!fits.length) return `Customer's item size: ${item.label}. No catalogue product with listed dimensions is large enough. Offer a custom-size quotation at zolopacking.com/rfq instead of suggesting a product.`;
  return `Customer's item size: ${item.label}. These products have a listed size that can hold it (smallest first): ${fits.map((p) => p.name).join("; ")}. Recommend from these first, and say the team can confirm inner dimensions.`;
}
