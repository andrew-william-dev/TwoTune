import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { TrackDto } from '@twotune/shared';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createDatabase, type DatabaseHandle } from '../src/db/client.js';
import { externalConnections } from '../src/db/schema.js';
import type { SpotifyAdapter } from '../src/integrations/spotify/spotifyClient.js';
import { AppError } from '../src/utils/errors.js';

const MOCK_TRACK: TrackDto = {
  spotifyTrackId: '4uLU6hMCjMI75M1A2tKUQC',
  title: 'Nights',
  artists: [{ id: '2h93pZq0e7k5yf4dywlkpM', name: 'Frank Ocean' }],
  primaryArtistName: 'Frank Ocean',
  albumId: '3mH6qwIy9crq0I9YQbOuDf',
  albumName: 'Blonde',
  artworkUrl: 'https://i.scdn.co/image/test',
  durationMs: 307151,
  explicit: true,
  spotifyUrl: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
  spotifyUri: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC',
};

function createMockSpotify(): SpotifyAdapter {
  return {
    async exchangeCode() {
      return {
        accessToken: 'mock-access',
        refreshToken: 'mock-refresh',
        expiresIn: 3600,
        scope: 'user-read-private',
      };
    },
    async getMe() {
      return { id: 'spotify-u1', displayName: 'Spotify User', avatarUrl: null };
    },
    async search(_userId, params) {
      if (params.q === 'quota') {
        throw new AppError(429, 'SPOTIFY_QUOTA_EXCEEDED', 'Quota reached');
      }
      if (params.type === 'track') {
        return { type: 'track', items: [MOCK_TRACK] };
      }
      if (params.type === 'album') {
        return { type: 'album', items: [] };
      }
      return { type: 'artist', items: [] };
    },
    async getTrack() {
      return MOCK_TRACK;
    },
    async getAlbumTracks() {
      return [MOCK_TRACK];
    },
    async getArtistTracks() {
      return [MOCK_TRACK];
    },
  };
}

function cookieHeader(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie'];
  if (Array.isArray(raw)) return raw[0]?.split(';')[0] ?? '';
  if (typeof raw === 'string') return raw.split(';')[0] ?? '';
  return '';
}

