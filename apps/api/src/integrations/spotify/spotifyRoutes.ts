import type { FastifyInstance } from 'fastify';
import { and, desc, eq } from 'drizzle-orm';
import {
  parseSpotifyResource,
  spotifyRadioQuerySchema,
  spotifySearchQuerySchema,
} from '@twotune/shared';
import type { AppEnv } from '../../config/env.js';
import type { AppDatabase } from '../../db/client.js';
import {
  externalConnections,
  oauthStates,
  shares,
  tracks,
  users,
} from '../../db/schema.js';
import { createAuthGuards } from '../../middleware/auth.js';
import {
  createPkceChallenge,
  decryptSecret,
  encryptSecret,
  generateOpaqueToken,
  sha256Hex,
} from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';
import { SPOTIFY_SCOPES, type SpotifyAdapter } from './spotifyClient.js';

export function registerSpotifyRoutes(
  app: FastifyInstance,
  deps: { db: AppDatabase; env: AppEnv; spotify: SpotifyAdapter },
): void {
  const { db, env, spotify } = deps;
  const { requireAuth, requireSpace } = createAuthGuards(db);

  app.get('/api/integrations/spotify/connect', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
      throw new AppError(
        503,
        'SPOTIFY_NOT_CONFIGURED',
        'Spotify OAuth is not configured on the server. Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET.',
      );
    }

    const query = request.query as { redirectTo?: string };
    const redirectTo =
      query.redirectTo && query.redirectTo.startsWith('/') && !query.redirectTo.startsWith('//')
        ? query.redirectTo
        : '/settings';

    const state = generateOpaqueToken(24);
    const codeVerifier = generateOpaqueToken(48);
    const codeChallenge = createPkceChallenge(codeVerifier);

    await db.insert(oauthStates).values({
      userId: request.authUser!.id,
      provider: 'spotify',
      stateHash: sha256Hex(state),
      pkceVerifierEnc: encryptSecret(codeVerifier, env.SPOTIFY_TOKEN_ENCRYPTION_KEY),
      redirectTo,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: env.SPOTIFY_CLIENT_ID,
      scope: SPOTIFY_SCOPES,
      redirect_uri: env.SPOTIFY_REDIRECT_URI,
      state,
      code_challenge_method: 'S256',
      code_challenge: codeChallenge,
      show_dialog: 'true',
    });

    return reply.redirect(`https://accounts.spotify.com/authorize?${params.toString()}`);
  });

  app.get('/api/integrations/spotify/callback', { preHandler: [requireAuth] }, async (request, reply) => {
    const query = request.query as { code?: string; state?: string; error?: string };

    if (query.error) {
      return reply.redirect(`${env.APP_URL}/settings?spotify=denied`);
    }

    if (!query.code || !query.state) {
      return reply.redirect(`${env.APP_URL}/settings?spotify=error`);
    }

    const stateHash = sha256Hex(query.state);
    const rows = await db
      .select()
      .from(oauthStates)
      .where(
        and(
          eq(oauthStates.stateHash, stateHash),
          eq(oauthStates.userId, request.authUser!.id),
          eq(oauthStates.provider, 'spotify'),
        ),
      )
      .limit(1);

    const stateRow = rows[0];
    if (!stateRow || stateRow.expiresAt <= new Date()) {
      return reply.redirect(`${env.APP_URL}/settings?spotify=expired`);
    }

    // Consume state immediately so it cannot be replayed
    await db.delete(oauthStates).where(eq(oauthStates.id, stateRow.id));

    const codeVerifier = decryptSecret(
      stateRow.pkceVerifierEnc,
      env.SPOTIFY_TOKEN_ENCRYPTION_KEY,
    );

    const tokenResult = await spotify.exchangeCode(query.code, codeVerifier);
    const profile = await spotify.getMe(tokenResult.accessToken);

    const accessTokenEnc = encryptSecret(
      tokenResult.accessToken,
      env.SPOTIFY_TOKEN_ENCRYPTION_KEY,
    );
    const refreshTokenEnc = tokenResult.refreshToken
      ? encryptSecret(tokenResult.refreshToken, env.SPOTIFY_TOKEN_ENCRYPTION_KEY)
      : null;
    const tokenExpiresAt = new Date(Date.now() + tokenResult.expiresIn * 1000);

    await db
      .insert(externalConnections)
      .values({
        userId: request.authUser!.id,
        provider: 'spotify',
        providerUserId: profile.id,
        providerDisplayName: profile.displayName,
        providerAvatarUrl: profile.avatarUrl,
        accessTokenEnc,
        refreshTokenEnc,
        tokenExpiresAt,
        scopes: tokenResult.scope || SPOTIFY_SCOPES,
        status: 'active',
      })
      .onConflictDoUpdate({
        target: [externalConnections.userId, externalConnections.provider],
        set: {
          providerUserId: profile.id,
          providerDisplayName: profile.displayName,
          providerAvatarUrl: profile.avatarUrl,
          accessTokenEnc,
          ...(refreshTokenEnc ? { refreshTokenEnc } : {}),
          tokenExpiresAt,
          scopes: tokenResult.scope || SPOTIFY_SCOPES,
          status: 'active',
          updatedAt: new Date(),
        },
      });

    const target = stateRow.redirectTo || '/settings';
    const sep = target.includes('?') ? '&' : '?';
    return reply.redirect(`${env.APP_URL}${target}${sep}spotify=connected`);
  });

  app.delete('/api/integrations/spotify', { preHandler: [requireAuth] }, async (request, reply) => {
    await db
      .delete(externalConnections)
      .where(
        and(
          eq(externalConnections.userId, request.authUser!.id),
          eq(externalConnections.provider, 'spotify'),
        ),
      );
    return reply.status(204).send();
  });

  app.get('/api/spotify/search', { preHandler: [requireSpace] }, async (request) => {
    const parsed = spotifySearchQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid search query.', {
        issues: parsed.error.flatten(),
      });
    }

    return spotify.search(request.authUser!.id, parsed.data);
  });

  app.get('/api/spotify/radio', { preHandler: [requireSpace] }, async (request) => {
    const parsed = spotifyRadioQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid radio query.', {
        issues: parsed.error.flatten(),
      });
    }
    return spotify.getRadioTracks(
      request.authUser!.id,
      parsed.data.artistId,
      parsed.data.spotifyTrackId,
    );
  });

  app.get('/api/spotify/resolve-url', { preHandler: [requireSpace] }, async (request) => {
    const { url } = request.query as { url?: string };
    if (!url || !url.trim()) {
      throw new AppError(400, 'INVALID_SPOTIFY_URL', 'Please paste a Spotify URL or URI.');
    }

    const parsed = parseSpotifyResource(url);
    if (!parsed) {
      throw new AppError(
        400,
        'INVALID_SPOTIFY_URL',
        'That does not look like a valid Spotify track, album, or artist link.',
      );
    }

    if (parsed.kind === 'album') {
      const albumTracks = await spotify.getAlbumTracks(request.authUser!.id, parsed.id);
      return { kind: 'album', tracks: albumTracks };
    }

    if (parsed.kind === 'artist') {
      const artistTracks = await spotify.getArtistTracks(request.authUser!.id, parsed.id);
      return { kind: 'artist', tracks: artistTracks };
    }

    const track = await spotify.getTrack(request.authUser!.id, parsed.id);

    // Check if already shared in this space so UI can show a gentle hint
    const priorRows = await db
      .select({
        sharedAt: shares.createdAt,
        displayName: users.displayName,
      })
      .from(shares)
      .innerJoin(tracks, eq(shares.trackId, tracks.id))
      .innerJoin(users, eq(shares.sharedByUserId, users.id))
      .where(
        and(
          eq(shares.spaceId, request.spaceContext!.spaceId),
          eq(tracks.spotifyTrackId, track.spotifyTrackId),
        ),
      )
      .orderBy(desc(shares.createdAt));

    return {
      kind: 'track',
      track,
      alreadySharedCount: priorRows.length,
      lastShared: priorRows[0]
        ? {
            displayName: priorRows[0].displayName,
            sharedAt: priorRows[0].sharedAt.toISOString(),
          }
        : null,
    };
  });

  app.get('/api/spotify/albums/:albumId/tracks', { preHandler: [requireSpace] }, async (request) => {
    const { albumId } = request.params as { albumId: string };
    if (!/^[A-Za-z0-9]{22}$/.test(albumId)) {
      throw new AppError(400, 'INVALID_SPOTIFY_ID', 'Invalid Spotify album ID.');
    }
    const items = await spotify.getAlbumTracks(request.authUser!.id, albumId);
    return { items };
  });

  app.get('/api/spotify/artists/:artistId/tracks', { preHandler: [requireSpace] }, async (request) => {
    const { artistId } = request.params as { artistId: string };
    if (!/^[A-Za-z0-9]{22}$/.test(artistId)) {
      throw new AppError(400, 'INVALID_SPOTIFY_ID', 'Invalid Spotify artist ID.');
    }
    const items = await spotify.getArtistTracks(request.authUser!.id, artistId);
    return { items };
  });
}
