import { afterEach, describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import { createDatabase } from '../src/db/client.js';
import { HttpSpotifyAdapter } from '../src/integrations/spotify/spotifyClient.js';

describe('Spotify profile lookup', () => {
  let closeDatabase: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await closeDatabase?.();
    closeDatabase = undefined;
  });

  it('includes the Spotify HTTP status when profile access is rejected', async () => {
    const db = await createDatabase({ pgliteDir: 'memory://' });
    closeDatabase = db.close;
    const adapter = new HttpSpotifyAdapter(
      db.db,
      parseEnv({ NODE_ENV: 'test' }),
      async () => new Response('{"error":{"status":403}}', { status: 403 }),
    );

    await expect(adapter.getMe('test-access-token')).rejects.toMatchObject({
      code: 'SPOTIFY_PROFILE_FAILED',
      details: {
        spotifyStatus: 403,
        requiredScope: 'user-read-private',
        nextStep: expect.stringContaining('allowed users'),
      },
    });
  });
});
