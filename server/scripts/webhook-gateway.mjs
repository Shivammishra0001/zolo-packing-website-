// Local-testing gateway for the Kapso WhatsApp webhook.
//
// A Cloudflare quick tunnel publishes whatever port it points at. Pointing it at
// the API (:5001) would publish the WHOLE API — admin routes included. This
// gateway is what the tunnel points at instead: it forwards exactly one route,
//
//   POST /api/v1/webhooks/kapso/whatsapp   →  http://127.0.0.1:<API_PORT>
//
// byte-for-byte (the signature is an HMAC of the raw body) and answers 404 to
// everything else. Ollama, PostgreSQL and the admin API stay unreachable.
//
//   node scripts/webhook-gateway.mjs            # listens on 127.0.0.1:5099
//   GATEWAY_PORT=5099 API_PORT=5001 node scripts/webhook-gateway.mjs
//   cloudflared tunnel --url http://127.0.0.1:5099
//
// Development only. Production serves the webhook from the deployed app.
import { createServer, request } from "node:http";

const GATEWAY_PORT = Number(process.env.GATEWAY_PORT || 5099);
const API_PORT = Number(process.env.API_PORT || 5001);
const WEBHOOK_PATH = "/api/v1/webhooks/kapso/whatsapp";
const MAX_BYTES = 1024 * 1024;
const FORWARD_HEADERS = ["content-type", "x-webhook-event", "x-webhook-signature", "x-idempotency-key", "x-webhook-payload-version", "x-webhook-batch", "x-batch-size"];

const deny = (res, status = 404) => { res.writeHead(status, { "Content-Type": "text/plain" }); res.end(status === 404 ? "Not found" : "Rejected"); };

const server = createServer((req, res) => {
  const path = (req.url || "").split("?")[0];
  if (req.method !== "POST" || path !== WEBHOOK_PATH) {
    console.log(`[gateway] blocked ${req.method} ${path}`);
    return deny(res);
  }
  const chunks = [];
  let size = 0;
  req.on("data", (c) => {
    size += c.length;
    if (size > MAX_BYTES) { deny(res, 413); req.destroy(); return; }
    chunks.push(c);
  });
  req.on("end", () => {
    if (res.headersSent) return;
    const body = Buffer.concat(chunks);
    const headers = Object.fromEntries(FORWARD_HEADERS.filter((h) => req.headers[h]).map((h) => [h, req.headers[h]]));
    headers["content-length"] = String(body.length);
    const upstream = request({ host: "127.0.0.1", port: API_PORT, path: WEBHOOK_PATH, method: "POST", headers }, (up) => {
      console.log(`[gateway] ${req.headers["x-webhook-event"] || "?"} → ${up.statusCode}`);
      res.writeHead(up.statusCode, { "Content-Type": up.headers["content-type"] || "application/json" });
      up.pipe(res);
    });
    upstream.on("error", (e) => { console.error("[gateway] API unreachable:", e.message); if (!res.headersSent) deny(res, 502); });
    upstream.end(body);
  });
});

server.listen(GATEWAY_PORT, "127.0.0.1", () => console.log(`[gateway] 127.0.0.1:${GATEWAY_PORT} → only POST ${WEBHOOK_PATH} → :${API_PORT}`));
