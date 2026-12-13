import { parseEnv } from './config/env.js';
import { createDatabase } from './db/client.js';
import { buildApp } from './app.js';

async function main() {
  const env = parseEnv();
  const dbHandle = await createDatabase({ databaseUrl: env.DATABASE_URL });
  await dbHandle.migrate();

  const app = await buildApp({ dbHandle, env });

  const shutdown = async () => {
    await app.close();
    await dbHandle.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: env.PORT, host: '0.0.0.0' });
}

main().catch((err) => {
  console.error('Failed to start TwoTune API:', err);
  process.exit(1);
});
