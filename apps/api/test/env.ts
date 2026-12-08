// Test environment. Runs before each test file imports the app.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/zolo_test?schema=public';
process.env.JWT_SECRET = 'test-only-secret-that-is-at-least-32-bytes-long';
process.env.PAYMENT_PROVIDER = 'sandbox';
process.env.PAYMENT_WEBHOOK_SECRET = 'test-only-webhook-secret';
process.env.SELLER_STATE_CODE = 'DL';
process.env.CORS_ORIGINS = 'http://localhost:5173';
