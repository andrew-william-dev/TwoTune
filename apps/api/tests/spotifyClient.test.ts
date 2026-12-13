import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import { createDatabase } from '../src/db/client.js';
import { externalConnections, users } from '../src/db/schema.js';
import { HttpSpotifyAdapter } from '../src/integrations/spotify/spotifyClient.js';
import { encryptSecret } from '../src/utils/crypto.js';

describe('Spotify client', () => {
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

  it('includes Spotify response diagnostics when an artist request fails', async () => {
    const db = await createDatabase({ pgliteDir: 'memory://' });
    closeDatabase = db.close;
    await db.migrate();

    const env = parseEnv({
      NODE_ENV: 'test',
      SPOTIFY_CLIENT_ID: 'test-client',
      SPOTIFY_CLIENT_SECRET: 'test-secret',
    });
    const [user] = await db.db
      .insert(users)
      .values({
        email: 'artist-error@test.com',
        passwordHash: 'not-used',
        displayName: 'Artist Error Test',
      })
      .returning({ id: users.id });
    if (!user) throw new Error('Test user was not created.');
    await db.db.insert(externalConnections).values({
      userId: user.id,
      provider: 'spotify',
      providerUserId: 'spotify-artist-error-test',
      accessTokenEnc: encryptSecret('test-access-token', env.SPOTIFY_TOKEN_ENCRYPTION_KEY),
      tokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      scopes: 'user-read-private',
      status: 'active',
    });

    const adapter = new HttpSpotifyAdapter(
      db.db,
      env,
      async () =>
        Response.json(
          { error: { status: 502 } },
          { status: 502, headers: { 'spotify-trace-id': 'test-trace-id' } },
        ),
    );

    await expect(adapter.getArtistTracks(user.id, 'artist-error-id')).rejects.toMatchObject({
      code: 'SPOTIFY_API_ERROR',
      details: {
        spotifyStatus: 502,
        spotifyEndpoint: '/artists/artist-error-id',
        spotifyTraceId: 'test-trace-id',
      },
    });
  });

  it('builds a deduplicated radio pool from artist genres and artist tracks', async () => {
    const db = await createDatabase({ pgliteDir: 'memory://' });
    closeDatabase = db.close;
    await db.migrate();

    const env = parseEnv({
      NODE_ENV: 'test',
      SPOTIFY_CLIENT_ID: 'test-client',
      SPOTIFY_CLIENT_SECRET: 'test-secret',
    });
    const [user] = await db.db
      .insert(users)
      .values({
        email: 'radio@test.com',
        passwordHash: 'not-used',
        displayName: 'Radio Test',
      })
      .returning({ id: users.id });
    if (!user) throw new Error('Test user was not created.');
    await db.db.insert(externalConnections).values({
      userId: user.id,
      provider: 'spotify',
      providerUserId: 'spotify-radio-test',
      accessTokenEnc: encryptSecret('test-access-token', env.SPOTIFY_TOKEN_ENCRYPTION_KEY),
      tokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      scopes: 'user-read-private',
      status: 'active',
    });

    const track = (id: string, name: string) => ({
      id,
      name,
      artists: [{ id: 'artist-radio-test', name: 'Radio Artist' }],
      album: {
        id: 'album-radio-test',
        name: 'Radio Album',
        artists: [{ id: 'artist-radio-test', name: 'Radio Artist' }],
        images: [],
      },
      duration_ms: 180_000,
      uri: `spotify:track:${id}`,
      external_urls: { spotify: `https://open.spotify.com/track/${id}` },
    });
    const sharedTrackId = 'aaaaaaaaaaaaaaaaaaaaaa';
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname === '/v1/artists/artist-radio-test') {
        return Response.json({
          id: 'artist-radio-test',
          name: 'Radio Artist',
          genres: ['indie pop', 'dream pop'],
        });
      }

      const query = url.searchParams.get('q') ?? '';
      const tracks =
        query === 'genre:"indie pop"'
          ? [
              track('bbbbbbbbbbbbbbbbbbbbbb', 'Indie Track'),
              track(sharedTrackId, 'Shared Genre Track'),
            ]
          : query === 'genre:"dream pop"'
            ? [
                track(sharedTrackId, 'Shared Genre Track'),
                track('cccccccccccccccccccccc', 'Dream Track'),
              ]
            : [
                track('dddddddddddddddddddddd', 'Artist Track'),
                track(sharedTrackId, 'Shared Genre Track'),
              ];
      return Response.json({ tracks: { items: tracks } });
    });
    const adapter = new HttpSpotifyAdapter(db.db, env, fetchFn);

    const items = await adapter.getArtistTracks(user.id, 'artist-radio-test');

    expect(items.map((item) => item.title)).toEqual([
      'Indie Track',
      'Shared Genre Track',
      'Dream Track',
      'Artist Track',
    ]);
    expect(
      fetchFn.mock.calls
        .map(([input]) => new URL(String(input)))
        .filter((url) => url.pathname === '/v1/search')
        .map((url) => url.searchParams.get('limit')),
    ).toEqual(['10', '10', '10']);
  });

  it('paginates artist searches beyond Spotify’s first ten results', async () => {
    const db = await createDatabase({ pgliteDir: 'memory://' });
    closeDatabase = db.close;
    await db.migrate();

    const env = parseEnv({
      NODE_ENV: 'test',
      SPOTIFY_CLIENT_ID: 'test-client',
      SPOTIFY_CLIENT_SECRET: 'test-secret',
    });
    const [user] = await db.db
      .insert(users)
      .values({
        email: 'artist-pages@test.com',
        passwordHash: 'not-used',
        displayName: 'Artist Pages Test',
      })
      .returning({ id: users.id });
    if (!user) throw new Error('Test user was not created.');
    await db.db.insert(externalConnections).values({
      userId: user.id,
      provider: 'spotify',
      providerUserId: 'spotify-artist-pages-test',
      accessTokenEnc: encryptSecret('test-access-token', env.SPOTIFY_TOKEN_ENCRYPTION_KEY),
      tokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      scopes: 'user-read-private',
      status: 'active',
    });

    const track = (id: string, name: string, artistId = 'artist-pages-test') => ({
      id,
      name,
      artists: [{ id: artistId, name: artistId === 'artist-pages-test' ? 'Paged Artist' : 'Other Artist' }],
      album: {
        id: 'album-pages-test',
        name: 'Paged Album',
        artists: [{ id: artistId, name: artistId === 'artist-pages-test' ? 'Paged Artist' : 'Other Artist' }],
        images: [],
      },
      duration_ms: 180_000,
      uri: `spotify:track:${id}`,
      external_urls: { spotify: `https://open.spotify.com/track/${id}` },
    });
    const firstPage = Array.from({ length: 10 }, (_, index) =>
      track(
        `a${String(index).padStart(21, '0')}`,
        `Paged Track ${index}`,
        index === 0 ? 'another-artist' : 'artist-pages-test',
      ),
    );
    const secondPage = [
      track('b000000000000000000000', 'Paged Track 10'),
      track('b000000000000000000001', 'Paged Track 11', 'another-artist'),
    ];
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname === '/v1/artists/artist-pages-test') {
        return Response.json({
          id: 'artist-pages-test',
          name: 'Paged Artist',
        });
      }
      const offset = Number(url.searchParams.get('offset'));
      return Response.json({
        tracks: {
          items: offset === 0 ? firstPage : secondPage,
          total: 12,
        },
      });
    });
    const adapter = new HttpSpotifyAdapter(db.db, env, fetchFn);

    const items = await adapter.getArtistTracks(user.id, 'artist-pages-test');

    expect(items).toHaveLength(10);
    expect(items.every((item) => item.artists.some((artist) => artist.id === 'artist-pages-test'))).toBe(
      true,
    );
    const searchUrls = fetchFn.mock.calls
      .map(([input]) => new URL(String(input)))
      .filter((url) => url.pathname === '/v1/search');
    expect(searchUrls.map((url) => url.searchParams.get('offset'))).toEqual(['0', '10']);
    expect(searchUrls.map((url) => url.searchParams.get('q'))).toEqual([
      'Paged Artist',
      'Paged Artist',
    ]);
  });

  it('derives a paginated radio pool from the seed artist genres without artist filtering', async () => {
    const db = await createDatabase({ pgliteDir: 'memory://' });
    closeDatabase = db.close;
    await db.migrate();

    const env = parseEnv({
      NODE_ENV: 'test',
      SPOTIFY_CLIENT_ID: 'test-client',
      SPOTIFY_CLIENT_SECRET: 'test-secret',
    });
    const [user] = await db.db
      .insert(users)
      .values({
        email: 'genre-radio@test.com',
        passwordHash: 'not-used',
        displayName: 'Genre Radio Test',
      })
      .returning({ id: users.id });
    if (!user) throw new Error('Test user was not created.');
    await db.db.insert(externalConnections).values({
      userId: user.id,
      provider: 'spotify',
      providerUserId: 'spotify-genre-radio-test',
      accessTokenEnc: encryptSecret('test-access-token', env.SPOTIFY_TOKEN_ENCRYPTION_KEY),
      tokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      scopes: 'user-read-private',
      status: 'active',
    });

    const track = (id: string, title: string) => ({
      id,
      name: title,
      artists: [{ id: 'any-artist', name: 'Any Artist' }],
      album: {
        id: 'genre-album',
        name: 'Genre Album',
        artists: [{ id: 'any-artist', name: 'Any Artist' }],
        images: [],
      },
      duration_ms: 180_000,
      uri: `spotify:track:${id}`,
      external_urls: { spotify: `https://open.spotify.com/track/${id}` },
    });
    const spotifyArtistId = 'aaaaaaaaaaaaaaaaaaaaaa';
    const fetchFn = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname === '/v1/tracks/cccccccccccccccccccccc') {
        return Response.json({
          external_ids: { isrc: 'USRC17607839' },
        });
      }
      if (url.pathname === '/v1/tracks/dddddddddddddddddddddd') {
        return Response.json({
          external_ids: { isrc: 'GBAYE0601699' },
        });
      }
      if (url.hostname === 'musicbrainz.org' && url.pathname === '/ws/2/recording') {
        return Response.json(
          url.searchParams.get('query') === 'isrc:USRC17607839'
            ? { recordings: [{ id: '12345678-1234-1234-1234-123456789abc' }] }
            : { recordings: [] },
        );
      }
      if (
        url.hostname === 'musicbrainz.org' &&
        url.pathname === '/ws/2/recording/12345678-1234-1234-1234-123456789abc'
      ) {
        return Response.json({
          genres: [{ name: 'Alternative Rock', count: 8 }],
        });
      }
      if (url.pathname === '/v1/artists/bbbbbbbbbbbbbbbbbbbbbb') {
        return Response.json({
          id: 'bbbbbbbbbbbbbbbbbbbbbb',
          name: 'Artist Without Genre Data',
          genres: [],
        });
      }
      if (url.pathname === `/v1/artists/${spotifyArtistId}`) {
        return Response.json({
          id: spotifyArtistId,
          name: 'Radio Seed Artist',
          genres: ['indie pop', 'rock'],
        });
      }
      const query = url.searchParams.get('q') ?? '';
      const offset = Number(url.searchParams.get('offset'));
      const genre = query.includes('indie pop') ? 'Indie' : 'Rock';
      const letter = genre === 'Indie' ? 'a' : 'b';
      const items =
        offset === 0
          ? Array.from({ length: 10 }, (_, index) =>
              track(
                `${letter}${String(index).padStart(21, '0')}`,
                `${genre} Track ${index}`,
              ),
            )
          : [track(`${letter}000000000000000000010`, `${genre} Track 10`)];
      return Response.json({ tracks: { items, total: 11 } });
    });
    const adapter = new HttpSpotifyAdapter(db.db, env, fetchFn);

    const radio = await adapter.getRadioTracks(user.id, spotifyArtistId);

    expect(radio.genres).toEqual(['indie pop', 'rock']);
    expect(radio.items).toHaveLength(22);
    expect(radio.items.slice(0, 4).map((item) => item.title)).toEqual([
      'Indie Track 0',
      'Rock Track 0',
      'Indie Track 1',
      'Rock Track 1',
    ]);
    expect(radio.items.at(-2)?.title).toBe('Indie Track 10');
    expect(radio.items.at(-1)?.title).toBe('Rock Track 10');
    expect(radio.items.every((item) => item.artists[0]?.id === 'any-artist')).toBe(true);
    const searchUrls = fetchFn.mock.calls
      .map(([input]) => new URL(String(input)))
      .filter((url) => url.pathname === '/v1/search');
    expect(searchUrls).toHaveLength(4);
    expect(searchUrls.every((url) => url.searchParams.get('q')?.startsWith('genre:'))).toBe(
      true,
    );
    expect(searchUrls.map((url) => url.searchParams.get('offset')).sort()).toEqual([
      '0',
      '0',
      '10',
      '10',
    ]);

    const musicBrainzRadio = await adapter.getRadioTracks(
      user.id,
      'bbbbbbbbbbbbbbbbbbbbbb',
      'cccccccccccccccccccccc',
    );
    expect(musicBrainzRadio.genreSource).toBe('musicbrainz');
    expect(musicBrainzRadio.genres).toEqual(['alternative rock']);
    expect(musicBrainzRadio.items).toHaveLength(11);
    const musicBrainzRequests = fetchFn.mock.calls
      .map(([input]) => new URL(String(input)))
      .filter((url) => url.hostname === 'musicbrainz.org');
    expect(musicBrainzRequests).toHaveLength(2);
    expect(
      fetchFn.mock.calls.filter(
        ([input]) => new URL(String(input)).pathname === '/v1/search',
      ),
    ).toHaveLength(6);

    const broadRadio = await adapter.getRadioTracks(
      user.id,
      'bbbbbbbbbbbbbbbbbbbbbb',
      'dddddddddddddddddddddd',
    );
    expect(broadRadio.genreSource).toBe('broad');
    expect(broadRadio.genres).toEqual(['pop', 'rock', 'indie']);
    expect(broadRadio.items.length).toBeGreaterThanOrEqual(10);
    expect(
      fetchFn.mock.calls.filter(
        ([input]) => new URL(String(input)).pathname === '/v1/search',
      ),
    ).toHaveLength(10);
  });
});
