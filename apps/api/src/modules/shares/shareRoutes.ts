import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, inArray, lt } from 'drizzle-orm';
import {
  createCommentSchema,
  createShareSchema,
  feedQuerySchema,
  toggleReactionSchema,
  type AvatarColor,
  type FeedItemDto,
  type SpaceSseEvent,
} from '@twotune/shared';
import type { AppDatabase } from '../../db/client.js';
import {
  collectionItems,
  collections,
  shareComments,
  shareReactions,
  shares,
  tracks,
  users,
} from '../../db/schema.js';
import type { SpotifyAdapter } from '../../integrations/spotify/spotifyClient.js';
import { createAuthGuards } from '../../middleware/auth.js';
import { AppError } from '../../utils/errors.js';
import type { PushService } from '../notifications/pushService.js';
import type { SpaceEventHub } from '../spaces/spaceEvents.js';
import { aggregateReactions, hydrateSharesByIds } from './shareQueries.js';

export function registerShareRoutes(
  app: FastifyInstance,
  deps: {
    db: AppDatabase;
    spotify: SpotifyAdapter;
    spaceEvents: SpaceEventHub;
    pushService: PushService;
  },
): void {
  const { db, spotify, spaceEvents, pushService } = deps;
  const { requireSpace } = createAuthGuards(db);

  app.post('/api/shares', { preHandler: [requireSpace] }, async (request, reply) => {
    const parsed = createShareSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid share payload.', {
        issues: parsed.error.flatten(),
      });
    }

    const user = request.authUser!;
    const { spaceId } = request.spaceContext!;
    const { spotifyTrackId, note, collectionIds } = parsed.data;

    // Look up cached track first to avoid unnecessary Spotify calls
    let trackRow = (
      await db
        .select()
        .from(tracks)
        .where(eq(tracks.spotifyTrackId, spotifyTrackId))
        .limit(1)
    )[0];

    if (!trackRow) {
      const dto = await spotify.getTrack(user.id, spotifyTrackId);
      const [inserted] = await db
        .insert(tracks)
        .values({
          spotifyTrackId: dto.spotifyTrackId,
          title: dto.title,
          artists: dto.artists,
          primaryArtistName: dto.primaryArtistName,
          albumId: dto.albumId,
          albumName: dto.albumName,
          artworkUrl: dto.artworkUrl,
          durationMs: dto.durationMs,
          explicit: dto.explicit,
          spotifyUrl: dto.spotifyUrl,
          spotifyUri: dto.spotifyUri,
        })
        .onConflictDoUpdate({
          target: tracks.spotifyTrackId,
          set: {
            title: dto.title,
            artworkUrl: dto.artworkUrl,
            updatedAt: new Date(),
          },
        })
        .returning();
      trackRow = inserted;
    }

    if (!trackRow) {
      throw new AppError(500, 'TRACK_SAVE_FAILED', 'Could not save track metadata.');
    }

    const shareId = await db.transaction(async (tx) => {
      if (collectionIds && collectionIds.length > 0) {
        const ownedCollections = await tx
          .select({ id: collections.id })
          .from(collections)
          .where(
            and(
              eq(collections.spaceId, spaceId),
              inArray(collections.id, collectionIds),
            ),
          );
        if (ownedCollections.length !== collectionIds.length) {
          throw new AppError(404, 'COLLECTION_NOT_FOUND', 'One or more collections do not exist.');
        }
      }

      const [created] = await tx
        .insert(shares)
        .values({
          spaceId,
          sharedByUserId: user.id,
          trackId: trackRow.id,
          note: note ?? null,
        })
        .returning();

      if (!created) {
        throw new AppError(500, 'SHARE_CREATE_FAILED', 'Could not share track.');
      }

      if (collectionIds && collectionIds.length > 0) {
        for (const collectionId of collectionIds) {
          await tx
            .insert(collectionItems)
            .values({
              spaceId,
              collectionId,
              shareId: created.id,
              trackId: trackRow.id,
              addedByUserId: user.id,
            })
            .onConflictDoNothing();
        }
      }

      return created.id;
    });

    const hydrated = await hydrateSharesByIds(db, spaceId, [shareId], user.id);
    const share = hydrated.get(shareId);

    spaceEvents.emit(spaceId, { type: 'share:created', shareId });

    void pushService.notifySpaceMembers(spaceId, user.id, {
      title: `${user.displayName} shared ${trackRow.title}`,
      body: note ? `"${note}"` : `by ${trackRow.primaryArtistName}`,
      url: `/shares/${shareId}`,
    });

    return reply.status(201).send({ share });
  });

  app.get('/api/feed', { preHandler: [requireSpace] }, async (request) => {
    const parsed = feedQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid feed query parameters.');
    }

    const user = request.authUser!;
    const { spaceId } = request.spaceContext!;
    const { cursor, limit, filter } = parsed.data;
    const cursorDate = cursor ? new Date(cursor) : null;
    if (cursor && Number.isNaN(cursorDate?.getTime())) {
      throw new AppError(400, 'INVALID_CURSOR', 'Invalid pagination cursor.');
    }

    const items: FeedItemDto[] = [];

    if (filter === 'all' || filter === 'shares') {
      const shareRows = await db
        .select({ id: shares.id, createdAt: shares.createdAt })
        .from(shares)
        .where(
          cursorDate
            ? and(eq(shares.spaceId, spaceId), lt(shares.createdAt, cursorDate))
            : eq(shares.spaceId, spaceId),
        )
        .orderBy(desc(shares.createdAt), desc(shares.id))
        .limit(limit + 1);

      const shareIds = shareRows.slice(0, limit).map((r) => r.id);
      const hydrated = await hydrateSharesByIds(db, spaceId, shareIds, user.id);

      for (const row of shareRows.slice(0, limit)) {
        const share = hydrated.get(row.id);
        if (share) {
          items.push({
            id: `share:${share.id}`,
            activityType: 'share',
            createdAt: share.createdAt,
            actor: share.sharedBy,
            share,
          });
        }
      }
    }

    if (filter === 'all' || filter === 'collections') {
      const colRows = await db
        .select({
          itemId: collectionItems.id,
          shareId: collectionItems.shareId,
          addedAt: collectionItems.addedAt,
          actorId: users.id,
          actorName: users.displayName,
          actorColor: users.avatarColor,
          collectionId: collections.id,
          collectionTitle: collections.title,
          collectionEmoji: collections.emoji,
          trackId: tracks.id,
          spotifyTrackId: tracks.spotifyTrackId,
          title: tracks.title,
          artists: tracks.artists,
          primaryArtistName: tracks.primaryArtistName,
          albumId: tracks.albumId,
          albumName: tracks.albumName,
          artworkUrl: tracks.artworkUrl,
          durationMs: tracks.durationMs,
          explicit: tracks.explicit,
          spotifyUrl: tracks.spotifyUrl,
          spotifyUri: tracks.spotifyUri,
          shareCreatedAt: shares.createdAt,
        })
        .from(collectionItems)
        .innerJoin(users, eq(collectionItems.addedByUserId, users.id))
        .innerJoin(collections, eq(collectionItems.collectionId, collections.id))
        .innerJoin(tracks, eq(collectionItems.trackId, tracks.id))
        .innerJoin(shares, eq(collectionItems.shareId, shares.id))
        .where(
          cursorDate
            ? and(eq(collectionItems.spaceId, spaceId), lt(collectionItems.addedAt, cursorDate))
            : eq(collectionItems.spaceId, spaceId),
        )
        .orderBy(desc(collectionItems.addedAt))
        .limit(limit + 1);

      for (const row of colRows.slice(0, limit)) {
        // Avoid duplicating an item added simultaneously with the initial share in 'all' view
        if (
          filter === 'all' &&
          Math.abs(row.addedAt.getTime() - row.shareCreatedAt.getTime()) < 2000
        ) {
          continue;
        }
        items.push({
          id: `col:${row.itemId}`,
          activityType: 'collection_add',
          createdAt: row.addedAt.toISOString(),
          actor: {
            id: row.actorId,
            displayName: row.actorName,
            avatarColor: row.actorColor as AvatarColor,
          },
          collection: {
            id: row.collectionId,
            title: row.collectionTitle,
            emoji: row.collectionEmoji,
          },
          shareId: row.shareId,
          track: {
            id: row.trackId,
            spotifyTrackId: row.spotifyTrackId,
            title: row.title,
            artists: row.artists,
            primaryArtistName: row.primaryArtistName,
            albumId: row.albumId,
            albumName: row.albumName,
            artworkUrl: row.artworkUrl,
            durationMs: row.durationMs,
            explicit: row.explicit,
            spotifyUrl: row.spotifyUrl,
            spotifyUri: row.spotifyUri,
          },
        });
      }
    }

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const hasMore = items.length > limit;
    const pageItems = items.slice(0, limit);
    const nextCursor = hasMore ? pageItems[pageItems.length - 1]?.createdAt ?? null : null;

    return { items: pageItems, nextCursor };
  });

  app.get('/api/feed/stream', { preHandler: [requireSpace] }, async (request, reply) => {
    const { spaceId } = request.spaceContext!;

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const sendEvent = (event: SpaceSseEvent | { type: 'connected' }) => {
      reply.raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    };

    sendEvent({ type: 'connected' });

    const unsubscribe = spaceEvents.subscribe(spaceId, (event) => {
      sendEvent(event);
    });

    const heartbeat = setInterval(() => {
      reply.raw.write(': ping\n\n');
    }, 25_000);

    request.raw.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });

    return reply;
  });

  app.get('/api/shares/:shareId', { preHandler: [requireSpace] }, async (request) => {
    const { shareId } = request.params as { shareId: string };
    const { spaceId } = request.spaceContext!;
    const userId = request.authUser!.id;

    const hydrated = await hydrateSharesByIds(db, spaceId, [shareId], userId);
    const share = hydrated.get(shareId);
    if (!share) {
      throw new AppError(404, 'SHARE_NOT_FOUND', 'Shared song not found.');
    }

    const commentRows = await db
      .select({
        id: shareComments.id,
        shareId: shareComments.shareId,
        body: shareComments.body,
        createdAt: shareComments.createdAt,
        authorId: users.id,
        authorName: users.displayName,
        authorColor: users.avatarColor,
      })
      .from(shareComments)
      .innerJoin(users, eq(shareComments.userId, users.id))
      .where(and(eq(shareComments.shareId, shareId), eq(shareComments.spaceId, spaceId)))
      .orderBy(asc(shareComments.createdAt));

    return {
      share,
      comments: commentRows.map((c) => ({
        id: c.id,
        shareId: c.shareId,
        body: c.body,
        createdAt: c.createdAt.toISOString(),
        author: {
          id: c.authorId,
          displayName: c.authorName,
          avatarColor: c.authorColor as AvatarColor,
        },
      })),
    };
  });

  app.post(
    '/api/shares/:shareId/reactions',
    { preHandler: [requireSpace] },
    async (request) => {
      const { shareId } = request.params as { shareId: string };
      const parsed = toggleReactionSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Unsupported reaction emoji.');
      }

      const { spaceId } = request.spaceContext!;
      const user = request.authUser!;

      const shareRows = await db
        .select({ id: shares.id })
        .from(shares)
        .where(and(eq(shares.id, shareId), eq(shares.spaceId, spaceId)))
        .limit(1);

      if (!shareRows[0]) {
        throw new AppError(404, 'SHARE_NOT_FOUND', 'Shared song not found.');
      }

      const existing = await db
        .select({ id: shareReactions.id })
        .from(shareReactions)
        .where(
          and(
            eq(shareReactions.shareId, shareId),
            eq(shareReactions.userId, user.id),
            eq(shareReactions.emoji, parsed.data.emoji),
          ),
        )
        .limit(1);

      let active: boolean;
      if (existing[0]) {
        await db.delete(shareReactions).where(eq(shareReactions.id, existing[0].id));
        active = false;
      } else {
        await db.insert(shareReactions).values({
          spaceId,
          shareId,
          userId: user.id,
          emoji: parsed.data.emoji,
        });
        active = true;
      }

      const allReactions = await db
        .select({
          shareId: shareReactions.shareId,
          userId: shareReactions.userId,
          emoji: shareReactions.emoji,
        })
        .from(shareReactions)
        .where(eq(shareReactions.shareId, shareId));

      const reactions = aggregateReactions(allReactions, user.id).get(shareId) ?? [];

      spaceEvents.emit(spaceId, { type: 'reaction:toggled', shareId });

      return { active, reactions };
    },
  );

  app.post(
    '/api/shares/:shareId/comments',
    { preHandler: [requireSpace] },
    async (request, reply) => {
      const { shareId } = request.params as { shareId: string };
      const parsed = createCommentSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Comment cannot be empty.');
      }

      const { spaceId } = request.spaceContext!;
      const user = request.authUser!;

      const shareRows = await db
        .select({ id: shares.id, trackTitle: tracks.title })
        .from(shares)
        .innerJoin(tracks, eq(shares.trackId, tracks.id))
        .where(and(eq(shares.id, shareId), eq(shares.spaceId, spaceId)))
        .limit(1);

      const targetShare = shareRows[0];
      if (!targetShare) {
        throw new AppError(404, 'SHARE_NOT_FOUND', 'Shared song not found.');
      }

      const [created] = await db
        .insert(shareComments)
        .values({
          spaceId,
          shareId,
          userId: user.id,
          body: parsed.data.body,
        })
        .returning();

      if (!created) {
        throw new AppError(500, 'COMMENT_CREATE_FAILED', 'Could not post comment.');
      }

      spaceEvents.emit(spaceId, {
        type: 'comment:created',
        shareId,
        commentId: created.id,
      });

      void pushService.notifySpaceMembers(spaceId, user.id, {
        title: `${user.displayName} commented on ${targetShare.trackTitle}`,
        body: parsed.data.body.slice(0, 120),
        url: `/shares/${shareId}`,
      });

      return reply.status(201).send({
        comment: {
          id: created.id,
          shareId: created.shareId,
          body: created.body,
          createdAt: created.createdAt.toISOString(),
          author: {
            id: user.id,
            displayName: user.displayName,
            avatarColor: user.avatarColor as AvatarColor,
          },
        },
      });
    },
  );

  app.delete(
    '/api/shares/:shareId/comments/:commentId',
    { preHandler: [requireSpace] },
    async (request, reply) => {
      const { shareId, commentId } = request.params as {
        shareId: string;
        commentId: string;
      };
      const { spaceId } = request.spaceContext!;
      const user = request.authUser!;

      const rows = await db
        .select()
        .from(shareComments)
        .where(
          and(
            eq(shareComments.id, commentId),
            eq(shareComments.shareId, shareId),
            eq(shareComments.spaceId, spaceId),
          ),
        )
        .limit(1);

      const comment = rows[0];
      if (!comment) {
        throw new AppError(404, 'COMMENT_NOT_FOUND', 'Comment not found.');
      }

      if (comment.userId !== user.id) {
        throw new AppError(403, 'FORBIDDEN', 'You can only delete your own comments.');
      }

      await db.delete(shareComments).where(eq(shareComments.id, comment.id));

      spaceEvents.emit(spaceId, {
        type: 'comment:deleted',
        shareId,
        commentId: comment.id,
      });

      return reply.status(204).send();
    },
  );
}
