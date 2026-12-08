import { execSync } from 'node:child_process';

/**
 * Applies the real migrations to the test database once, before any test file runs.
 * Each test file then empties the tables it uses (helpers.resetDatabase), so this must only ever
 * point at a disposable test database.
 */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/zolo_test?schema=public';
  const dbName = new URL(url).pathname.slice(1);
  if (!/test/i.test(dbName))
    throw new Error(`Refusing to use "${dbName}": the test database name must contain "test".`);
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
}
