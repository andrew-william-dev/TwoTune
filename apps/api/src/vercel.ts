import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.js';
import { parseEnv } from './config/env.js';
import { createDatabase } from './db/client.js';
import { createVercelHandler } from './vercelHandler.js';

let appPromise: Promise<FastifyInstance> | undefined;

async function getApp(): Promise<FastifyInstance> {
  if (!appPromise) {
    appPromise = (async () => {
      const env = parseEnv({ ...process.env, NODE_ENV: 'production' });
      if (!process.env.DATABASE_URL) {
        throw new Error('DATABASE_URL must be configured for the Vercel API.');
      }
      if (!process.env.SESSION_SECRET || !process.env.SPOTIFY_TOKEN_ENCRYPTION_KEY) {
        throw new Error(
          'SESSION_SECRET and SPOTIFY_TOKEN_ENCRYPTION_KEY must be configured for the Vercel API.',
        );
      }
      if (
        env.SESSION_SECRET === 'dev-session-secret-change-in-production-32bytes' ||
        env.SPOTIFY_TOKEN_ENCRYPTION_KEY ===
          '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
      ) {
        throw new Error('Replace the development secrets before deploying the Vercel API.');
      }

      const dbHandle = await createDatabase({
        databaseUrl: env.DATABASE_URL,
        poolMax: 1,
      });
      if (dbHandle.kind !== 'postgres') {
        throw new Error('The Vercel API requires a persistent PostgreSQL database.');
      }

      const app = await buildApp({ dbHandle, env });
      await app.ready();
      return app;
    })();
  }
  return appPromise;
}

export default createVercelHandler(getApp);
