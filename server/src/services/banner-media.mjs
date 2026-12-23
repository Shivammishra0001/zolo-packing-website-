// Banner media pipeline: streamed upload → private temp file → background
// processing → public, versioned variants.
//
// Nothing heavy runs in the request handler. The upload route only streams the
// body to disk (with a hard byte cap), checks the file signature and, for an
// image, reads its header for the dimensions. Resizing, AVIF/WebP encoding and
// FFmpeg transcoding happen in the worker below, which claims one asset at a
// time with a database lease — the same pattern as the waste-photo worker —
// so a crash or restart never leaves an asset claimed forever.
import { createWriteStream } from "node:fs";
import { open, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import sharp from "sharp";
import ffmpegStatic from "ffmpeg-static";
import { prisma } from "../lib/prisma.mjs";
import { HttpError, badRequest, notFound } from "../lib/http.mjs";
import { sniffMedia } from "../lib/file-signature.mjs";
import { putPublicMedia, getUrl, MEDIA_TEMP_DIR } from "../lib/storage.mjs";
import { recordEvent } from "./events.mjs";
import { LIMITS, PLACEMENTS, parsePurpose, shapeProblem, targetWidths } from "./banner-specs.mjs";

// One image at a time and no pixel cache: the production box has 512 MB.
sharp.concurrency(1);
sharp.cache(false);

const WORKER_INTERVAL_MS = 10_000;
const MAX_ATTEMPTS = 3;
const LEASE_MS = 15 * 60_000;
const FFMPEG_TIMEOUT_MS = 10 * 60_000;
const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const VIDEO_MIMES = new Set(["video/mp4", "video/webm"]);

const FFMPEG = process.env.FFMPEG_PATH || ffmpegStatic || null;

/** A problem with the FILE itself — retrying cannot fix it. */
class PermanentMediaError extends Error {}

// ---------------------------------------------------------------------------
// Upload
// ---------------------------------------------------------------------------

function byteCap(limit) {
  let seen = 0;
  return new Transform({
    transform(chunk, _enc, done) {
      seen += chunk.length;
      if (seen > limit) return done(new HttpError(413, `File is larger than ${Math.round(limit / 1048576)} MB.`, "FILE_TOO_LARGE"));
      done(null, chunk);
    },
  });
}

async function headBytes(path, n = 32) {
  const fh = await open(path, "r");
  try {
    const { buffer, bytesRead } = await fh.read(Buffer.alloc(n), 0, n, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

const cleanName = (name) => String(name ?? "upload").replace(/[\u0000-\u001f<>"\\/]/g, "").trim().slice(0, 120) || "upload";

/**
 * Stream the raw request body to a private temp file and queue it.
 * Responds quickly; processing continues in the background.
 */
export async function receiveUpload(req, { userId, kind, purpose, name }) {
  if (kind !== "image" && kind !== "video") throw badRequest("kind must be image or video", "BAD_KIND");
  const parsed = parsePurpose(purpose);
  if (!parsed) throw badRequest("Unknown placement or device", "BAD_PURPOSE");
  if (kind === "video" && (!PLACEMENTS[parsed.placement].video || parsed.device === "poster")) {
    throw badRequest(`${PLACEMENTS[parsed.placement].label} accepts images only.`, "VIDEO_NOT_ALLOWED");
  }
  const limit = kind === "image" ? LIMITS.imageBytes : LIMITS.videoBytes;
  const declared = Number(req.headers["content-length"]);
  if (Number.isFinite(declared) && declared > limit) {
    throw new HttpError(413, `File is larger than ${Math.round(limit / 1048576)} MB.`, "FILE_TOO_LARGE");
  }

  const tempPath = join(MEDIA_TEMP_DIR, `${Date.now()}-${randomBytes(8).toString("hex")}.upload`);
  try {
    await pipeline(req, byteCap(limit), createWriteStream(tempPath, { flags: "wx", mode: 0o600 }));
  } catch (e) {
    await rm(tempPath, { force: true });
    if (e instanceof HttpError) throw e;
    // Client went away mid-upload: nothing was created, the live banner is untouched.
    throw new HttpError(400, "The upload was interrupted. Nothing was saved — try again.", "UPLOAD_INTERRUPTED");
  }

  try {
    const { size } = await stat(tempPath);
    if (size === 0) throw badRequest("The file is empty.", "EMPTY_FILE");
    const mime = sniffMedia(await headBytes(tempPath));
    const allowed = kind === "image" ? IMAGE_MIMES : VIDEO_MIMES;
    if (!mime || !allowed.has(mime)) {
      throw new HttpError(415, kind === "image"
        ? "Not a JPEG, PNG, WebP or AVIF image (checked from the file contents, not its name)."
        : "Not an MP4 or WebM video (checked from the file contents, not its name).", "UNSUPPORTED_MEDIA");
    }

    let width = null;
    let height = null;
    if (kind === "image") {
      // Header read only — cheap, and lets a wrong-shaped image fail at once.
      const meta = await sharp(tempPath, { limitInputPixels: LIMITS.maxImagePixels }).metadata().catch(() => null);
      if (!meta?.width || !meta?.height) throw new HttpError(415, "The image could not be read. Is the file damaged?", "UNREADABLE_IMAGE");
      const rotated = (meta.orientation ?? 1) >= 5;
      width = rotated ? meta.height : meta.width;
      height = rotated ? meta.width : meta.height;
      if (width > LIMITS.maxImageSide || height > LIMITS.maxImageSide) {
        throw new HttpError(422, `Images can be at most ${LIMITS.maxImageSide}px on a side.`, "IMAGE_TOO_BIG");
      }
      const problem = shapeProblem(purpose, width, height);
      if (problem) throw new HttpError(422, problem, "WRONG_SHAPE");
    }

    const asset = await prisma.mediaAsset.create({
      data: { kind, status: "queued", originalName: cleanName(name), mime, sizeBytes: size, purpose, tempPath, width, height, createdById: userId },
    });
    await recordEvent({ eventType: "banner.media_uploaded", actorId: userId, entityType: "MediaAsset", entityId: asset.id, metadata: { kind, purpose, sizeBytes: size, mime } });
    kickBannerMediaWorker();
    return assetView(asset);
  } catch (e) {
    await rm(tempPath, { force: true });
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

export function assetView(a) {
  if (!a) return null;
  const v = a.variants ?? {};
  return {
    id: a.id,
    kind: a.kind,
    status: a.status,
    originalName: a.originalName,
    purpose: a.purpose,
    sizeBytes: a.sizeBytes,
    outputBytes: a.outputBytes,
    width: a.width,
    height: a.height,
    durationMs: a.durationMs,
    error: a.error,
    thumbUrl: v.image?.thumb ?? v.poster?.thumb ?? null,
    previewUrl: v.video?.url ?? v.image?.fallback ?? null,
    // What one visitor downloads: the transcoded video, or the largest WebP.
    deliveredBytes: v.video?.bytes ?? null,
    variantCount: (v.image?.avif?.length ?? 0) + (v.image?.webp?.length ?? 0),
    legacy: a.purpose === "legacy",
    createdAt: a.createdAt,
    processedAt: a.processedAt,
  };
}

export async function getAsset(id) {
  const a = await prisma.mediaAsset.findUnique({ where: { id: String(id) } });
  if (!a) throw notFound("Media not found");
  return assetView(a);
}

// ---------------------------------------------------------------------------
// Image processing (sharp)
// ---------------------------------------------------------------------------

/**
 * Responsive AVIF + WebP widths, a JPEG fallback and a thumbnail. sharp drops
 * EXIF/GPS/ICC metadata unless asked to keep it, and rotate() bakes the EXIF
 * orientation in first so nothing renders sideways.
 */
async function encodeImage(input, baseName, keys) {
  const src = sharp(input, { limitInputPixels: LIMITS.maxImagePixels }).rotate();
  const meta = await src.clone().metadata();
  const rotated = (meta.orientation ?? 1) >= 5;
  const width = rotated ? meta.height : meta.width;
  const height = rotated ? meta.width : meta.height;
  const out = { width, height, avif: [], webp: [], fallback: null, thumb: null };
  let bytes = 0;
  const save = async (buffer, mime, suffix) => {
    const key = await putPublicMedia({ name: `${baseName}-${suffix}`, mime, buffer });
    keys.push(key);
    bytes += buffer.length;
    return getUrl(key);
  };

  for (const w of targetWidths(width)) {
    const resized = src.clone().resize({ width: w, withoutEnlargement: true });
    out.webp.push({ w, url: await save(await resized.clone().webp({ quality: 78 }).toBuffer(), "image/webp", `${w}`) });
    out.avif.push({ w, url: await save(await resized.clone().avif({ quality: 50, effort: 2 }).toBuffer(), "image/avif", `${w}`) });
  }
  const fbWidth = Math.min(width, 1200);
  out.fallback = await save(await src.clone().resize({ width: fbWidth }).jpeg({ quality: 76, mozjpeg: true }).toBuffer(), "image/jpeg", `${fbWidth}`);
  out.thumb = await save(await src.clone().resize({ width: 320, withoutEnlargement: true }).webp({ quality: 70 }).toBuffer(), "image/webp", "thumb");
  return { image: out, bytes };
}

// ---------------------------------------------------------------------------
// Video processing (FFmpeg)
// ---------------------------------------------------------------------------

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    if (!FFMPEG) return reject(new PermanentMediaError("Video processing is not available on this server (FFmpeg missing)."));
    const child = spawn(FFMPEG, ["-hide_banner", "-nostdin", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d) => { if (stderr.length < 65_536) stderr += d; });
    const timer = setTimeout(() => child.kill("SIGKILL"), FFMPEG_TIMEOUT_MS);
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stderr });
    });
  });
}

/** Duration and display size from `ffmpeg -i` (which always exits 1 without an output). */
export function parseProbe(stderr) {
  const d = /Duration: (\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(stderr);
  const v = /Stream #\d+:\d+[^\n]*: Video: ([a-z0-9_]+)[^\n]*?, (\d{2,5})x(\d{2,5})/.exec(stderr);
  if (!v) return null;
  let width = Number(v[2]);
  let height = Number(v[3]);
  const rot = /(?:rotate\s*:\s*|rotation of )(-?\d+)/.exec(stderr);
  if (rot && Math.abs(Number(rot[1])) % 180 === 90) [width, height] = [height, width];
  const durationMs = d ? Math.round((Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3])) * 1000) : null;
  return { codec: v[1], width, height, durationMs };
}

