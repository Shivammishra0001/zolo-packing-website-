// WhatsApp photo -> validated observations.
//
// Download: only the Kapso media URL of an inbound message, HTTPS on every hop,
// a size cap, an image-signature check and Meta's SHA-256 must all pass before
// the bytes are stored (privately) or shown to a model.
// Analysis: an open-source vision model on the private Ollama server describes
// what is visible. Its JSON is validated; it never supplies weight or price.
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { z } from "zod";
import { chat, visionConfig } from "../ollama.mjs";
import { putPrivate } from "../../lib/storage.mjs";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const FIRST_HOP_HOSTS = new Set(["app.kapso.ai", "api.kapso.ai"]);
const MAX_OUTPUT_TOKENS = 450;

export class MediaError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

const SIGNATURES = [
  { mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/webp", test: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
];

/** The real image type from its bytes (the declared type is not trusted), or null. */
export const sniffImage = (buf) => SIGNATURES.find((s) => buf.length > 12 && s.test(buf))?.mime ?? null;

/** What we need from a stored inbound WhatsApp image message, or null when it is not one. */
export function imageRef(message) {
  const raw = message?.raw ?? {};
  if (raw.type !== "image") return null;
  const url = raw.kapso?.media_url ?? raw.kapso?.media_data?.url ?? null;
  return url ? { url, sha256: raw.image?.sha256 ?? null, caption: raw.image?.caption ?? null, wamid: message.wamid } : null;
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1"]);

/**
 * Hosts a media URL may start at: Kapso's, plus the configured KAPSO_API_BASE_URL
 * host (server config, never message content). Plain HTTP is accepted only when
 * that configured host is loopback — a local stub, never the internet.
 */
function trustedFirstHop(env = process.env) {
  const hosts = new Set(FIRST_HOP_HOSTS);
  let insecureHost = null;
  try {
    const base = new URL(env.KAPSO_API_BASE_URL || "https://api.kapso.ai");
    hosts.add(base.hostname);
    if (base.protocol === "http:" && LOOPBACK.has(base.hostname)) insecureHost = base.hostname;
  } catch { /* invalid base: Kapso hosts only */ }
  return { hosts, insecureHost };
}

// Redirect targets (Kapso -> blob storage/CDN) must be public addresses.
const PRIVATE_NETS = new BlockList();
for (const [net, bits] of [["10.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16], ["127.0.0.0", 8], ["169.254.0.0", 16], ["100.64.0.0", 10], ["0.0.0.0", 8]]) PRIVATE_NETS.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::1", 128], ["fc00::", 7], ["fe80::", 10], ["::", 128]]) PRIVATE_NETS.addSubnet(net, bits, "ipv6");

async function assertPublicHost(hostname) {
  const addrs = isIP(hostname) ? [{ address: hostname, family: isIP(hostname) }] : await lookup(hostname, { all: true }).catch(() => []);
  if (!addrs.length) throw new MediaError("Media host could not be resolved", "UNTRUSTED_HOST");
  for (const { address, family } of addrs) {
    const v4mapped = family === 6 && address.startsWith("::ffff:") ? address.slice(7) : null;
    if (v4mapped ? PRIVATE_NETS.check(v4mapped, "ipv4") : PRIVATE_NETS.check(address, family === 6 ? "ipv6" : "ipv4")) {
      throw new MediaError("Media redirect points to a private address", "UNTRUSTED_HOST");
    }
  }
}

async function fetchCapped(url) {
  const { hosts, insecureHost } = trustedFirstHop();
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const u = new URL(current);
    if (u.protocol !== "https:" && !(u.protocol === "http:" && u.hostname === insecureHost)) throw new MediaError("Media URL must use HTTPS", "INSECURE_URL");
    if (hop === 0 && !hosts.has(u.hostname)) throw new MediaError("Media must come from Kapso", "UNTRUSTED_HOST");
    // (The configured loopback dev base stays allowed; DNS can still change between this check and the fetch.)
    if (hop > 0 && u.hostname !== insecureHost) await assertPublicHost(u.hostname);
    const res = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) throw new MediaError("Redirect without a location", "BAD_REDIRECT");
      current = new URL(next, u).toString();
      continue;
    }
    if (!res.ok) throw new MediaError(`Media download failed (${res.status})`, "DOWNLOAD_FAILED");
    if (Number(res.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES) throw new MediaError("Image is larger than 5 MB", "TOO_LARGE");
    const chunks = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > MAX_IMAGE_BYTES) throw new MediaError("Image is larger than 5 MB", "TOO_LARGE");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw new MediaError("Too many redirects", "BAD_REDIRECT");
}

