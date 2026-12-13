import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import pg from 'pg';
import * as schema from './schema.js';

export type AppDatabase = NodePgDatabase<typeof schema>;

export interface DatabaseHandle {
  db: AppDatabase;
  kind: 'postgres' | 'pglite';
  migrate: () => Promise<void>;
  ping: () => Promise<void>;
  close: () => Promise<void>;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const defaultMigrationsFolder = resolve(__dirname, './migrations');

export async function createDatabase(options: {
  databaseUrl?: string;
  pgliteDir?: string;
  migrationsFolder?: string;
  poolMax?: number;
}): Promise<DatabaseHandle> {
  const migrationsFolder = options.migrationsFolder ?? defaultMigrationsFolder;
  const url = options.databaseUrl?.trim() ?? '';

  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) {
    const pool = new pg.Pool({ connectionString: url, max: options.poolMax });
    const db = drizzlePg(pool, { schema });
    return {
      db,
      kind: 'postgres',
      migrate: async () => {
        await migratePg(db, { migrationsFolder });
      },
      ping: async () => {
        await pool.query('SELECT 1');
      },
      close: async () => {
        await pool.end();
      },
    };
  }

  const dataDir =
    options.pgliteDir ??
    (url.startsWith('pglite://') ? url.slice('pglite://'.length) : resolve(process.cwd(), '.twotune/pgdata'));

  if (dataDir !== 'memory://') {
    mkdirSync(dataDir, { recursive: true });
  }

  const client = dataDir === 'memory://' ? new PGlite() : new PGlite(dataDir);
  await client.waitReady;
  const db = drizzlePglite(client, { schema });

  return {
    db: db as unknown as AppDatabase,
    kind: 'pglite',
    migrate: async () => {
      await migratePglite(db, { migrationsFolder });
    },
    ping: async () => {
      await client.query('SELECT 1');
    },
    close: async () => {
      await client.close();
    },
  };
}