describe('TwoTune API integration', () => {
  let dbHandle: DatabaseHandle;
  let app: FastifyInstance;

  beforeEach(async () => {
    dbHandle = await createDatabase({ pgliteDir: 'memory://' });
    await dbHandle.migrate();
    const env = parseEnv({
      NODE_ENV: 'test',
      PORT: '3001',
      APP_URL: 'http://127.0.0.1:5173',
      API_URL: 'http://127.0.0.1:3001',
      SESSION_SECRET: 'test-session-secret-0123456789abcdef',
      SPOTIFY_TOKEN_ENCRYPTION_KEY:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    });
    app = await buildApp({
      dbHandle,
      env,
      spotifyAdapter: createMockSpotify(),
    });
  });

  afterEach(async () => {
    await app.close();
    await dbHandle.close();
  });

  it('enforces auth, 2-member cap, cross-space isolation, sharing, reactions, comments, collections, and stats', async () => {
    // 1. Register User A & User B
    const regA = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'a@test.com', password: 'password123', displayName: 'Andrew' },
    });
    expect(regA.statusCode).toBe(201);
    const cookieA = cookieHeader(regA);

    const regB = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'b@test.com', password: 'password123', displayName: 'Marcus' },
    });
    expect(regB.statusCode).toBe(201);
    const cookieB = cookieHeader(regB);

    // 2. User A creates space
    const createSpaceRes = await app.inject({
      method: 'POST',
      url: '/api/spaces',
      headers: { cookie: cookieA },
      payload: { name: 'Bros Room' },
    });
    expect(createSpaceRes.statusCode).toBe(201);
    const { invite } = createSpaceRes.json();

    // 3. User B joins via invite
    const joinBRes = await app.inject({
      method: 'POST',
      url: '/api/spaces/join',
      headers: { cookie: cookieB },
      payload: { code: invite.code },
    });
    expect(joinBRes.statusCode).toBe(200);
    expect(joinBRes.json().space.members).toHaveLength(2);

    // 4. User C cannot join full space
    const regC = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'c@test.com', password: 'password123', displayName: 'Stranger' },
    });
    const cookieC = cookieHeader(regC);

    const regenRes = await app.inject({
      method: 'POST',
      url: '/api/spaces/current/invites',
      headers: { cookie: cookieA },
    });
    expect(regenRes.statusCode).toBe(409);
    expect(regenRes.json().error.code).toBe('SPACE_FULL');

    // User C creates their own separate space
    const spaceCRes = await app.inject({
      method: 'POST',
      url: '/api/spaces',
      headers: { cookie: cookieC },
      payload: { name: 'Other Space' },
    });
    expect(spaceCRes.statusCode).toBe(201);

    // 5. Seed active Spotify connection for A to test URL resolve + share
    const meA = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: cookieA },
    });
    const userAId = meA.json().user.id;
    await dbHandle.db.insert(externalConnections).values({
      userId: userAId,
      provider: 'spotify',
      providerUserId: 'sp-a',
      providerDisplayName: 'Andrew Spotify',
      accessTokenEnc: 'enc-a',
      refreshTokenEnc: 'enc-r',
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      scopes: 'user-read-private',
      status: 'active',
    });

    const resolveRes = await app.inject({
      method: 'GET',
      url: '/api/spotify/resolve-url?url=https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
      headers: { cookie: cookieA },
    });
    expect(resolveRes.statusCode).toBe(200);
    expect(resolveRes.json().track.title).toBe('Nights');

    const quotaRes = await app.inject({
      method: 'GET',
      url: '/api/spotify/search?q=quota&type=track',
      headers: { cookie: cookieA },
    });
    expect(quotaRes.statusCode).toBe(429);
    expect(quotaRes.json().error.code).toBe('SPOTIFY_QUOTA_EXCEEDED');

    // 6. User A shares a song
    const shareRes = await app.inject({
      method: 'POST',
      url: '/api/shares',
      headers: { cookie: cookieA },
      payload: {
        spotifyTrackId: MOCK_TRACK.spotifyTrackId,
        note: 'BRO YOU NEED TO LISTEN TO THIS.',
      },
    });
    expect(shareRes.statusCode).toBe(201);
    const shareId = shareRes.json().share.id;

    // 7. Cross-space isolation: User C cannot view User A/B's share
    const forbiddenDetail = await app.inject({
      method: 'GET',
      url: `/api/shares/${shareId}`,
      headers: { cookie: cookieC },
    });
    expect(forbiddenDetail.statusCode).toBe(404);

    // 8. User B sees feed, reacts, comments, and creates collection
    const feedB = await app.inject({
      method: 'GET',
      url: '/api/feed',
      headers: { cookie: cookieB },
    });
    expect(feedB.statusCode).toBe(200);
    expect(feedB.json().items).toHaveLength(1);

    const reactB = await app.inject({
      method: 'POST',
      url: `/api/shares/${shareId}/reactions`,
      headers: { cookie: cookieB },
      payload: { emoji: '🔥' },
    });
    expect(reactB.statusCode).toBe(200);
    expect(reactB.json().active).toBe(true);

    const commentB = await app.inject({
      method: 'POST',
      url: `/api/shares/${shareId}/comments`,
      headers: { cookie: cookieB },
      payload: { body: 'Absolute heat!' },
    });
    expect(commentB.statusCode).toBe(201);

    const colRes = await app.inject({
      method: 'POST',
      url: '/api/collections',
      headers: { cookie: cookieB },
      payload: { title: 'Absolute bangers', emoji: '⚡' },
    });
    expect(colRes.statusCode).toBe(201);
    const colId = colRes.json().collection.id;

    const addItemRes = await app.inject({
      method: 'POST',
      url: `/api/collections/${colId}/items`,
      headers: { cookie: cookieB },
      payload: { shareId },
    });
    expect(addItemRes.statusCode).toBe(201);

    // 9. Stats reflect exact activity
    const statsRes = await app.inject({
      method: 'GET',
      url: '/api/stats?range=all',
      headers: { cookie: cookieA },
    });
    expect(statsRes.statusCode).toBe(200);
    const stats = statsRes.json();
    expect(stats.totals).toEqual({
      totalShares: 1,
      totalReactions: 1,
      totalComments: 1,
      totalCollections: 1,
    });
    expect(
      stats.achievements.find((a: { id: string }) => a.id === 'dj-of-the-period')?.unlocked,
    ).toBe(true);
  });

  it('enforces SPACE_CREATION_SECRET and MAX_SPACES guardrails and serializes concurrent joins', async () => {
    const guardedDb = await createDatabase({ pgliteDir: 'memory://' });
    await guardedDb.migrate();
    const guardedApp = await buildApp({
      dbHandle: guardedDb,
      env: parseEnv({
        NODE_ENV: 'test',
        PORT: '3002',
        APP_URL: 'http://127.0.0.1:5173',
        API_URL: 'http://127.0.0.1:3002',
        SPACE_CREATION_SECRET: 'bros-only-key',
        MAX_SPACES: '1',
      }),
      spotifyAdapter: createMockSpotify(),
    });

    try {
      const reg1 = await guardedApp.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { email: 'u1@test.com', password: 'password123', displayName: 'U1' },
      });
      const c1 = cookieHeader(reg1);

      const denied = await guardedApp.inject({
        method: 'POST',
        url: '/api/spaces',
        headers: { cookie: c1 },
        payload: { name: 'Secret Room', creationSecret: 'wrong' },
      });
      expect(denied.statusCode).toBe(403);
      expect(denied.json().error.code).toBe('INVALID_CREATION_SECRET');

      const created = await guardedApp.inject({
        method: 'POST',
        url: '/api/spaces',
        headers: { cookie: c1 },
        payload: { name: 'Secret Room', creationSecret: 'bros-only-key' },
      });
      expect(created.statusCode).toBe(201);
      const code = created.json().invite.code;

      const reg2 = await guardedApp.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { email: 'u2@test.com', password: 'password123', displayName: 'U2' },
      });
      const reg3 = await guardedApp.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { email: 'u3@test.com', password: 'password123', displayName: 'U3' },
      });
      const c2 = cookieHeader(reg2);
      const c3 = cookieHeader(reg3);

      // MAX_SPACES=1 blocks U2 from creating a second space
      const blockedSpace = await guardedApp.inject({
        method: 'POST',
        url: '/api/spaces',
        headers: { cookie: c2 },
        payload: { name: 'Second Room', creationSecret: 'bros-only-key' },
      });
      expect(blockedSpace.statusCode).toBe(403);
      expect(blockedSpace.json().error.code).toBe('SPACE_CREATION_DISABLED');

      // Concurrent joins on same invite code: at most one succeeds
      const [j2, j3] = await Promise.all([
        guardedApp.inject({
          method: 'POST',
          url: '/api/spaces/join',
          headers: { cookie: c2 },
          payload: { code },
        }),
        guardedApp.inject({
          method: 'POST',
          url: '/api/spaces/join',
          headers: { cookie: c3 },
          payload: { code },
        }),
      ]);
      const statuses = [j2.statusCode, j3.statusCode].sort();
      expect(statuses[0]).toBe(200);
      expect(statuses[1]).toBeGreaterThanOrEqual(400);
    } finally {
      await guardedApp.close();
      await guardedDb.close();
    }
  });
});
