import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env.js';

describe('parseEnv Vercel origins', () => {
  it('uses the preview deployment origin for preview requests', () => {
    const env = parseEnv({
      VERCEL_ENV: 'preview',
      VERCEL_URL: 'twotune-preview.vercel.app',
      VERCEL_PROJECT_PRODUCTION_URL: 'twotune.vercel.app',
    });

    expect(env.APP_URL).toBe('https://twotune-preview.vercel.app');
    expect(env.API_URL).toBe('https://twotune-preview.vercel.app');
  });

  it('uses the stable project origin in production', () => {
    const env = parseEnv({
      VERCEL_ENV: 'production',
      VERCEL_URL: 'twotune-deployment-123.vercel.app',
      VERCEL_PROJECT_PRODUCTION_URL: 'twotune.vercel.app',
    });

    expect(env.APP_URL).toBe('https://twotune.vercel.app');
    expect(env.API_URL).toBe('https://twotune.vercel.app');
  });
});
