import { and, eq } from 'drizzle-orm';
import type {
  AlbumSearchDto,
  ArtistSearchDto,
  RadioGenreSource,
  TrackArtist,
  TrackDto,
} from '@twotune/shared';
import type { AppEnv } from '../../config/env.js';
import type { AppDatabase } from '../../db/client.js';
import { externalConnections } from '../../db/schema.js';
import { decryptSecret, encryptSecret } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';

export const SPOTIFY_SCOPES = 'user-read-private';
const BROAD_RADIO_GENRES = ['pop', 'rock', 'indie'] as const;
const MUSICBRAINZ_BASE_URL = 'https://musicbrainz.org/ws/2';
const MUSICBRAINZ_USER_AGENT = 'TwoTune/0.1.0 (https://twotunes.staines.in)';
const MUSICBRAINZ_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MUSICBRAINZ_NEGATIVE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MUSICBRAINZ_ERROR_CACHE_TTL_MS = 5 * 60 * 1000;

type SpotifySearchResult =
  | { type: 'track'; items: TrackDto[]; total?: number }
  | { type: 'album'; items: AlbumSearchDto[]; total?: number }
  | { type: 'artist'; items: ArtistSearchDto[]; total?: number };

export interface SpotifyAdapter {
  exchangeCode(code: string, codeVerifier: string): Promise<{
    accessToken: string;
    refreshToken?: string;
    expiresIn: number;
    scope: string;
  }>;
  getMe(accessToken: string): Promise<{
    id: string;
    displayName: string | null;
    avatarUrl: string | null;
  }>;
  search(
    userId: string,
    params: { q: string; type: 'track' | 'album' | 'artist'; limit: number; offset?: number },
  ): Promise<SpotifySearchResult>;
  getTrack(userId: string, spotifyTrackId: string): Promise<TrackDto>;
  getAlbumTracks(userId: string, spotifyAlbumId: string): Promise<TrackDto[]>;
  getArtistTracks(userId: string, spotifyArtistId: string): Promise<TrackDto[]>;
  getRadioTracks(
    userId: string,
    spotifyArtistId: string,
    spotifyTrackId?: string,
  ): Promise<{ genres: string[]; items: TrackDto[]; genreSource: RadioGenreSource }>;
}

interface RawSpotifyImage {
  url: string;
  width: number | null;
  height: number | null;
}

interface RawSpotifyArtist {
  id: string;
  name: string;
  genres?: string[];
  images?: RawSpotifyImage[];
  external_urls?: { spotify?: string };
}

interface RawSpotifyAlbum {
  id: string;
  name: string;
  artists: RawSpotifyArtist[];
  images?: RawSpotifyImage[];
  release_date?: string;
  total_tracks?: number;
  external_urls?: { spotify?: string };
}

interface RawSpotifyTrack {
  id: string;
  name: string;
  artists: RawSpotifyArtist[];
  album?: RawSpotifyAlbum;
  duration_ms: number;
  explicit?: boolean;
  uri?: string;
  external_urls?: { spotify?: string };
  external_ids?: { isrc?: string };
}

function pickArtwork(images?: RawSpotifyImage[]): string | null {
  if (!images || images.length === 0) return null;
  // Prefer medium-high resolution (around 300px-640px)
  const sorted = [...images].sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
  return sorted[0]?.url ?? null;
}

function mapArtists(artists: RawSpotifyArtist[]): TrackArtist[] {
  return artists.map((a) => ({ id: a.id, name: a.name }));
}

