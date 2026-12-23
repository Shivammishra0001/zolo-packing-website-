// Storage abstraction. Business logic depends on this interface, not on a
// provider. Today it writes to local disk under ./uploads and returns an opaque
// storageKey; swapping in S3/GCS later means reimplementing put/getUrl/remove
// without touching callers.
import { mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync } from "node:fs";
import { join, dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { env } from "./env.mjs";
import * as objectStore from "./object-storage.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
// Overridable so the test suite writes to its own tree (see test/setup-db.mjs)
// and never shares files with the development database.
const UPLOADS_DIR = process.env.UPLOADS_DIR ? resolve(process.env.UPLOADS_DIR) : join(__dirname, "..", "..", "uploads");

// Two classes of file, with different access rules:
//
//   public/  product images. The storefront renders these in <img> tags for
//            anonymous visitors, so they are served as static files.
//
//   private/ KYC documents (GST, PAN, bank proof). These must NEVER be
//            reachable without authentication. They are streamed by
//            GET /documents/:id/file, which checks ownership first.
//
// The split is enforced by the directory a file is written to, so a caller
// cannot accidentally publish a document by choosing the wrong URL.
const PUBLIC_DIR = join(UPLOADS_DIR, "public");
const PRIVATE_DIR = join(UPLOADS_DIR, "private");
mkdirSync(PUBLIC_DIR, { recursive: true });
mkdirSync(PRIVATE_DIR, { recursive: true });

// Only the public subtree is ever mounted as static files.
export const UPLOADS_PATH = PUBLIC_DIR;
export const PRIVATE_UPLOADS_PATH = PRIVATE_DIR;

const EXT_BY_MIME = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

// Document formats accepted ONLY into the private tree (requirement sheets,
// spreadsheets). Deliberately not in EXT_BY_MIME: the public put() serves files
// statically to anonymous visitors, and an .xlsx/.docx there would be an open
// file-hosting endpoint. Private files are only ever streamed by authorized
// routes, so richer types are safe.
const PRIVATE_EXT_BY_MIME = {
  ...EXT_BY_MIME,
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xls",
  "text/csv": "csv",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

export const supportedMime = (mime) => Boolean(EXT_BY_MIME[mime]);
export const supportedPrivateMime = (mime) => Boolean(PRIVATE_EXT_BY_MIME[mime]);

const safeName = (name) =>
  name.toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9_-]/g, "-").slice(0, 60) || "file";

function makeKey(name, ext) {
  return `${Date.now()}-${randomBytes(8).toString("hex")}-${safeName(name)}.${ext}`;
}

/**
 * Persist a PUBLIC file (product imagery). Returns an opaque storageKey.
 * Never pass a KYC document here — use putPrivate().
 */
export async function put({ name, mime, buffer }) {
  const ext = EXT_BY_MIME[mime];
  if (!ext) throw new Error(`Unsupported file type ${mime}`);
  const key = makeKey(name, ext);
  // Object storage when configured: App Platform disks are ephemeral, so a
  // file written locally in production is gone on the next deploy.
  if (objectStore.isEnabled) return objectStore.putObject({ key: `public/${key}`, mime, buffer, visibility: "public" });
  writeFileSync(join(PUBLIC_DIR, key), buffer);
  return key;
}

// Processed banner media (services/banner-media.mjs) additionally writes AVIF
// variants and H.264 video. Kept out of EXT_BY_MIME so the product image
// upload route, which checks supportedMime(), does not start accepting video.
const MEDIA_EXT_BY_MIME = { ...EXT_BY_MIME, "image/avif": "avif", "video/mp4": "mp4" };

/**
 * Persist processed, PUBLIC banner media. Same storage rules as put(): object
 * storage when configured (immutable cache headers), otherwise local disk
 * served by the /uploads static mount. Keys are timestamped and random, so a
 * new version never overwrites an old one and rollback stays possible.
 */
export async function putPublicMedia({ name, mime, buffer }) {
  const ext = MEDIA_EXT_BY_MIME[mime];
  if (!ext) throw new Error(`Unsupported media type ${mime}`);
  const key = makeKey(name, ext);
  if (objectStore.isEnabled) return objectStore.putObject({ key: `public/${key}`, mime, buffer, visibility: "public" });
  writeFileSync(join(PUBLIC_DIR, key), buffer);
  return key;
}

/** Private scratch space for uploads waiting to be processed. Never served. */
export const MEDIA_TEMP_DIR = join(UPLOADS_DIR, "tmp-media");
mkdirSync(MEDIA_TEMP_DIR, { recursive: true });

