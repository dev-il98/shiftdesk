import { execSync } from 'node:child_process';

// Rebuild the test database from the migrations once per run.
export default async function globalSetup() {
  execSync('npx tsx src/db/migrate.ts reset', {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'test' },
  });
}