function mapTrack(raw: RawSpotifyTrack, fallbackAlbum?: RawSpotifyAlbum): TrackDto {
  const album = raw.album ?? fallbackAlbum;
  const mappedArtists = mapArtists(raw.artists ?? []);
  return {
    spotifyTrackId: raw.id,
    title: raw.name,
    artists: mappedArtists,
    primaryArtistName: mappedArtists[0]?.name ?? 'Unknown Artist',
    albumId: album?.id ?? '',
    albumName: album?.name ?? 'Single',
    artworkUrl: pickArtwork(album?.images),
    durationMs: raw.duration_ms,
    explicit: Boolean(raw.explicit),
    spotifyUrl:
      raw.external_urls?.spotify ?? `https://open.spotify.com/track/${raw.id}`,
    spotifyUri: raw.uri ?? `spotify:track:${raw.id}`,
  };
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface MusicBrainzGenre {
  name: string;
  count?: number;
}

interface MusicBrainzRecordingSearch {
  recordings?: Array<{ id?: string }>;
}

interface MusicBrainzRecording {
  genres?: MusicBrainzGenre[];
}

const musicBrainzGenreCache = new Map<string, CacheEntry<string[]>>();
const musicBrainzGenreInflight = new Map<string, Promise<string[]>>();
let musicBrainzRequestQueue: Promise<void> = Promise.resolve();
let musicBrainzLastRequestAt = 0;

async function musicBrainzGet<T>(
  fetchFn: typeof fetch,
  url: string,
): Promise<T> {
  const request = musicBrainzRequestQueue.then(async () => {
    const waitMs = Math.max(0, 1000 - (Date.now() - musicBrainzLastRequestAt));
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      musicBrainzLastRequestAt = Date.now();
      const response = await fetchFn(url, {
        headers: { 'User-Agent': MUSICBRAINZ_USER_AGENT },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`MusicBrainz returned status ${response.status}.`);
      }
      return (await response.json()) as T;
    } finally {
      clearTimeout(timeout);
    }
  });
  musicBrainzRequestQueue = request.then(
    () => undefined,
    () => undefined,
  );
  return request;
}

function getMusicBrainzGenres(
  isrc: string,
  fetchFn: typeof fetch,
): Promise<string[]> {
  const cacheEntry = musicBrainzGenreCache.get(isrc);
  if (cacheEntry && cacheEntry.expiresAt > Date.now()) {
    return Promise.resolve(cacheEntry.value);
  }
  const existingRequest = musicBrainzGenreInflight.get(isrc);
  if (existingRequest) return existingRequest;

  const lookup = (async () => {
    const searchParams = new URLSearchParams({
      query: `isrc:${isrc}`,
      limit: '1',
      fmt: 'json',
    });
    const search = await musicBrainzGet<MusicBrainzRecordingSearch>(
      fetchFn,
      `${MUSICBRAINZ_BASE_URL}/recording?${searchParams.toString()}`,
    );
    const recordingId = search.recordings?.[0]?.id;
    if (!recordingId || !/^[0-9a-f-]{36}$/i.test(recordingId)) return [];

    const genreParams = new URLSearchParams({ inc: 'genres', fmt: 'json' });
    const recording = await musicBrainzGet<MusicBrainzRecording>(
      fetchFn,
      `${MUSICBRAINZ_BASE_URL}/recording/${recordingId}?${genreParams.toString()}`,
    );
    return [
      ...new Set(
        (recording.genres ?? [])
          .filter((genre) => typeof genre.name === 'string')
          .sort((left, right) => (right.count ?? 0) - (left.count ?? 0))
          .map((genre) => genre.name.trim().toLowerCase())
          .filter((genre) => genre.length > 0 && genre.length <= 60),
      ),
    ].slice(0, 3);
  })();
  const cacheGenres = (genres: string[], ttlMs: number) => {
    if (musicBrainzGenreCache.size > 5000) musicBrainzGenreCache.clear();
    musicBrainzGenreCache.set(isrc, {
      value: genres,
      expiresAt: Date.now() + ttlMs,
    });
    return genres;
  };
  const pending = lookup
    .then((genres) =>
      cacheGenres(
        genres,
        genres.length > 0
          ? MUSICBRAINZ_CACHE_TTL_MS
          : MUSICBRAINZ_NEGATIVE_CACHE_TTL_MS,
      ),
    )
    .catch((error: unknown) => {
      console.warn('Could not retrieve genre tags from MusicBrainz.', error);
      return cacheGenres([], MUSICBRAINZ_ERROR_CACHE_TTL_MS);
    })
    .finally(() => {
      musicBrainzGenreInflight.delete(isrc);
    });

  musicBrainzGenreInflight.set(isrc, pending);
  return pending;
}