/** Download, verify and privately store one inbound image. */
export async function downloadImage(ref) {
  const buffer = await fetchCapped(ref.url);
  const mimeType = sniffImage(buffer);
  if (!mimeType) throw new MediaError("Not a JPEG, PNG or WebP image", "NOT_AN_IMAGE");
  const sha256 = createHash("sha256").update(buffer).digest("base64");
  // Meta's hash of the original upload: proves the bytes are the customer's photo.
  if (ref.sha256 && ref.sha256 !== sha256) throw new MediaError("Image checksum does not match WhatsApp's", "CHECKSUM_MISMATCH");
  const storageKey = await putPrivate({ name: `waste-${ref.wamid?.slice(-12) ?? "photo"}`, mime: mimeType, buffer });
  return { buffer, mimeType, size: buffer.length, sha256, storageKey, wamid: ref.wamid };
}

// --- Analysis ------------------------------------------------------------------
const MATERIALS = ["cardboard", "newspaper", "office_paper", "mixed_paper", "other", "unclear"];
const FORMS = ["flattened_sheets", "intact_boxes", "bundle_or_stack", "loose_pile", "single_item", "none"];
const PILES = ["handful", "small_bag", "waist_high_pile", "large_pile", "unclear"];
const CONDITIONS = ["dry_clean", "wet", "dirty_or_greasy", "mixed_with_non_paper", "unclear"];
const CONFIDENCE = ["low", "medium", "high"];

const SCHEMA = {
  type: "object",
  properties: {
    is_waste_paper: { type: "boolean" },
    material: { type: "string", enum: MATERIALS },
    form: { type: "string", enum: FORMS },
    item_count_min: { type: "integer" },
    item_count_max: { type: "integer" },
    pile_size: { type: "string", enum: PILES },
    condition: { type: "string", enum: CONDITIONS },
    non_paper_items: { type: "array", items: { type: "string" } },
    reference_objects: { type: "array", items: { type: "string" } },
    confidence: { type: "string", enum: CONFIDENCE },
    reason: { type: "string" },
  },
  required: ["is_waste_paper", "material", "form", "item_count_min", "item_count_max", "pile_size", "condition", "non_paper_items", "reference_objects", "confidence", "reason"],
};

const Observations = z.object({
  is_waste_paper: z.boolean(),
  material: z.enum(MATERIALS),
  form: z.enum(FORMS),
  item_count_min: z.number().int().min(0).max(100_000),
  item_count_max: z.number().int().min(0).max(100_000),
  pile_size: z.enum(PILES),
  condition: z.enum(CONDITIONS),
  // Over-long free text is trimmed, not fatal: only the enums and numbers decide anything.
  non_paper_items: z.array(z.string()).transform((a) => a.slice(0, 12).map((x) => x.slice(0, 60))),
  reference_objects: z.array(z.string()).transform((a) => a.slice(0, 12).map((x) => x.slice(0, 60))),
  confidence: z.enum(CONFIDENCE),
  reason: z.string().transform((x) => x.slice(0, 400)),
}).transform((o) => ({ ...o, item_count_max: Math.max(o.item_count_min, o.item_count_max) }));

const PROMPT = `You check photos sent to a paper and cardboard recycling pickup service in India.
Describe ONLY what is clearly visible in THIS photo. Do not guess.
- is_waste_paper: true only if the photo shows used cardboard, boxes, newspaper or paper offered for recycling. A new product, a person, a screenshot or a document to read is false.
- material: the main paper type. Use "other" for plastic, metal, glass, cloth, e-waste or food.
- item_count_min / item_count_max: how many boxes or pieces, as a range. 0 if you cannot tell.
- pile_size: handful, small_bag, waist_high_pile or large_pile, judged against things around it.
- non_paper_items: visible non-paper material mixed in (foam, plastic film, tape rolls, food, metal).
- reference_objects: things of known size that are really in the photo (door, chair, person, A4 sheet). Empty if none.
- confidence: low if the photo is dark, blurry, cropped or ambiguous.
Never estimate weight, price or location.`;

/** Ask the vision model about one stored image. Returns validated observations. */
export async function analyseImage(buffer, { caption = null } = {}) {
  const { visionModel, visionTimeoutMs } = visionConfig();
  const started = Date.now();
  const content = caption ? `${PROMPT}\nThe customer wrote: "${String(caption).slice(0, 200)}"` : PROMPT;
  const result = await chat({
    model: visionModel,
    format: SCHEMA,
    maxTokens: MAX_OUTPUT_TOKENS,
    temperature: 0,
    timeoutMs: visionTimeoutMs,
    vision: true, // VISION_MODEL_* endpoint when configured, else the local vision model
    messages: [{ role: "user", content, images: [buffer.toString("base64")] }],
  });
  const parsed = Observations.safeParse(result.json);
  if (!parsed.success) throw new Error(`Vision model returned an unexpected shape: ${parsed.error.issues[0]?.message}`);
  return { observations: parsed.data, model: result.model, ms: Date.now() - started };
}
