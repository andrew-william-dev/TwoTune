import { parseEnv } from '../config/env.js';
import { createDatabase } from './client.js';

async function main() {
  const env = parseEnv();
  const handle = await createDatabase({ databaseUrl: env.DATABASE_URL });
  await handle.migrate();
  console.log(`Migrations applied cleanly (${handle.kind}).`);
  await handle.close();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