async function encodeVideo(asset, keys) {
  const probe = parseProbe((await runFfmpeg(["-i", asset.tempPath])).stderr);
  if (!probe) throw new PermanentMediaError("This file has no readable video stream.");
  if (!probe.durationMs) throw new PermanentMediaError("Could not read the video's length.");
  if (probe.durationMs > LIMITS.videoMaxSeconds * 1000 + 500) {
    throw new PermanentMediaError(`The video is ${Math.round(probe.durationMs / 1000)} s long; banners allow up to ${LIMITS.videoMaxSeconds} s.`);
  }
  const problem = shapeProblem(asset.purpose, probe.width, probe.height);
  if (problem) throw new PermanentMediaError(problem);

  const outPath = `${asset.tempPath}.mp4`;
  const posterPath = `${asset.tempPath}.poster.png`;
  try {
    // H.264 High, no audio (banners are always muted), at most 1280 px wide,
    // capped bitrate, moov atom first so playback starts before the download ends.
    const t = await runFfmpeg([
      "-y", "-i", asset.tempPath, "-map", "0:v:0", "-an",
      "-vf", `scale='min(${LIMITS.videoMaxWidth},iw)':-2:flags=lanczos,fps=30`,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "27", "-maxrate", "2000k", "-bufsize", "4000k",
      "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart", "-threads", "1", outPath,
    ]);
    if (t.code !== 0) throw new Error(`FFmpeg transcode failed (${t.signal ?? t.code}): ${t.stderr.split("\n").slice(-3).join(" ").slice(0, 300)}`);
    const seek = Math.min(1, probe.durationMs / 2000).toFixed(2);
    const p = await runFfmpeg(["-y", "-ss", seek, "-i", outPath, "-frames:v", "1", posterPath]);
    if (p.code !== 0) throw new Error("FFmpeg could not extract a poster frame.");

    const video = await readFile(outPath);
    const outProbe = parseProbe((await runFfmpeg(["-i", outPath])).stderr) ?? probe;
    const videoKey = await putPublicMedia({ name: `${asset.originalName}-h264`, mime: "video/mp4", buffer: video });
    keys.push(videoKey);
    const poster = await encodeImage(await readFile(posterPath), `${asset.originalName}-poster`, keys);
    return {
      variants: {
        video: { url: getUrl(videoKey), mime: "video/mp4", width: outProbe.width, height: outProbe.height, durationMs: probe.durationMs, bytes: video.length },
        poster: poster.image,
      },
      bytes: video.length + poster.bytes,
      width: outProbe.width,
      height: outProbe.height,
      durationMs: probe.durationMs,
    };
  } finally {
    await rm(outPath, { force: true });
    await rm(posterPath, { force: true });
  }
}

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------

