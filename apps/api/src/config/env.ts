import { config as loadDotenv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

// Load root .env if present (monorepo friendly)
for (const candidate of [
  resolve(process.cwd(), '.env'),
  resolve(process.cwd(), '../../.env'),
]) {
  if (existsSync(candidate)) {
    loadDotenv({ path: candidate });
    break;
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  APP_URL: z.string().url().default('http://127.0.0.1:5173'),
  API_URL: z.string().url().default('http://127.0.0.1:3001'),
  DATABASE_URL: z.string().optional().default(''),
  SESSION_SECRET: z
    .string()
    .min(16)
    .default('dev-session-secret-change-in-production-32bytes'),
  SPOTIFY_TOKEN_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'Must be 64 hex characters (32 bytes)')
    .default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),
  SPACE_CREATION_SECRET: z.string().optional().default(''),
  MAX_SPACES: z
    .string()
    .optional()
    .transform((v) => (v && v.trim().length > 0 ? Number(v) : undefined))
    .pipe(z.number().int().min(1).optional()),
  SPOTIFY_CLIENT_ID: z.string().optional().default(''),
  SPOTIFY_CLIENT_SECRET: z.string().optional().default(''),
  SPOTIFY_REDIRECT_URI: z
    .string()
    .url()
    .default('http://127.0.0.1:5173/api/integrations/spotify/callback'),
  VAPID_SUBJECT: z.string().optional().default('mailto:admin@twotune.local'),
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv = process.env): AppEnv {
  return envSchema.parse(raw);
}
