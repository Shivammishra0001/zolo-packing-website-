// Admin → Banners: streamed uploads, signature/shape/size checks, background
// processing (sharp + FFmpeg), atomic publish with last-known-good, schedules,
// revisions, protection against deleting live banners, RBAC and sanitising.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readdirSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import sharp from "sharp";
import ffmpegPath from "ffmpeg-static";
import { startServer, stopServer, api, adminToken, registerBuyer, fetchUpload } from "./helpers.mjs";
import { prisma } from "../src/lib/prisma.mjs";
import { MEDIA_TEMP_DIR, remove } from "../src/lib/storage.mjs";
import { processMediaQueue } from "../src/services/banner-media.mjs";
import { safeCtaUrl } from "../src/services/banners.mjs";
import { parseProbe } from "../src/services/banner-media.mjs";

const DAY = 86_400_000;
const iso = (offsetMs) => new Date(Date.now() + offsetMs).toISOString();
const rnd = () => Math.random().toString(36).slice(2, 8);
const bannerIds = [];
const assetIds = [];
let ADMIN;
let BASE;
let workDir;

before(async () => {
  BASE = await startServer();
  ADMIN = await adminToken();
  workDir = await mkdtemp(join(tmpdir(), "banner-test-"));
});
after(async () => {
  const assets = await prisma.mediaAsset.findMany({ where: { id: { in: assetIds } } });
  await prisma.banner.deleteMany({ where: { id: { in: bannerIds } } });
  await prisma.mediaAsset.deleteMany({ where: { id: { in: assetIds } } });
  for (const a of assets) for (const k of a.storageKeys) await remove(k).catch(() => {});
  await rm(workDir, { recursive: true, force: true });
  delete process.env.BANNER_MEDIA_INLINE_DISABLED;
  await stopServer();
});

// --- fixtures --------------------------------------------------------------
const jpeg = (width, height, colour = "#c44f00") =>
  sharp({ create: { width, height, channels: 3, background: colour } })
    .jpeg()
    .withExif({ IFD0: { Copyright: "GPS 28.6139N 77.2090E", Artist: "secret-camera-owner" } })
    .toBuffer();

function makeVideo(name, { width, height, seconds }) {
  const out = join(workDir, name);
  const r = spawnSync(ffmpegPath, ["-hide_banner", "-y", "-f", "lavfi", "-i", `testsrc=size=${width}x${height}:rate=15`,
    "-t", String(seconds), "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", out]);
  assert.equal(r.status, 0, r.stderr?.toString().slice(-400));
  return readFile(out);
}

