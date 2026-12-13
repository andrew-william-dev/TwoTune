import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { jamPlaybackSchema, jamQueueSchema } from '@twotune/shared';
import type { JamSessionDto, TrackDto } from '@twotune/shared';
import type { AppDatabase } from '../../db/client.js';
import { jamSessions, users } from '../../db/schema.js';
import { createAuthGuards } from '../../middleware/auth.js';
import { AppError } from '../../utils/errors.js';

async function getJamSession(
  db: AppDatabase,
  spaceId: string,
): Promise<JamSessionDto | null> {
  const rows = await db
    .select({
      spaceId: jamSessions.spaceId,
      hostUserId: jamSessions.hostUserId,
      hostDisplayName: users.displayName,
      currentTrack: jamSessions.currentTrack,
      upcoming: jamSessions.upcoming,
      isPlaying: jamSessions.isPlaying,
      revision: jamSessions.revision,
      updatedAt: jamSessions.updatedAt,
    })
    .from(jamSessions)
    .innerJoin(users, eq(jamSessions.hostUserId, users.id))
    .where(eq(jamSessions.spaceId, spaceId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  return {
    ...row,
    currentTrack: row.currentTrack as TrackDto | null,
    upcoming: row.upcoming as TrackDto[],
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function registerJamRoutes(
  app: FastifyInstance,
  deps: { db: AppDatabase },
): void {
  const { db } = deps;
  const { requireSpace } = createAuthGuards(db);

  app.get('/api/jam', { preHandler: [requireSpace] }, async (request) => {
    const { spaceId } = request.spaceContext!;
    return { jam: await getJamSession(db, spaceId) };
  });

  app.post('/api/jam/start', { preHandler: [requireSpace] }, async (request) => {
    const { spaceId } = request.spaceContext!;
    await db
      .insert(jamSessions)
      .values({ spaceId, hostUserId: request.authUser!.id })
      .onConflictDoNothing();
    return { jam: await getJamSession(db, spaceId) };
  });

  app.post('/api/jam/queue', { preHandler: [requireSpace] }, async (request) => {
    const parsed = jamQueueSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'INVALID_JAM_TRACK', 'Invalid track for the group queue.');
    }

    const { spaceId } = request.spaceContext!;
    const { track, position } = parsed.data;
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(jamSessions)
        .where(eq(jamSessions.spaceId, spaceId))
        .for('update')
        .limit(1);
      const session = rows[0];
      if (!session) {
        throw new AppError(404, 'JAM_NOT_ACTIVE', 'Start a group jam before adding songs.');
      }

      const upcoming = session.upcoming as TrackDto[];
      if (session.currentTrack?.spotifyTrackId === track.spotifyTrackId) {
        return;
      }
      const existingIndex = upcoming.findIndex(
        (queued) => queued.spotifyTrackId === track.spotifyTrackId,
      );
      if (existingIndex >= 0) {
        if (position === 'end' || existingIndex === 0) return;
        const reordered = [...upcoming];
        const [existingTrack] = reordered.splice(existingIndex, 1);
        if (existingTrack) reordered.unshift(existingTrack);
        await tx
          .update(jamSessions)
          .set({
            upcoming: reordered,
            revision: session.revision + 1,
            updatedAt: new Date(),
          })
          .where(eq(jamSessions.spaceId, spaceId));
        return;
      }
      if (upcoming.length >= 100) {
        throw new AppError(409, 'JAM_QUEUE_FULL', 'The group queue is full.');
      }

      await tx
        .update(jamSessions)
        .set({
          upcoming:
            position === 'next' ? [track, ...upcoming] : [...upcoming, track],
          revision: session.revision + 1,
          updatedAt: new Date(),
        })
        .where(eq(jamSessions.spaceId, spaceId));
    });

    return { jam: await getJamSession(db, spaceId) };
  });

  app.post('/api/jam/playback', { preHandler: [requireSpace] }, async (request) => {
    const parsed = jamPlaybackSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'INVALID_JAM_PLAYBACK', 'Invalid group playback update.');
    }

    const { spaceId } = request.spaceContext!;
    const userId = request.authUser!.id;
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(jamSessions)
        .where(eq(jamSessions.spaceId, spaceId))
        .for('update')
        .limit(1);
      const session = rows[0];
      if (!session) {
        throw new AppError(404, 'JAM_NOT_ACTIVE', 'There is no active group jam.');
      }
      if (session.hostUserId !== userId) {
        throw new AppError(
          403,
          'JAM_HOST_ONLY',
          'Only the group-jam host can control playback.',
        );
      }

      const track = parsed.data.track;
      if (!track && parsed.data.isPlaying && !session.currentTrack) {
        throw new AppError(
          400,
          'INVALID_JAM_PLAYBACK',
          'A track is required to start playback.',
        );
      }
      const upcoming = session.upcoming as TrackDto[];
      await tx
        .update(jamSessions)
        .set({
          ...(track
            ? {
                currentTrack: track,
                upcoming: upcoming.filter(
                  (queued) => queued.spotifyTrackId !== track.spotifyTrackId,
                ),
              }
            : {}),
          ...(parsed.data.clearUpcoming ? { upcoming: [] } : {}),
          isPlaying: parsed.data.isPlaying,
          revision: session.revision + 1,
          updatedAt: new Date(),
        })
        .where(eq(jamSessions.spaceId, spaceId));
    });

    return { jam: await getJamSession(db, spaceId) };
  });

  app.post('/api/jam/next', { preHandler: [requireSpace] }, async (request) => {
    const { spaceId } = request.spaceContext!;
    const userId = request.authUser!.id;
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(jamSessions)
        .where(eq(jamSessions.spaceId, spaceId))
        .for('update')
        .limit(1);
      const session = rows[0];
      if (!session) {
        throw new AppError(404, 'JAM_NOT_ACTIVE', 'There is no active group jam.');
      }
      if (session.hostUserId !== userId) {
        throw new AppError(
          403,
          'JAM_HOST_ONLY',
          'Only the group-jam host can skip tracks.',
        );
      }

      const upcoming = session.upcoming as TrackDto[];
      const [nextTrack, ...remaining] = upcoming;
      if (!nextTrack) {
        throw new AppError(409, 'JAM_QUEUE_EMPTY', 'The group queue is empty.');
      }

      await tx
        .update(jamSessions)
        .set({
          currentTrack: nextTrack,
          upcoming: remaining,
          isPlaying: true,
          revision: session.revision + 1,
          updatedAt: new Date(),
        })
        .where(eq(jamSessions.spaceId, spaceId));
    });

    return { jam: await getJamSession(db, spaceId) };
  });

  app.delete('/api/jam/queue', { preHandler: [requireSpace] }, async (request) => {
    const { spaceId } = request.spaceContext!;
    const userId = request.authUser!.id;
    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(jamSessions)
        .where(eq(jamSessions.spaceId, spaceId))
        .for('update')
        .limit(1);
      const session = rows[0];
      if (!session) {
        throw new AppError(404, 'JAM_NOT_ACTIVE', 'There is no active group jam.');
      }
      if (session.hostUserId !== userId) {
        throw new AppError(
          403,
          'JAM_HOST_ONLY',
          'Only the group-jam host can clear the queue.',
        );
      }

      await tx
        .update(jamSessions)
        .set({ upcoming: [], revision: session.revision + 1, updatedAt: new Date() })
        .where(eq(jamSessions.spaceId, spaceId));
    });

    return { jam: await getJamSession(db, spaceId) };
  });

  app.delete(
    '/api/jam',
    { preHandler: [requireSpace] },
    async (request, reply) => {
      const { spaceId } = request.spaceContext!;
      const userId = request.authUser!.id;
      await db.transaction(async (tx) => {
        const rows = await tx
          .select({ hostUserId: jamSessions.hostUserId })
          .from(jamSessions)
          .where(eq(jamSessions.spaceId, spaceId))
          .for('update')
          .limit(1);
        const session = rows[0];
        if (!session) return;
        if (session.hostUserId !== userId) {
          throw new AppError(
            403,
            'JAM_HOST_ONLY',
            'Only the group-jam host can end the jam.',
          );
        }
        await tx.delete(jamSessions).where(eq(jamSessions.spaceId, spaceId));
      });
      return reply.status(204).send();
    },
  );
}