export class HttpSpotifyAdapter implements SpotifyAdapter {
  private readonly inflightRefreshes = new Map<string, Promise<string>>();
  private readonly trackIsrcCache = new Map<string, CacheEntry<string | null>>();
  private readonly searchCache = new Map<
    string,
    CacheEntry<SpotifySearchResult>
  >();

  constructor(
    private readonly db: AppDatabase,
    private readonly env: AppEnv,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private assertConfigured(): void {
    if (!this.env.SPOTIFY_CLIENT_ID || !this.env.SPOTIFY_CLIENT_SECRET) {
      throw new AppError(
        503,
        'SPOTIFY_NOT_CONFIGURED',
        'Spotify API credentials are not configured on the server.',
      );
    }
  }

  async exchangeCode(code: string, codeVerifier: string) {
    this.assertConfigured();
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.env.SPOTIFY_REDIRECT_URI,
      client_id: this.env.SPOTIFY_CLIENT_ID,
      code_verifier: codeVerifier,
    });

    const basicAuth = Buffer.from(
      `${this.env.SPOTIFY_CLIENT_ID}:${this.env.SPOTIFY_CLIENT_SECRET}`,
    ).toString('base64');

    const res = await this.fetchFn('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new AppError(502, 'SPOTIFY_OAUTH_FAILED', 'Failed to exchange Spotify OAuth code.', {
        status: res.status,
        detail: text.slice(0, 300),
      });
    }

    const json = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
      scope: string;
    };

    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token,
      expiresIn: json.expires_in,
      scope: json.scope,
    };
  }

  async getMe(accessToken: string) {
    const res = await this.fetchFn('https://api.spotify.com/v1/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      const forbidden = res.status === 403;
      throw new AppError(
        502,
        'SPOTIFY_PROFILE_FAILED',
        forbidden
          ? 'Spotify denied access to the profile. Confirm this Spotify account is authorized for the app and reconnect it.'
          : 'Could not read Spotify profile.',
        {
          spotifyStatus: res.status,
          requiredScope: 'user-read-private',
          ...(forbidden
            ? {
                nextStep:
                  'In the Spotify Developer Dashboard, add this exact account to the app’s allowed users, then reconnect and approve the requested profile access.',
              }
            : {}),
        },
      );
    }
    const json = (await res.json()) as {
      id: string;
      display_name?: string | null;
      images?: RawSpotifyImage[];
    };
    return {
      id: json.id,
      displayName: json.display_name ?? null,
      avatarUrl: pickArtwork(json.images),
    };
  }

  private async getValidAccessToken(userId: string): Promise<string> {
    this.assertConfigured();

    const rows = await this.db
      .select()
      .from(externalConnections)
      .where(
        and(
          eq(externalConnections.userId, userId),
          eq(externalConnections.provider, 'spotify'),
        ),
      )
      .limit(1);

    const conn = rows[0];
    if (!conn) {
      throw new AppError(
        403,
        'SPOTIFY_NOT_CONNECTED',
        'Connect your Spotify account to search and share tracks.',
      );
    }

    if (conn.status === 'revoked') {
      throw new AppError(
        403,
        'SPOTIFY_RECONNECT_REQUIRED',
        'Your Spotify connection was revoked. Please reconnect in Settings.',
      );
    }

    const expiresAtMs = conn.tokenExpiresAt?.getTime() ?? 0;
    if (Date.now() + 60_000 < expiresAtMs) {
      return decryptSecret(conn.accessTokenEnc, this.env.SPOTIFY_TOKEN_ENCRYPTION_KEY);
    }

    if (!conn.refreshTokenEnc) {
      await this.markRevoked(conn.id);
      throw new AppError(
        403,
        'SPOTIFY_RECONNECT_REQUIRED',
        'Your Spotify session expired. Please reconnect in Settings.',
      );
    }

    const existingPromise = this.inflightRefreshes.get(userId);
    if (existingPromise) {
      return existingPromise;
    }

    const refreshPromise = this.refreshConnectionToken(
      conn.id,
      decryptSecret(conn.refreshTokenEnc, this.env.SPOTIFY_TOKEN_ENCRYPTION_KEY),
    ).finally(() => {
      this.inflightRefreshes.delete(userId);
    });

    this.inflightRefreshes.set(userId, refreshPromise);
    return refreshPromise;
  }

  private async markRevoked(connectionId: string): Promise<void> {
    await this.db
      .update(externalConnections)
      .set({ status: 'revoked', updatedAt: new Date() })
      .where(eq(externalConnections.id, connectionId));
  }

  private async refreshConnectionToken(
    connectionId: string,
    refreshToken: string,
  ): Promise<string> {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: this.env.SPOTIFY_CLIENT_ID,
    });

    const basicAuth = Buffer.from(
      `${this.env.SPOTIFY_CLIENT_ID}:${this.env.SPOTIFY_CLIENT_SECRET}`,
    ).toString('base64');

    const res = await this.fetchFn('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });

    if (!res.ok) {
      if (res.status === 400 || res.status === 401) {
        await this.markRevoked(connectionId);
        throw new AppError(
          403,
          'SPOTIFY_RECONNECT_REQUIRED',
          'Your Spotify authorization is no longer valid. Please reconnect in Settings.',
        );
      }
      throw new AppError(502, 'SPOTIFY_REFRESH_FAILED', 'Could not refresh Spotify session.');
    }

    const json = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
    };

    const nextExpiresAt = new Date(Date.now() + json.expires_in * 1000);
    await this.db
      .update(externalConnections)
      .set({
        accessTokenEnc: encryptSecret(
          json.access_token,
          this.env.SPOTIFY_TOKEN_ENCRYPTION_KEY,
        ),
        ...(json.refresh_token
          ? {
              refreshTokenEnc: encryptSecret(
                json.refresh_token,
                this.env.SPOTIFY_TOKEN_ENCRYPTION_KEY,
              ),
            }
          : {}),
        tokenExpiresAt: nextExpiresAt,
        status: 'active',
        updatedAt: new Date(),
      })
      .where(eq(externalConnections.id, connectionId));

    return json.access_token;
  }

  private async spotifyGet<T>(userId: string, path: string): Promise<T> {
    const token = await this.getValidAccessToken(userId);
    const res = await this.fetchFn(`https://api.spotify.com/v1${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.status === 401) {
      await this.db
        .update(externalConnections)
        .set({ status: 'revoked', updatedAt: new Date() })
        .where(
          and(
            eq(externalConnections.userId, userId),
            eq(externalConnections.provider, 'spotify'),
          ),
        );
      throw new AppError(
        403,
        'SPOTIFY_RECONNECT_REQUIRED',
        'Spotify rejected the access token. Please reconnect in Settings.',
      );
    }

    if (res.status === 429) {
      const retryAfter = res.headers.get('retry-after');
      const bodyText = await res.text().catch(() => '');
      const isQuotaExceeded = bodyText.includes('QUOTA_EXCEEDED');
      throw new AppError(
        429,
        isQuotaExceeded ? 'SPOTIFY_QUOTA_EXCEEDED' : 'SPOTIFY_RATE_LIMITED',
        isQuotaExceeded
          ? 'Spotify API daily/app quota has been reached. Try again later.'
          : 'Spotify is rate-limiting requests right now. Please wait a moment.',
        retryAfter ? { retryAfterSeconds: Number(retryAfter) || 5 } : undefined,
      );
    }

    if (res.status === 404) {
      throw new AppError(404, 'SPOTIFY_RESOURCE_NOT_FOUND', 'Spotify item not found.');
    }

    if (!res.ok) {
      const details: Record<string, unknown> = {
        spotifyStatus: res.status,
        spotifyEndpoint: path.split('?')[0],
      };
      const spotifyTraceId = res.headers.get('spotify-trace-id');
      if (spotifyTraceId) details.spotifyTraceId = spotifyTraceId;

      throw new AppError(
        502,
        'SPOTIFY_API_ERROR',
        `Spotify API returned status ${res.status}.`,
        details,
      );
    }

    return (await res.json()) as T;
  }

  async search(
    userId: string,
    params: {
      q: string;
      type: 'track' | 'album' | 'artist';
      limit: number;
      offset?: number;
    },
  ) {
    const clampedLimit = Math.min(Math.max(params.limit, 1), 10);
    const clampedOffset = Math.min(Math.max(params.offset ?? 0, 0), 1000 - clampedLimit);
    const cacheKey = `${params.type}:${clampedLimit}:${clampedOffset}:${params.q.toLowerCase()}`;
    const cached = this.searchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const qs = new URLSearchParams({
      q: params.q,
      type: params.type,
      limit: String(clampedLimit),
      offset: String(clampedOffset),
    });

    const data = await this.spotifyGet<{
      tracks?: { items: RawSpotifyTrack[]; total?: number };
      albums?: { items: RawSpotifyAlbum[]; total?: number };
      artists?: { items: RawSpotifyArtist[]; total?: number };
    }>(userId, `/search?${qs.toString()}`);

    let result: SpotifySearchResult;

    if (params.type === 'track') {
      result = {
        type: 'track',
        items: (data.tracks?.items ?? []).filter(Boolean).map((t) => mapTrack(t)),
        total: data.tracks?.total,
      };
    } else if (params.type === 'album') {
      result = {
        type: 'album',
        items: (data.albums?.items ?? []).filter(Boolean).map((a) => ({
          spotifyAlbumId: a.id,
          name: a.name,
          artists: mapArtists(a.artists ?? []),
          artworkUrl: pickArtwork(a.images),
          releaseDate: a.release_date ?? '',
          totalTracks: a.total_tracks ?? 0,
          spotifyUrl:
            a.external_urls?.spotify ?? `https://open.spotify.com/album/${a.id}`,
        })),
        total: data.albums?.total,
      };
    } else {
      result = {
        type: 'artist',
        items: (data.artists?.items ?? []).filter(Boolean).map((a) => ({
          spotifyArtistId: a.id,
          name: a.name,
          artworkUrl: pickArtwork(a.images),
          spotifyUrl:
            a.external_urls?.spotify ?? `https://open.spotify.com/artist/${a.id}`,
        })),
        total: data.artists?.total,
      };
    }

    if (this.searchCache.size > 200) {
      this.searchCache.clear();
    }
    this.searchCache.set(cacheKey, {
      value: result,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    return result;
  }

  async getTrack(userId: string, spotifyTrackId: string): Promise<TrackDto> {
    const raw = await this.spotifyGet<RawSpotifyTrack>(userId, `/tracks/${spotifyTrackId}`);
    return mapTrack(raw);
  }

  async getAlbumTracks(userId: string, spotifyAlbumId: string): Promise<TrackDto[]> {
    const album = await this.spotifyGet<RawSpotifyAlbum>(userId, `/albums/${spotifyAlbumId}`);
    const page = await this.spotifyGet<{ items: RawSpotifyTrack[] }>(
      userId,
      `/albums/${spotifyAlbumId}/tracks?limit=50`,
    );
    return (page.items ?? []).filter(Boolean).map((t) => mapTrack(t, album));
  }

  private async searchTrackPages(
    userId: string,
    query: string,
    maxPages = 5,
  ): Promise<TrackDto[]> {
    const items: TrackDto[] = [];
    let total = Number.POSITIVE_INFINITY;
    for (let page = 0; page < maxPages && page * 10 < total; page += 1) {
      const result = await this.search(userId, {
        q: query,
        type: 'track',
        limit: 10,
        offset: page * 10,
      });
      if (result.type !== 'track') break;
      items.push(...result.items);
      total = result.total ?? page * 10 + result.items.length;
      if (result.items.length < 10) break;
    }
    return items;
  }

  private async searchRadioGenres(userId: string, genres: string[]) {
    const genreResults = await Promise.all(
      genres.map((genre) =>
        this.searchTrackPages(userId, `genre:"${genre.replace(/"/g, '')}"`, 3),
      ),
    );
    const items: TrackDto[] = [];
    const seen = new Set<string>();
    for (let index = 0; index < 30; index += 1) {
      for (const tracks of genreResults) {
        const track = tracks[index];
        if (track && !seen.has(track.spotifyTrackId)) {
          seen.add(track.spotifyTrackId);
          items.push(track);
        }
      }
    }
    return items;
  }

  private async getTrackIsrc(userId: string, spotifyTrackId: string): Promise<string | null> {
    const cached = this.trackIsrcCache.get(spotifyTrackId);
    if (cached && cached.expiresAt > Date.now()) return cached.value;

    const track = await this.spotifyGet<RawSpotifyTrack>(
      userId,
      `/tracks/${spotifyTrackId}`,
    );
    const isrc = track.external_ids?.isrc?.trim().toUpperCase() ?? null;
    const value = isrc && /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(isrc) ? isrc : null;
    if (this.trackIsrcCache.size > 5000) this.trackIsrcCache.clear();
    this.trackIsrcCache.set(spotifyTrackId, {
      value,
      expiresAt: Date.now() + MUSICBRAINZ_CACHE_TTL_MS,
    });
    return value;
  }

  async getRadioTracks(
    userId: string,
    spotifyArtistId: string,
    spotifyTrackId?: string,
  ) {
    const artist = await this.spotifyGet<RawSpotifyArtist>(
      userId,
      `/artists/${spotifyArtistId}`,
    );
    let genres = [
      ...new Set(
        (artist.genres ?? [])
          .map((genre) => genre.trim().toLowerCase())
          .filter(Boolean),
      ),
    ].slice(0, 3);

    let genreSource: RadioGenreSource = 'spotify';
    if (genres.length === 0 && spotifyTrackId) {
      try {
        const isrc = await this.getTrackIsrc(userId, spotifyTrackId);
        if (isrc) {
          genres = await getMusicBrainzGenres(isrc, this.fetchFn);
          if (genres.length > 0) genreSource = 'musicbrainz';
        }
      } catch (error) {
        console.warn('Could not read the selected Spotify track ISRC.', error);
      }
    }

    if (genres.length === 0) {
      genres = [...BROAD_RADIO_GENRES];
      genreSource = 'broad';
    }

    let items = await this.searchRadioGenres(userId, genres);
    if (items.length < 10 && genreSource !== 'broad') {
      genres = [...BROAD_RADIO_GENRES];
      genreSource = 'broad';
      items = await this.searchRadioGenres(userId, genres);
    }

    return { genres, items, genreSource };
  }

  async getArtistTracks(userId: string, spotifyArtistId: string): Promise<TrackDto[]> {
    const artist = await this.spotifyGet<RawSpotifyArtist>(userId, `/artists/${spotifyArtistId}`);
    const genres = [
      ...new Set((artist.genres ?? []).map((genre) => genre.trim()).filter(Boolean)),
    ].slice(0, 3);
    const [artistTracks, ...genreResults] = await Promise.all([
      this.searchTrackPages(userId, artist.name),
      ...genres.map((genre) =>
        this.search(userId, {
          q: `genre:"${genre.replace(/"/g, '')}"`,
          type: 'track',
          limit: 50,
        }),
      ),
    ]);
    const genreTracks = genreResults.map((result) => (result.type === 'track' ? result.items : []));
    const items: TrackDto[] = [];
    const seen = new Set<string>();
    for (let index = 0; index < 50; index += 1) {
      for (const tracks of genreTracks) {
        const track = tracks[index];
        if (track && !seen.has(track.spotifyTrackId)) {
          seen.add(track.spotifyTrackId);
          items.push(track);
        }
      }
    }
    for (const track of artistTracks) {
      if (
        track.artists.some((trackArtist) => trackArtist.id === artist.id) &&
        !seen.has(track.spotifyTrackId)
      ) {
        seen.add(track.spotifyTrackId);
        items.push(track);
      }
    }
    return items;
  }
}