async function upload(buffer, { kind = "image", purpose = "home_hero:desktop", name = "banner.jpg" } = {}, token = ADMIN) {
  const qs = new URLSearchParams({ kind, purpose, name });
  const res = await fetch(`${BASE}/admin/banners/media?${qs}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", Authorization: `Bearer ${token}` },
    body: buffer,
  });
  const body = await res.json();
  if (body?.data?.id) assetIds.push(body.data.id);
  return { status: res.status, body };
}

async function waitFor(assetId, ms = 90_000) {
  const until = Date.now() + ms;
  for (;;) {
    const r = await api(`/admin/banners/media/${assetId}`, { token: ADMIN });
    if (["ready", "failed"].includes(r.body.data.status)) return r.body.data;
    if (Date.now() > until) throw new Error(`asset ${assetId} still ${r.body.data.status}`);
    await new Promise((res) => setTimeout(res, 150));
  }
}

async function readyImage(width = 1600, height = 450, purpose = "home_hero:desktop", colour) {
  const up = await upload(await jpeg(width, height, colour), { purpose });
  assert.equal(up.status, 202, JSON.stringify(up.body));
  const a = await waitFor(up.body.data.id);
  assert.equal(a.status, "ready", a.error);
  return a;
}

async function createBanner(body) {
  const res = await api("/admin/banners", { method: "POST", token: ADMIN, body: { name: `TST Banner ${rnd()}`, placement: "home_hero", ...body } });
  if (res.status === 201) bannerIds.push(res.body.data.id);
  return res;
}
const live = async () => (await api("/banners/live")).body.data.placements;
const liveIds = async (placement = "home_hero") => (await live())[placement].map((b) => b.id);

// --- tests -----------------------------------------------------------------

test("an image upload is processed in the background into AVIF/WebP widths, a JPEG fallback and a thumbnail, with metadata stripped", async () => {
  const up = await upload(await jpeg(2000, 560));
  assert.equal(up.status, 202);
  assert.ok(["queued", "processing", "ready"].includes(up.body.data.status), "the request returns before processing finishes");
  const done = await waitFor(up.body.data.id);
  assert.equal(done.status, "ready", done.error);

  const row = await prisma.mediaAsset.findUnique({ where: { id: done.id } });
  const img = row.variants.image;
  assert.deepEqual(img.webp.map((v) => v.w), [480, 800, 1200, 1600, 2000]);
  assert.equal(img.avif.length, img.webp.length);
  assert.equal(row.tempPath, null, "the private temp file is gone");

  const fb = await fetchUpload(img.fallback);
  assert.equal(fb.status, 200);
  assert.match(fb.headers.get("cache-control") ?? "", /immutable/);
  const meta = await sharp(Buffer.from(await fb.arrayBuffer())).metadata();
  assert.equal(meta.exif, undefined, "EXIF (camera/GPS) metadata is stripped");
  const avif = await sharp(Buffer.from(await (await fetchUpload(img.avif.at(-1).url)).arrayBuffer())).metadata();
  assert.equal(avif.format, "heif");
});

test("the file signature decides the type: a text file named .jpg is refused and nothing is stored", async () => {
  const before = await prisma.mediaAsset.count();
  const r = await upload(Buffer.from("<svg onload=alert(1)>not an image</svg>".repeat(20)), { name: "evil.jpg" });
  assert.equal(r.status, 415);
  assert.equal(r.body.code, "UNSUPPORTED_MEDIA");
  const v = await upload(await jpeg(1600, 450), { kind: "video", name: "fake.mp4" });
  assert.equal(v.status, 415, "a JPEG declared as video is refused");
  assert.equal(await prisma.mediaAsset.count(), before);
});

test("wrong shape, too small and oversized files are refused with a reason the admin can act on", async () => {
  const square = await upload(await jpeg(1600, 1600));
  assert.equal(square.status, 422);
  assert.match(square.body.error, /1600×1600.*recommended 1600×450/);

  const narrow = await upload(await jpeg(900, 250));
  assert.equal(narrow.status, 422);
  assert.match(narrow.body.error, /at least 1280px/);

  const big = await upload(Buffer.alloc(10 * 1024 * 1024 + 10, 0xff));
  assert.equal(big.status, 413);
  assert.equal(big.body.code, "FILE_TOO_LARGE");

  const videoOnCategory = await upload(Buffer.alloc(100), { kind: "video", purpose: "category:desktop" });
  assert.equal(videoOnCategory.status, 400);
  assert.equal(videoOnCategory.body.code, "VIDEO_NOT_ALLOWED");
});

test("an interrupted upload leaves no asset and no temp file behind", async () => {
  const before = await prisma.mediaAsset.count();
  const tempBefore = readdirSync(MEDIA_TEMP_DIR).length;
  const url = new URL(`${BASE}/admin/banners/media?kind=image&purpose=home_hero:desktop&name=cut.jpg`);
  await new Promise((resolve) => {
    const req = http.request(url, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", "Content-Length": String(5_000_000), Authorization: `Bearer ${ADMIN}` },
    });
    req.on("error", () => resolve());
    req.on("response", () => resolve());
    req.write(Buffer.alloc(200_000, 0xff));
    setTimeout(() => { req.destroy(); resolve(); }, 150);
  });
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(await prisma.mediaAsset.count(), before);
  assert.equal(readdirSync(MEDIA_TEMP_DIR).length, tempBefore);
});

test("publishing is atomic: the live banner stays up while a replacement processes, and only changes on publish", async () => {
  const first = await readyImage(1600, 450, "home_hero:desktop", "#123456");
  const created = await createBanner({ desktopAssetId: first.id, altText: "Kraft mailer boxes", heading: "Kraft range", ctaLabel: "Shop", ctaUrl: "/products" });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.data.id;
  assert.equal(created.body.data.state, "ready");
  assert.ok(!(await liveIds()).includes(id), "a draft is never public");

  const pub = await api(`/admin/banners/${id}/publish`, { method: "POST", token: ADMIN });
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  assert.equal(pub.body.data.state, "live");
  assert.equal(pub.body.data.version, 1);
  const v1 = (await live()).home_hero.find((b) => b.id === id);
  assert.equal(v1.heading, "Kraft range");
  assert.equal(v1.assetIds, undefined, "internal asset ids are not public");

  // Replacement uploaded while the worker is held: it stays queued.
  process.env.BANNER_MEDIA_INLINE_DISABLED = "1";
  const second = await upload(await jpeg(1600, 450, "#abcdef"));
  assert.equal(second.status, 202);
  const edit = await api(`/admin/banners/${id}`, { method: "PATCH", token: ADMIN, body: { desktopAssetId: second.body.data.id, heading: "New heading" } });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  assert.equal(edit.body.data.state, "live", "still live — on the old version");
  assert.equal(edit.body.data.mediaState, "processing");
  assert.equal(edit.body.data.hasUnpublishedChanges, true);

  const blocked = await api(`/admin/banners/${id}/publish`, { method: "POST", token: ADMIN });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, "MEDIA_PROCESSING");
  const still = (await live()).home_hero.find((b) => b.id === id);
  assert.equal(still.heading, "Kraft range");
  assert.equal(still.media.desktop.fallback, v1.media.desktop.fallback);

  delete process.env.BANNER_MEDIA_INLINE_DISABLED;
  await processMediaQueue();
  assert.equal((await waitFor(second.body.data.id)).status, "ready");
  const pub2 = await api(`/admin/banners/${id}/publish`, { method: "POST", token: ADMIN });
  assert.equal(pub2.status, 200);
  assert.equal(pub2.body.data.version, 2);
  const v2 = (await live()).home_hero.find((b) => b.id === id);
  assert.equal(v2.heading, "New heading");
  assert.notEqual(v2.media.desktop.fallback, v1.media.desktop.fallback, "a new version gets new URLs (cache-safe)");

  // Roll back to version 1: published as version 3 with v1's content.
  const detail = await api(`/admin/banners/${id}`, { token: ADMIN });
  const rev1 = detail.body.data.revisions.find((r) => r.version === 1);
  const restored = await api(`/admin/banners/${id}/revisions/${rev1.id}/restore`, { method: "POST", token: ADMIN });
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  assert.equal(restored.body.data.version, 3);
  assert.equal(restored.body.data.heading, "Kraft range", "the draft is back to v1 too");
  const v3 = (await live()).home_hero.find((b) => b.id === id);
  assert.equal(v3.media.desktop.fallback, v1.media.desktop.fallback);

  // A live banner cannot be deleted by accident.
  const del = await api(`/admin/banners/${id}`, { method: "DELETE", token: ADMIN });
  assert.equal(del.status, 409);
  assert.equal(del.body.code, "PUBLISHED");
  assert.equal((await api(`/admin/banners/${id}/unpublish`, { method: "POST", token: ADMIN })).status, 200);
  assert.ok(!(await liveIds()).includes(id));
  assert.equal((await api(`/admin/banners/${id}`, { method: "DELETE", token: ADMIN })).status, 200);
  assert.equal((await api(`/admin/banners/${id}`, { token: ADMIN })).status, 404);

  const events = await prisma.auditLog.findMany({ where: { entityType: "Banner", entityId: id }, select: { eventType: true } });
  for (const e of ["banner.created", "banner.updated", "banner.published", "banner.restored", "banner.unpublished", "banner.deleted"]) {
    assert.ok(events.some((x) => x.eventType === e), `audit: ${e}`);
  }
});

test("a failed replacement never affects the live banner and blocks publishing until replaced", async () => {
  const good = await readyImage(1600, 450, "promotion:desktop");
  const b = await createBanner({ placement: "promotion", desktopAssetId: good.id, altText: "Festive offer" });
  const id = b.body.data.id;
  assert.equal((await api(`/admin/banners/${id}/publish`, { method: "POST", token: ADMIN })).status, 200);

  // A file that passes the signature check but is not a playable video.
  const junk = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypmp42"), Buffer.alloc(4096, 7)]);
  const up = await upload(junk, { kind: "video", purpose: "promotion:desktop", name: "broken.mp4" });
  assert.equal(up.status, 202);
  const failed = await waitFor(up.body.data.id);
  assert.equal(failed.status, "failed");
  assert.ok(failed.error.length > 5);

  await api(`/admin/banners/${id}`, { method: "PATCH", token: ADMIN, body: { mediaType: "video", desktopAssetId: failed.id } });
  const blocked = await api(`/admin/banners/${id}/publish`, { method: "POST", token: ADMIN });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, "MEDIA_FAILED");
  const promo = (await live()).promotion.find((x) => x.id === id);
  assert.equal(promo.mediaType, "image", "visitors still see the last good version");
});

test("video: transcoded to H.264 with a generated poster; over-length video fails with a clear reason", { timeout: 180_000 }, async () => {
  const up = await upload(await makeVideo("hero.mp4", { width: 1600, height: 450, seconds: 3 }), { kind: "video", purpose: "home_hero:desktop", name: "hero.mp4" });
  assert.equal(up.status, 202, JSON.stringify(up.body));
  const done = await waitFor(up.body.data.id, 150_000);
  assert.equal(done.status, "ready", done.error);
  const row = await prisma.mediaAsset.findUnique({ where: { id: done.id } });
  assert.equal(row.variants.video.mime, "video/mp4");
  assert.equal(row.variants.video.width, 1280, "scaled to at most 1280 px wide");
  assert.ok(row.variants.poster.fallback, "poster generated");
  const file = join(workDir, "out.mp4");
  await (await import("node:fs/promises")).writeFile(file, Buffer.from(await (await fetchUpload(row.variants.video.url)).arrayBuffer()));
  const probe = parseProbe(spawnSync(ffmpegPath, ["-hide_banner", "-i", file]).stderr.toString());
  assert.equal(probe.codec, "h264");

  const b = await createBanner({ mediaType: "video", desktopAssetId: done.id, heading: "Watch the range" });
  const pub = await api(`/admin/banners/${b.body.data.id}/publish`, { method: "POST", token: ADMIN });
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  const v = (await live()).home_hero.find((x) => x.id === b.body.data.id);
  assert.equal(v.media.desktop.kind, "video");
  assert.ok(v.media.desktop.poster.fallback, "the public snapshot carries the poster");
  await api(`/admin/banners/${b.body.data.id}/unpublish`, { method: "POST", token: ADMIN });

  const long = await upload(await makeVideo("long.mp4", { width: 720, height: 450, seconds: 31 }), { kind: "video", purpose: "design_3d:desktop", name: "long.mp4" });
  const failed = await waitFor(long.body.data.id, 60_000);
  assert.equal(failed.status, "failed");
  assert.match(failed.error, /up to 30 s/);
});

test("schedule: a future start is not public yet and an expired banner disappears on its own", async () => {
  const a = await readyImage(1600, 450, "services:desktop");
  const future = await createBanner({ placement: "services", desktopAssetId: a.id, altText: "Services", startAt: iso(DAY), endAt: iso(2 * DAY) });
  const p1 = await api(`/admin/banners/${future.body.data.id}/publish`, { method: "POST", token: ADMIN });
  assert.equal(p1.body.data.state, "scheduled");
  assert.ok(!(await liveIds("services")).includes(future.body.data.id));

  const past = await createBanner({ placement: "services", desktopAssetId: a.id, altText: "Services", startAt: iso(-2 * DAY), endAt: iso(-DAY) });
  const p2 = await api(`/admin/banners/${past.body.data.id}/publish`, { method: "POST", token: ADMIN });
  assert.equal(p2.body.data.state, "expired");
  assert.ok(!(await liveIds("services")).includes(past.body.data.id));

  const bad = await createBanner({ placement: "services", startAt: iso(DAY), endAt: iso(-DAY) });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.code, "BAD_SCHEDULE");
  for (const b of [future, past]) await api(`/admin/banners/${b.body.data.id}/unpublish`, { method: "POST", token: ADMIN });
});

test("drag-and-drop order is saved per placement and is live without republishing", async () => {
  const a = await readyImage();
  const ids = [];
  for (const n of [1, 2]) {
    const b = await createBanner({ desktopAssetId: a.id, altText: `Slide ${n}` });
    ids.push(b.body.data.id);
    await api(`/admin/banners/${b.body.data.id}/publish`, { method: "POST", token: ADMIN });
  }
  const all = (await api("/admin/banners?placement=home_hero", { token: ADMIN })).body.data.items.map((i) => i.id);
  const reordered = [...all.filter((x) => !ids.includes(x)), ids[1], ids[0]];
  const r = await api("/admin/banners/reorder", { method: "POST", token: ADMIN, body: { placement: "home_hero", ids: reordered } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const order = (await liveIds()).filter((x) => ids.includes(x));
  assert.deepEqual(order, [ids[1], ids[0]]);

  const wrong = await api("/admin/banners/reorder", { method: "POST", token: ADMIN, body: { placement: "promotion", ids: [ids[0]] } });
  assert.equal(wrong.status, 400);
  for (const id of ids) await api(`/admin/banners/${id}/unpublish`, { method: "POST", token: ADMIN });
});

test("text and links are sanitised; slot placements keep the section's own copy", async () => {
  const bad = await createBanner({ ctaLabel: "Go", ctaUrl: "javascript:alert(1)" });
  assert.equal(bad.status, 400);
  for (const url of ["//evil.example", "data:text/html,x", "/a b", "ftp://x.example"]) assert.equal(safeCtaUrl(url), undefined, url);
  assert.equal(safeCtaUrl("/products?x=1#top"), "/products?x=1#top");
  assert.equal(safeCtaUrl("https://zolopacking.com/rfq"), "https://zolopacking.com/rfq");

  const ok = await createBanner({ heading: "<script>alert(1)</script>Big   sale", textColor: "#FFFFFF" });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.data.heading, "scriptalert(1)/scriptBig sale");
  assert.equal((await createBanner({ textColor: "red" })).status, 400);

  const slot = await createBanner({ placement: "marketplace", heading: "Ignored", ctaLabel: "x", ctaUrl: "/x" });
  assert.equal(slot.status, 201);
  assert.equal(slot.body.data.heading, null);
  assert.equal(slot.body.data.ctaUrl, null);

  const otherPlacement = await readyImage(1600, 450, "promotion:desktop");
  const mismatch = await createBanner({ placement: "home_hero", desktopAssetId: otherPlacement.id });
  assert.equal(mismatch.status, 400);
  assert.equal(mismatch.body.code, "ASSET_PLACEMENT_MISMATCH");
});

test("only admins reach the banner admin API; the public endpoint exposes published snapshots only", async () => {
  const buyer = await registerBuyer();
  assert.equal((await api("/admin/banners", { token: buyer.token })).status, 403);
  assert.equal((await api("/admin/banners")).status, 401);
  assert.equal((await upload(await jpeg(1600, 450), {}, buyer.token)).status, 403);

  const draft = await createBanner({ heading: "Secret draft" });
  const res = await fetch(`${BASE}/banners/live`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control"), /public, max-age=60/);
  const body = await res.json();
  assert.ok(!JSON.stringify(body).includes("Secret draft"));
  assert.ok(!JSON.stringify(body).includes(draft.body.data.id));
});
