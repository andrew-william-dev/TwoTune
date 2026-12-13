import { and, desc, eq, gte } from 'drizzle-orm';
import type {
  AvatarColor,
  StatsRange,
  StatsResponseDto,
  TrackDto,
} from '@twotune/shared';
import type { AppDatabase } from '../../db/client.js';
import {
  collectionItems,
  collections,
  shareComments,
  shareReactions,
  shares,
  spaceMembers,
  tracks,
  users,
} from '../../db/schema.js';
import { hydrateSharesByIds } from '../shares/shareQueries.js';
import { computeAchievements } from './achievements.js';

function getWindowStart(range: StatsRange): Date | null {
  if (range === 'all') return null;
  const now = new Date();
  if (range === 'week') {
    return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  }
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export async function getSpaceStats(params: {
  db: AppDatabase;
  spaceId: string;
  currentUserId: string;
  timeZone: string;
  range: StatsRange;
}): Promise<StatsResponseDto> {
  const { db, spaceId, currentUserId, timeZone, range } = params;
  const since = getWindowStart(range);

  const memberRows = await db
    .select({
      userId: users.id,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
    })
    .from(spaceMembers)
    .innerJoin(users, eq(spaceMembers.userId, users.id))
    .where(eq(spaceMembers.spaceId, spaceId));

  const shareRows = await db
    .select({
      id: shares.id,
      sharedByUserId: shares.sharedByUserId,
      createdAt: shares.createdAt,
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
    .where(
      since ? and(eq(shares.spaceId, spaceId), gte(shares.createdAt, since)) : eq(shares.spaceId, spaceId),
    )
    .orderBy(desc(shares.createdAt));

  const reactionRows = await db
    .select({
      shareId: shareReactions.shareId,
      userId: shareReactions.userId,
      createdAt: shareReactions.createdAt,
    })
    .from(shareReactions)
    .where(
      since
        ? and(eq(shareReactions.spaceId, spaceId), gte(shareReactions.createdAt, since))
        : eq(shareReactions.spaceId, spaceId),
    );

  const commentRows = await db
    .select({
      shareId: shareComments.shareId,
      userId: shareComments.userId,
      createdAt: shareComments.createdAt,
    })
    .from(shareComments)
    .where(
      since
        ? and(eq(shareComments.spaceId, spaceId), gte(shareComments.createdAt, since))
        : eq(shareComments.spaceId, spaceId),
    );

  const collectionRows = await db
    .select({
      id: collections.id,
      title: collections.title,
      emoji: collections.emoji,
    })
    .from(collections)
    .where(eq(collections.spaceId, spaceId));

  const colItemRows = await db
    .select({
      collectionId: collectionItems.collectionId,
    })
    .from(collectionItems)
    .where(eq(collectionItems.spaceId, spaceId));

  // Member metrics
  const shareOwnerById = new Map(shareRows.map((s) => [s.id, s]));
  const sharesCountMap = new Map<string, number>();
  const reactionsReceivedMap = new Map<string, number>();
  const commentsWrittenMap = new Map<string, number>();
  const reactionsByShareTotal = new Map<string, number>();
  const otherReactionsByShare = new Map<string, number>();
  const maxDelayByShare = new Map<string, number>();

  for (const m of memberRows) {
    sharesCountMap.set(m.userId, 0);
    reactionsReceivedMap.set(m.userId, 0);
    commentsWrittenMap.set(m.userId, 0);
  }

  for (const s of shareRows) {
    sharesCountMap.set(s.sharedByUserId, (sharesCountMap.get(s.sharedByUserId) ?? 0) + 1);
  }

  for (const r of reactionRows) {
    reactionsByShareTotal.set(r.shareId, (reactionsByShareTotal.get(r.shareId) ?? 0) + 1);
    const parent = shareOwnerById.get(r.shareId);
    if (parent && parent.sharedByUserId !== r.userId) {
      reactionsReceivedMap.set(
        parent.sharedByUserId,
        (reactionsReceivedMap.get(parent.sharedByUserId) ?? 0) + 1,
      );
      otherReactionsByShare.set(r.shareId, (otherReactionsByShare.get(r.shareId) ?? 0) + 1);
      const delayDays = (r.createdAt.getTime() - parent.createdAt.getTime()) / (24 * 60 * 60 * 1000);
      maxDelayByShare.set(r.shareId, Math.max(maxDelayByShare.get(r.shareId) ?? 0, delayDays));
    }
  }

  for (const c of commentRows) {
    commentsWrittenMap.set(c.userId, (commentsWrittenMap.get(c.userId) ?? 0) + 1);
    const parent = shareOwnerById.get(c.shareId);
    if (parent && parent.sharedByUserId !== c.userId) {
      const delayDays = (c.createdAt.getTime() - parent.createdAt.getTime()) / (24 * 60 * 60 * 1000);
      maxDelayByShare.set(c.shareId, Math.max(maxDelayByShare.get(c.shareId) ?? 0, delayDays));
    }
  }

  // Top artists & overlap
  const artistMap = new Map<
    string,
    { count: number; byMember: Record<string, number> }
  >();
  const trackCountMap = new Map<
    string,
    { track: TrackDto; shareCount: number; lastSharedAt: string }
  >();
  const weekdayCounts = new Map<string, number>(WEEKDAY_LABELS.map((d) => [d, 0]));
  const monthlyMap = new Map<string, { total: number; byMember: Record<string, number> }>();

  for (const s of shareRows) {
    const artistEntry = artistMap.get(s.primaryArtistName) ?? { count: 0, byMember: {} };
    artistEntry.count += 1;
    artistEntry.byMember[s.sharedByUserId] = (artistEntry.byMember[s.sharedByUserId] ?? 0) + 1;
    artistMap.set(s.primaryArtistName, artistEntry);

    const existingTrack = trackCountMap.get(s.spotifyTrackId);
    if (existingTrack) {
      existingTrack.shareCount += 1;
    } else {
      trackCountMap.set(s.spotifyTrackId, {
        track: {
          id: s.trackId,
          spotifyTrackId: s.spotifyTrackId,
          title: s.title,
          artists: s.artists,
          primaryArtistName: s.primaryArtistName,
          albumId: s.albumId,
          albumName: s.albumName,
          artworkUrl: s.artworkUrl,
          durationMs: s.durationMs,
          explicit: s.explicit,
          spotifyUrl: s.spotifyUrl,
          spotifyUri: s.spotifyUri,
        },
        shareCount: 1,
        lastSharedAt: s.createdAt.toISOString(),
      });
    }

    const dayLabel = WEEKDAY_LABELS[s.createdAt.getUTCDay()] ?? 'Mon';
    weekdayCounts.set(dayLabel, (weekdayCounts.get(dayLabel) ?? 0) + 1);

    const monthKey = s.createdAt.toISOString().slice(0, 7);
    const monthEntry = monthlyMap.get(monthKey) ?? { total: 0, byMember: {} };
    monthEntry.total += 1;
    monthEntry.byMember[s.sharedByUserId] = (monthEntry.byMember[s.sharedByUserId] ?? 0) + 1;
    monthlyMap.set(monthKey, monthEntry);
  }

  const topArtists = [...artistMap.entries()]
    .map(([artistName, data]) => ({ artistName, ...data }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const artistOverlap = [...artistMap.entries()]
    .filter(([, data]) => Object.keys(data.byMember).length >= 2)
    .map(([artistName, data]) => ({ artistName, countsByMember: data.byMember }))
    .sort((a, b) => {
      const sumA = Object.values(a.countsByMember).reduce((acc, n) => acc + n, 0);
      const sumB = Object.values(b.countsByMember).reduce((acc, n) => acc + n, 0);
      return sumB - sumA;
    });

  const repeatSharedTracks = [...trackCountMap.values()]
    .filter((t) => t.shareCount >= 2)
    .sort((a, b) => b.shareCount - a.shareCount)
    .slice(0, 5);

  const topReactedShareIds = [...reactionsByShareTotal.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id]) => id);

  const hydratedTop = await hydrateSharesByIds(
    db,
    spaceId,
    topReactedShareIds,
    currentUserId,
  );
  const topReactedShares = topReactedShareIds
    .map((id) => hydratedTop.get(id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const colCounts = new Map<string, number>();
  for (const item of colItemRows) {
    colCounts.set(item.collectionId, (colCounts.get(item.collectionId) ?? 0) + 1);
  }

  const topCollections = collectionRows
    .map((c) => ({
      id: c.id,
      title: c.title,
      emoji: c.emoji,
      itemCount: colCounts.get(c.id) ?? 0,
    }))
    .sort((a, b) => b.itemCount - a.itemCount)
    .slice(0, 5);

  const achievements = computeAchievements({
    members: memberRows.map((m) => ({ userId: m.userId, displayName: m.displayName })),
    shares: shareRows.map((s) => ({
      id: s.id,
      sharedByUserId: s.sharedByUserId,
      primaryArtistName: s.primaryArtistName,
      createdAt: s.createdAt,
      otherMemberReactionsCount: otherReactionsByShare.get(s.id) ?? 0,
      maxEngagementDelayDays: maxDelayByShare.get(s.id) ?? 0,
    })),
    timeZone,
  });

  return {
    range,
    totals: {
      totalShares: shareRows.length,
      totalReactions: reactionRows.length,
      totalComments: commentRows.length,
      totalCollections: collectionRows.length,
    },
    memberComparison: memberRows.map((m) => ({
      userId: m.userId,
      displayName: m.displayName,
      avatarColor: m.avatarColor as AvatarColor,
      sharesCount: sharesCountMap.get(m.userId) ?? 0,
      reactionsReceived: reactionsReceivedMap.get(m.userId) ?? 0,
      commentsWritten: commentsWrittenMap.get(m.userId) ?? 0,
    })),
    topArtists,
    topReactedShares,
    repeatSharedTracks,
    artistOverlap,
    activityByWeekday: WEEKDAY_LABELS.map((day) => ({
      day,
      shares: weekdayCounts.get(day) ?? 0,
    })),
    monthlyTrend: [...monthlyMap.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([month, data]) => ({ month, ...data })),
    topCollections,
    achievements,
  };
}
