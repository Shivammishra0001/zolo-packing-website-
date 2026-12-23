// Preloaded by `npm test` (node --import). Points the test process at a
// SEPARATE database so the suite never writes into the development data.
//
//   TEST_DATABASE_URL   explicit test database (optional)
//   otherwise           DATABASE_URL with the database name suffixed `_test`
//                       e.g. …/zolo_packing  →  …/zolo_packing_test
//
// `npm test` runs test/prepare-db.mjs first (pretest) to create/migrate it.
// Runs before any module that instantiates the Prisma client, which reads
// DATABASE_URL at construction time.
export function testDatabaseUrl(env = process.env) {
  if (env.TEST_DATABASE_URL) return env.TEST_DATABASE_URL;
  const url = env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set — tests need a database");
  const u = new URL(url);
  const name = u.pathname.replace(/^\//, "");
  if (!name) throw new Error("DATABASE_URL has no database name");
  if (name.endsWith("_test")) return url;
  u.pathname = `/${name}_test`;
  return u.toString();
}

if (!process.env.__ZOLO_TEST_DB_SET) {
  process.env.DATABASE_URL = testDatabaseUrl();
  // Uploaded files go to a separate tree too, so a cleanup of the
  // development uploads can never delete files the test database references.
  process.env.UPLOADS_DIR ??= new URL("../uploads-test", import.meta.url).pathname;
  process.env.__ZOLO_TEST_DB_SET = "1";
}

// Tests must never reach a live messaging provider: server/.env may hold real
// WhatsApp/Kapso credentials, and several tests switch the channel on and
// dispatch to fixture customers. A test that needs a provider sets its own
// values pointing at a local stub (see whatsapp-bot.test.mjs).
//
// Blank, never delete: the Prisma client loads server/.env when it starts and
// fills in every variable that is MISSING, so a deleted key came straight back
// (tests were reaching the live model server). It never overwrites a key that
// exists, and every reader treats "" as unset.
for (const key of [
  "WHATSAPP_PROVIDER", "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_BUSINESS_ACCOUNT_ID",
  "KAPSO_API_KEY", "KAPSO_PHONE_NUMBER_ID", "KAPSO_WEBHOOK_SECRET", "KAPSO_API_BASE_URL",
  // Same for the model server: tests use a local Ollama-format stub, never the
  // owner's GPU server or its credentials.
  "LLM_PROVIDER", "OLLAMA_API_KEY", "OLLAMA_CF_ACCESS_CLIENT_ID", "OLLAMA_CF_ACCESS_CLIENT_SECRET", "OLLAMA_KEEP_ALIVE",
  "GRAPHFORGE_LLM_BASE_URL", "GRAPHFORGE_LLM_API_KEY", "GRAPHFORGE_LLM_MODEL", "GRAPHFORGE_LLM_EMBED_MODEL", "GRAPHFORGE_LLM_REASONING_EFFORT",
  "GRAPHFORGE_LLM_ENABLED", "GRAPHFORGE_LLM_TIMEOUT_MS", "GRAPHFORGE_LLM_MAX_CONCURRENCY", "OLLAMA_MAX_CONCURRENCY",
  "VISION_MODEL_LLM_BASE_URL", "VISION_MODEL_NAME", "VISION_MODEL_API_KEY", "VISION_MODEL_TIMEOUT_MS", "VISION_MODEL_MAX_CONCURRENCY", "VISION_MODEL_ENABLED",
]) process.env[key] = "";
