// The real type of an uploaded file, read from its first bytes. The declared
// Content-Type and file extension are the client's claim and are never trusted.

const ascii = (b, from, to) => b.subarray(from, to).toString("latin1");

// ISO-BMFF ("ftyp" box at offset 4): the brand tells AVIF apart from MP4.
const AVIF_BRANDS = new Set(["avif", "avis"]);
const MP4_BRANDS = new Set(["isom", "iso2", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ", "M4VP", "dash", "MSNV", "3gp4", "3gp5"]);

const SIGNATURES = [
  { mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/webp", test: (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP" },
  { mime: "image/avif", test: (b) => ascii(b, 4, 8) === "ftyp" && AVIF_BRANDS.has(ascii(b, 8, 12)) },
  { mime: "video/mp4", test: (b) => ascii(b, 4, 8) === "ftyp" && MP4_BRANDS.has(ascii(b, 8, 12)) },
  // EBML header — Matroska/WebM. FFmpeg confirms the container when probing.
  { mime: "video/webm", test: (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 },
];

/** "image/jpeg" | "image/png" | "image/webp" | "image/avif" | "video/mp4" | "video/webm" | null */
export function sniffMedia(buf) {
  if (!buf || buf.length < 12) return null;
  return SIGNATURES.find((s) => s.test(buf))?.mime ?? null;
}