async function claimNext() {
  const rows = await prisma.$queryRaw`
    UPDATE "MediaAsset" SET "attempts" = "attempts" + 1, "status" = 'processing',
      "leaseUntil" = (NOW() AT TIME ZONE 'UTC') + (${LEASE_MS}::int * INTERVAL '1 millisecond')
    WHERE "id" = (
      SELECT "id" FROM "MediaAsset"
      WHERE "status" IN ('queued', 'processing') AND "attempts" < ${MAX_ATTEMPTS}
        AND ("leaseUntil" IS NULL OR "leaseUntil" < (NOW() AT TIME ZONE 'UTC'))
      ORDER BY "createdAt" ASC LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING "id"`;
  return rows[0]?.id ? prisma.mediaAsset.findUnique({ where: { id: rows[0].id } }) : null;
}

async function fail(asset, message) {
  if (asset.tempPath) await rm(asset.tempPath, { force: true });
  await prisma.mediaAsset.update({ where: { id: asset.id }, data: { status: "failed", error: message.slice(0, 500), tempPath: null, leaseUntil: null } });
}

/** Process one claimed asset. Exported for tests. */
export async function processAsset(asset) {
  if (!asset.tempPath) return fail(asset, "The upload was lost before it could be processed (the server restarted). Upload it again.");
  try {
    await stat(asset.tempPath);
  } catch {
    return fail(asset, "The upload was lost before it could be processed (the server restarted). Upload it again.");
  }
  const keys = [];
  try {
    let data;
    if (asset.kind === "image") {
      const r = await encodeImage(asset.tempPath, asset.originalName, keys);
      data = { variants: { image: r.image }, outputBytes: r.bytes, width: r.image.width, height: r.image.height };
    } else {
      const r = await encodeVideo(asset, keys);
      data = { variants: r.variants, outputBytes: r.bytes, width: r.width, height: r.height, durationMs: r.durationMs };
    }
    await prisma.mediaAsset.update({
      where: { id: asset.id },
      data: { ...data, status: "ready", error: null, storageKeys: keys, tempPath: null, leaseUntil: null, processedAt: new Date() },
    });
    await rm(asset.tempPath, { force: true });
  } catch (e) {
    const permanent = e instanceof PermanentMediaError;
    console.warn(`[banner-media] ${asset.id} (${asset.kind}) attempt ${asset.attempts} failed: ${e.message.slice(0, 200)}`);
    if (permanent || asset.attempts >= MAX_ATTEMPTS) {
      return fail(asset, permanent ? e.message : "Processing failed after several attempts. Try a different file or export it again.");
    }
    // Transient: release the lease so the next tick retries.
    await prisma.mediaAsset.update({ where: { id: asset.id }, data: { status: "queued", leaseUntil: null } });
  }
}