/**
 * Persist a PRIVATE file (KYC document). The returned key is NOT addressable
 * over HTTP: there is no static mount for this directory, so the only way to
 * read the bytes back is through an authorized route calling readPrivate().
 */
export async function putPrivate({ name, mime, buffer }) {
  const ext = PRIVATE_EXT_BY_MIME[mime];
  if (!ext) throw new Error(`Unsupported file type ${mime}`);
  const key = makeKey(name, ext);
  // ACL private: these are KYC documents and requirement sheets. They are read
  // back only through readPrivate() from an authorized route, never linked.
  if (objectStore.isEnabled) return objectStore.putObject({ key: `private/${key}`, mime, buffer, visibility: "private" });
  writeFileSync(join(PRIVATE_DIR, key), buffer);
  return key;
}

/**
 * Public URL for a public storageKey.
 *
 * A Spaces key is already namespaced ("public/<file>") and is served from the
 * CDN, not from this app — so it must NOT be prefixed with uploadsBaseUrl.
 * Legacy local keys keep the /uploads path they were stored with.
 */
export const getUrl = (storageKey) =>
  String(storageKey ?? "").startsWith("public/")
    ? objectStore.objectUrl(storageKey)
    : `${env.uploadsBaseUrl}/${storageKey}`;

/**
 * Is this URL one that `getUrl()` produced — i.e. an image THIS app stored?
 *
 * Validators use it to refuse an arbitrary external URL pasted into a form
 * while still accepting every backend we actually write to. Checking only
 * `uploadsBaseUrl` was wrong the moment object storage was switched on: a
 * Spaces upload is served from the CDN and never carries that prefix, so a
 * freshly uploaded image was rejected as "not uploaded through the form".
 *
 * Deliberately permissive about the HOST and strict about the SHAPE. The host
 * legitimately differs between local, the App Platform URL and a custom
 * domain, and `UPLOADS_BASE_URL` on production is the app's own origin while
 * the browser may be on www — comparing hosts rejects valid uploads for no
 * security gain, since this value is only ever rendered as an image source.
 */
export function isStoredImageUrl(value) {
  const url = String(value ?? "").trim();
  if (!url) return false;

  // Shape, not host. Object storage writes keys under "public/", local disk
  // serves from "/uploads/", and both appear as a path segment whatever host
  // fronts them — the CDN domain, the App Platform URL, a custom domain, or
  // no host at all. Matching the PATH means the rule keeps working when any
  // of those change, which is what broke it last time.
  if (url.startsWith(`${env.uploadsBaseUrl}/`)) return true;

  let path = url;
  try {
    const parsed = new URL(url);
    // Only http(s) can be an image source; this rejects javascript:, data:
    // and file: before they reach an <img src>.
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    path = parsed.pathname;
  } catch {
    // Not absolute — treat the whole value as a path.
  }
  return /^\/?(uploads|public)\/[^/]+/.test(path);
}

/**
 * Resolve a private key to an absolute path, refusing anything that escapes the
 * private directory. `storageKey` reaches us from the database rather than the
 * network, but a traversal guard here means a future caller cannot turn this
 * into an arbitrary-file-read.
 */
export function privatePath(storageKey) {
  const resolved = resolve(PRIVATE_DIR, String(storageKey ?? ""));
  if (resolved !== join(PRIVATE_DIR, String(storageKey ?? "")) || !resolved.startsWith(PRIVATE_DIR + sep)) {
    throw new Error("Invalid storage key");
  }
  return resolved;
}

/** Read a private file's bytes. Callers MUST authorize before calling this. */
export async function readPrivate(storageKey) {
  const key = String(storageKey ?? "");
  if (key.startsWith("private/")) {
    try {
      return await objectStore.getObject(key);
    } catch {
      return null; // missing object reads as "not found", like the disk path
    }
  }
  const p = privatePath(key);
  if (!existsSync(p)) return null;
  return readFileSync(p);
}

export async function remove(storageKey) {
  const key = String(storageKey ?? "");
  if (key.startsWith("public/") || key.startsWith("private/")) {
    // Never let a failed cleanup break the caller: the row is already gone,
    // and an orphaned object costs storage, not correctness.
    try { await objectStore.deleteObject(key); } catch { /* orphan */ }
    return;
  }
  // A key may live in either subtree; remove whichever exists.
  for (const dir of [PUBLIC_DIR, PRIVATE_DIR]) {
    const p = join(dir, storageKey);
    if (existsSync(p)) unlinkSync(p);
  }
}
