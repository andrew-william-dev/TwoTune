import { and, desc, eq, inArray } from 'drizzle-orm';
import type {
  AvatarColor,
  CollectionBadgeDto,
  ReactionEmoji,
  ReactionSummary,
  ShareCardDto,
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

export function aggregateReactions(
  rows: Array<{ shareId: string; userId: string; emoji: string }>,
  currentUserId: string,
): Map<string, ReactionSummary[]> {
  const byShare = new Map<string, Map<ReactionEmoji, Set<string>>>();

  for (const row of rows) {
    let emojiMap = byShare.get(row.shareId);
    if (!emojiMap) {
      emojiMap = new Map();
      byShare.set(row.shareId, emojiMap);
    }
    const emoji = row.emoji as ReactionEmoji;
    let userSet = emojiMap.get(emoji);
    if (!userSet) {
      userSet = new Set();
      emojiMap.set(emoji, userSet);
    }
    userSet.add(row.userId);
  }

  const result = new Map<string, ReactionSummary[]>();
  for (const [shareId, emojiMap] of byShare.entries()) {
    const list: ReactionSummary[] = [];
    for (const [emoji, userSet] of emojiMap.entries()) {
      const userIds = [...userSet];
      list.push({
        emoji,
        count: userIds.length,
        userIds,
        reactedByMe: userSet.has(currentUserId),
      });
    }
    result.set(shareId, list);
  }
  return result;
}

export async function hydrateSharesByIds(
  db: AppDatabase,
  spaceId: string,
  shareIds: string[],
  currentUserId: string,
): Promise<Map<string, ShareCardDto>> {
  const map = new Map<string, ShareCardDto>();
  if (shareIds.length === 0) return map;

  const baseRows = await db
    .select({
      id: shares.id,
      note: shares.note,
      createdAt: shares.createdAt,
      sharerId: users.id,
      sharerName: users.displayName,
      sharerColor: users.avatarColor,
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
    .from(shares)
    .innerJoin(tracks, eq(shares.trackId, tracks.id))
    .innerJoin(users, eq(shares.sharedByUserId, users.id))
    .where(and(eq(shares.spaceId, spaceId), inArray(shares.id, shareIds)))
    .orderBy(desc(shares.createdAt));

  if (baseRows.length === 0) return map;

  const [reactionRows, commentRows, collectionRows] = await Promise.all([
    db
      .select({
        shareId: shareReactions.shareId,
        userId: shareReactions.userId,
        emoji: shareReactions.emoji,
      })
      .from(shareReactions)
      .where(inArray(shareReactions.shareId, shareIds)),
    db
      .select({ shareId: shareComments.shareId })
      .from(shareComments)
      .where(inArray(shareComments.shareId, shareIds)),
    db
      .select({
        shareId: collectionItems.shareId,
        collectionId: collections.id,
        title: collections.title,
        emoji: collections.emoji,
      })
      .from(collectionItems)
      .innerJoin(collections, eq(collectionItems.collectionId, collections.id))
      .where(inArray(collectionItems.shareId, shareIds)),
  ]);

  const reactionsByShare = aggregateReactions(reactionRows, currentUserId);

  const commentCounts = new Map<string, number>();
  for (const row of commentRows) {
    commentCounts.set(row.shareId, (commentCounts.get(row.shareId) ?? 0) + 1);
  }

  const collectionsByShare = new Map<string, CollectionBadgeDto[]>();
  for (const row of collectionRows) {
    const list = collectionsByShare.get(row.shareId) ?? [];
    if (!list.some((c) => c.id === row.collectionId)) {
      list.push({ id: row.collectionId, title: row.title, emoji: row.emoji });
    }
    collectionsByShare.set(row.shareId, list);
  }

  for (const row of baseRows) {
    map.set(row.id, {
      id: row.id,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
      sharedBy: {
        id: row.sharerId,
        displayName: row.sharerName,
        avatarColor: row.sharerColor as AvatarColor,
      },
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
      reactions: reactionsByShare.get(row.id) ?? [],
      commentCount: commentCounts.get(row.id) ?? 0,
      collections: collectionsByShare.get(row.id) ?? [],
    });
  }

  return map;
}
