import type { FastifyInstance } from 'fastify';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import {
  addCollectionItemSchema,
  createCollectionSchema,
  updateCollectionSchema,
  type AvatarColor,
  type CollectionItemDto,
  type CollectionSummaryDto,
} from '@twotune/shared';
import type { AppDatabase } from '../../db/client.js';
import {
  collectionItems,
  collections,
  shares,
  tracks,
  users,
} from '../../db/schema.js';
import { createAuthGuards } from '../../middleware/auth.js';
import { AppError } from '../../utils/errors.js';
import { getCollectionBannerColumns, getCollectionBannerUrl } from './banner.js';
import type { SpaceEventHub } from '../spaces/spaceEvents.js';

export function registerCollectionRoutes(
  app: FastifyInstance,
  deps: { db: AppDatabase; spaceEvents: SpaceEventHub },
): void {
  const { db, spaceEvents } = deps;
  const { requireSpace } = createAuthGuards(db);

  app.get('/api/collections', { preHandler: [requireSpace] }, async (request) => {
    const { spaceId } = request.spaceContext!;

    const colRows = await db
      .select({
        id: collections.id,
        title: collections.title,
        description: collections.description,
        emoji: collections.emoji,
        bannerImageUrl: collections.bannerImageUrl,
        hasBannerImage: isNotNull(collections.bannerImageContentType),
        updatedAt: collections.updatedAt,
        creatorId: users.id,
        creatorName: users.displayName,
        creatorColor: users.avatarColor,
      })
      .from(collections)
      .innerJoin(users, eq(collections.createdByUserId, users.id))
      .where(eq(collections.spaceId, spaceId))
      .orderBy(desc(collections.updatedAt));

    const itemsRows = await db
      .select({
        collectionId: collectionItems.collectionId,
        artworkUrl: tracks.artworkUrl,
      })
      .from(collectionItems)
      .innerJoin(tracks, eq(collectionItems.trackId, tracks.id))
      .where(eq(collectionItems.spaceId, spaceId))
      .orderBy(desc(collectionItems.addedAt));

    const statsByCol = new Map<string, { count: number; artworks: string[] }>();
    for (const item of itemsRows) {
      const entry = statsByCol.get(item.collectionId) ?? { count: 0, artworks: [] };
      entry.count += 1;
      if (item.artworkUrl && entry.artworks.length < 4 && !entry.artworks.includes(item.artworkUrl)) {
        entry.artworks.push(item.artworkUrl);
      }
      statsByCol.set(item.collectionId, entry);
    }

    const result: CollectionSummaryDto[] = colRows.map((c) => {
      const stat = statsByCol.get(c.id);
      return {
        id: c.id,
        title: c.title,
        description: c.description,
        emoji: c.emoji,
        bannerImageUrl: getCollectionBannerUrl(
          c.id,
          c.bannerImageUrl,
          c.hasBannerImage ? 'image' : null,
          c.updatedAt,
        ),
        itemCount: stat?.count ?? 0,
        previewArtworks: stat?.artworks ?? [],
        updatedAt: c.updatedAt.toISOString(),
        createdBy: {
          id: c.creatorId,
          displayName: c.creatorName,
          avatarColor: c.creatorColor as AvatarColor,
        },
      };
    });

    return { collections: result };
  });

  app.post('/api/collections', { preHandler: [requireSpace] }, async (request, reply) => {
    const parsed = createCollectionSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid collection fields.', {
        issues: parsed.error.flatten(),
      });
    }

    const { spaceId } = request.spaceContext!;
    const user = request.authUser!;

    const [created] = await db
      .insert(collections)
      .values({
        spaceId,
        createdByUserId: user.id,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        emoji: parsed.data.emoji ?? null,
        ...getCollectionBannerColumns(parsed.data.bannerImage),
      })
      .returning();

    if (!created) {
      throw new AppError(500, 'COLLECTION_CREATE_FAILED', 'Could not create collection.');
    }

    spaceEvents.emit(spaceId, { type: 'collection:updated', collectionId: created.id });

    return reply.status(201).send({
      collection: {
        id: created.id,
        title: created.title,
        description: created.description,
        emoji: created.emoji,
        bannerImageUrl: getCollectionBannerUrl(
          created.id,
          created.bannerImageUrl,
          created.bannerImageContentType,
          created.updatedAt,
        ),
        itemCount: 0,
        previewArtworks: [],
        updatedAt: created.updatedAt.toISOString(),
        createdBy: {
          id: user.id,
          displayName: user.displayName,
          avatarColor: user.avatarColor as AvatarColor,
        },
      } satisfies CollectionSummaryDto,
    });
  });

  app.get(
    '/api/collections/:collectionId/banner',
    { preHandler: [requireSpace] },
    async (request, reply) => {
      const { collectionId } = request.params as { collectionId: string };
      const { spaceId } = request.spaceContext!;
      const [banner] = await db
        .select({
          imageData: collections.bannerImageData,
          contentType: collections.bannerImageContentType,
        })
        .from(collections)
        .where(and(eq(collections.id, collectionId), eq(collections.spaceId, spaceId)))
        .limit(1);

      if (!banner?.imageData || !banner.contentType) {
        throw new AppError(404, 'COLLECTION_BANNER_NOT_FOUND', 'Collection banner not found.');
      }

      return reply
        .type(banner.contentType)
        .header('cache-control', 'private, max-age=3600')
        .header('x-content-type-options', 'nosniff')
        .send(banner.imageData);
    },
  );

  app.get('/api/collections/:collectionId', { preHandler: [requireSpace] }, async (request) => {
    const { collectionId } = request.params as { collectionId: string };
    const { spaceId } = request.spaceContext!;

    const colRows = await db
      .select({
        id: collections.id,
        title: collections.title,
        description: collections.description,
        emoji: collections.emoji,
        bannerImageUrl: collections.bannerImageUrl,
        bannerImageContentType: collections.bannerImageContentType,
        updatedAt: collections.updatedAt,
        creatorId: users.id,
        creatorName: users.displayName,
        creatorColor: users.avatarColor,
      })
      .from(collections)
      .innerJoin(users, eq(collections.createdByUserId, users.id))
      .where(and(eq(collections.id, collectionId), eq(collections.spaceId, spaceId)))
      .limit(1);

    const col = colRows[0];
    if (!col) {
      throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
    }

    const itemRows = await db
      .select({
        id: collectionItems.id,
        shareId: collectionItems.shareId,
        addedAt: collectionItems.addedAt,
        addedById: users.id,
        addedByName: users.displayName,
        addedByColor: users.avatarColor,
        originalNote: shares.note,
        sharedByUserId: shares.sharedByUserId,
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
      })
      .from(collectionItems)
      .innerJoin(users, eq(collectionItems.addedByUserId, users.id))
      .innerJoin(shares, eq(collectionItems.shareId, shares.id))
      .innerJoin(tracks, eq(collectionItems.trackId, tracks.id))
      .where(
        and(
          eq(collectionItems.collectionId, collectionId),
          eq(collectionItems.spaceId, spaceId),
        ),
      )
      .orderBy(desc(collectionItems.addedAt));

    const spaceUsers = await db
      .select({
        id: users.id,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
      })
      .from(users);
    const userMap = new Map(spaceUsers.map((u) => [u.id, u]));

    const items: CollectionItemDto[] = itemRows.map((row) => {
      const sharer = userMap.get(row.sharedByUserId);
      return {
        id: row.id,
        shareId: row.shareId,
        addedAt: row.addedAt.toISOString(),
        addedBy: {
          id: row.addedById,
          displayName: row.addedByName,
          avatarColor: row.addedByColor as AvatarColor,
        },
        sharedBy: {
          id: row.sharedByUserId,
          displayName: sharer?.displayName ?? 'Member',
          avatarColor: (sharer?.avatarColor ?? 'purple') as AvatarColor,
        },
        originalNote: row.originalNote,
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
      };
    });

    const previewArtworks = items
      .map((i) => i.track.artworkUrl)
      .filter((u): u is string => Boolean(u))
      .slice(0, 4);

    return {
      collection: {
        id: col.id,
        title: col.title,
        description: col.description,
        emoji: col.emoji,
        bannerImageUrl: getCollectionBannerUrl(
          col.id,
          col.bannerImageUrl,
          col.bannerImageContentType,
          col.updatedAt,
        ),
        itemCount: items.length,
        previewArtworks,
        updatedAt: col.updatedAt.toISOString(),
        createdBy: {
          id: col.creatorId,
          displayName: col.creatorName,
          avatarColor: col.creatorColor as AvatarColor,
        },
      } satisfies CollectionSummaryDto,
      items,
    };
  });

  app.patch(
    '/api/collections/:collectionId',
    { preHandler: [requireSpace] },
    async (request) => {
      const { collectionId } = request.params as { collectionId: string };
      const parsed = updateCollectionSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid collection updates.');
      }

      const { spaceId } = request.spaceContext!;
      const updates: Partial<typeof collections.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (parsed.data.title !== undefined) updates.title = parsed.data.title;
      if (parsed.data.description !== undefined) updates.description = parsed.data.description;
      if (parsed.data.emoji !== undefined) updates.emoji = parsed.data.emoji;
      if (parsed.data.bannerImage !== undefined) {
        Object.assign(updates, getCollectionBannerColumns(parsed.data.bannerImage));
      }

      const [updated] = await db
        .update(collections)
        .set(updates)
        .where(and(eq(collections.id, collectionId), eq(collections.spaceId, spaceId)))
        .returning({
          id: collections.id,
          title: collections.title,
          description: collections.description,
          emoji: collections.emoji,
          bannerImageUrl: collections.bannerImageUrl,
          bannerImageContentType: collections.bannerImageContentType,
          updatedAt: collections.updatedAt,
        });

      if (!updated) {
        throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
      }

      spaceEvents.emit(spaceId, { type: 'collection:updated', collectionId });
      return {
        collection: {
          ...updated,
          bannerImageUrl: getCollectionBannerUrl(
            updated.id,
            updated.bannerImageUrl,
            updated.bannerImageContentType,
            updated.updatedAt,
          ),
        },
      };
    },
  );

  app.delete(
    '/api/collections/:collectionId',
    { preHandler: [requireSpace] },
    async (request, reply) => {
      const { collectionId } = request.params as { collectionId: string };
      const { spaceId } = request.spaceContext!;

      const deleted = await db
        .delete(collections)
        .where(and(eq(collections.id, collectionId), eq(collections.spaceId, spaceId)))
        .returning({ id: collections.id });

      if (!deleted[0]) {
        throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
      }

      spaceEvents.emit(spaceId, { type: 'collection:updated', collectionId });
      return reply.status(204).send();
    },
  );

  app.post(
    '/api/collections/:collectionId/items',
    { preHandler: [requireSpace] },
    async (request, reply) => {
      const { collectionId } = request.params as { collectionId: string };
      const parsed = addCollectionItemSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Valid shareId is required.');
      }

      const { spaceId } = request.spaceContext!;
      const user = request.authUser!;

      const [colRows, shareRows] = await Promise.all([
        db
          .select({ id: collections.id })
          .from(collections)
          .where(and(eq(collections.id, collectionId), eq(collections.spaceId, spaceId)))
          .limit(1),
        db
          .select({ id: shares.id, trackId: shares.trackId })
          .from(shares)
          .where(and(eq(shares.id, parsed.data.shareId), eq(shares.spaceId, spaceId)))
          .limit(1),
      ]);

      if (!colRows[0]) {
        throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
      }
      const targetShare = shareRows[0];
      if (!targetShare) {
        throw new AppError(404, 'SHARE_NOT_FOUND', 'Shared song not found.');
      }

      const existing = await db
        .select({ id: collectionItems.id })
        .from(collectionItems)
        .where(
          and(
            eq(collectionItems.collectionId, collectionId),
            eq(collectionItems.trackId, targetShare.trackId),
          ),
        )
        .limit(1);

      if (existing[0]) {
        throw new AppError(
          409,
          'TRACK_ALREADY_IN_COLLECTION',
          'This track is already in that collection.',
        );
      }

      const [inserted] = await db
        .insert(collectionItems)
        .values({
          spaceId,
          collectionId,
          shareId: targetShare.id,
          trackId: targetShare.trackId,
          addedByUserId: user.id,
        })
        .returning();

      await db
        .update(collections)
        .set({ updatedAt: new Date() })
        .where(eq(collections.id, collectionId));

      spaceEvents.emit(spaceId, { type: 'collection:updated', collectionId });
      return reply.status(201).send({ item: inserted });
    },
  );

  app.delete(
    '/api/collections/:collectionId/items/:itemId',
    { preHandler: [requireSpace] },
    async (request, reply) => {
      const { collectionId, itemId } = request.params as {
        collectionId: string;
        itemId: string;
      };
      const { spaceId } = request.spaceContext!;

      const deleted = await db
        .delete(collectionItems)
        .where(
          and(
            eq(collectionItems.id, itemId),
            eq(collectionItems.collectionId, collectionId),
            eq(collectionItems.spaceId, spaceId),
          ),
        )
        .returning({ id: collectionItems.id });

      if (!deleted[0]) {
        throw new AppError(404, 'COLLECTION_ITEM_NOT_FOUND', 'Item not found in collection.');
      }

      spaceEvents.emit(spaceId, { type: 'collection:updated', collectionId });
      return reply.status(204).send();
    },
  );
}