/** Assets whose last attempt died mid-run (crash, OOM, deploy): fail them visibly. */
async function abandonStuck() {
  const stuck = await prisma.mediaAsset.findMany({
    where: { status: { in: ["queued", "processing"] }, attempts: { gte: MAX_ATTEMPTS }, OR: [{ leaseUntil: null }, { leaseUntil: { lt: new Date() } }] },
    take: 20,
  });
  for (const a of stuck) await fail(a, "Processing did not finish (the server may have run out of memory or restarted). Try a smaller or shorter file.");
}

let running = false;
let timer = null;

/** Drain the queue one asset at a time. Never runs twice concurrently in-process. */
export async function processMediaQueue() {
  if (running) return;
  running = true;
  try {
    await abandonStuck();
    for (let asset = await claimNext(); asset; asset = await claimNext()) {
      await processAsset(asset);
    }
  } catch (e) {
    console.error("[banner-media] worker error:", e.message);
  } finally {
    running = false;
  }
}

export function startBannerMediaWorker() {
  if (timer) return;
  timer = setInterval(() => void processMediaQueue(), WORKER_INTERVAL_MS);
  timer.unref?.();
  void processMediaQueue();
}
export function stopBannerMediaWorker() {
  if (timer) clearInterval(timer);
  timer = null;
}
export const kickBannerMediaWorker = () => {
  if (process.env.BANNER_MEDIA_INLINE_DISABLED === "1") return;
  setImmediate(() => void processMediaQueue());
};
export const ffmpegAvailable = () => Boolean(FFMPEG);
