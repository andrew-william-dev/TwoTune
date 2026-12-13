import type { AvatarColor, ReactionEmoji, StatsRange } from './constants.js';

export interface UserSummary {
  id: string;
  email?: string;
  displayName: string;
  avatarColor: AvatarColor;
  timezone: string;
}

export interface SpaceMemberSummary {
  id: string;
  displayName: string;
  avatarColor: AvatarColor;
  role: 'owner' | 'member';
  joinedAt: string;
  spotifyConnected: boolean;
}

export interface SpaceSummary {
  id: string;
  name: string;
  createdAt: string;
  members: SpaceMemberSummary[];
  requiresCreationSecret?: boolean;
}

export interface SpotifyConnectionSummary {
  connected: boolean;
  status: 'active' | 'revoked' | 'error' | 'disconnected';
  displayName: string | null;
  avatarUrl: string | null;
}

export interface TrackArtist {
  id: string;
  name: string;
}

export interface TrackDto {
  id?: string;
  spotifyTrackId: string;
  title: string;
  artists: TrackArtist[];
  primaryArtistName: string;
  albumId: string;
  albumName: string;
  artworkUrl: string | null;
  durationMs: number;
  explicit: boolean;
  spotifyUrl: string;
  spotifyUri: string;
}

export type RadioGenreSource = 'spotify' | 'musicbrainz' | 'broad';

export interface AlbumSearchDto {
  spotifyAlbumId: string;
  name: string;
  artists: TrackArtist[];
  artworkUrl: string | null;
  releaseDate: string;
  totalTracks: number;
  spotifyUrl: string;
}

export interface ArtistSearchDto {
  spotifyArtistId: string;
  name: string;
  artworkUrl: string | null;
  spotifyUrl: string;
}

export interface ReactionSummary {
  emoji: ReactionEmoji;
  count: number;
  userIds: string[];
  reactedByMe: boolean;
}

export interface CommentDto {
  id: string;
  shareId: string;
  body: string;
  createdAt: string;
  author: {
    id: string;
    displayName: string;
    avatarColor: AvatarColor;
  };
}

export interface CollectionBadgeDto {
  id: string;
  title: string;
  emoji: string | null;
}

export interface ShareCardDto {
  id: string;
  note: string | null;
  createdAt: string;
  track: TrackDto;
  sharedBy: {
    id: string;
    displayName: string;
    avatarColor: AvatarColor;
  };
  reactions: ReactionSummary[];
  commentCount: number;
  collections: CollectionBadgeDto[];
}

export type FeedItemDto =
  | {
      id: string;
      activityType: 'share';
      createdAt: string;
      actor: { id: string; displayName: string; avatarColor: AvatarColor };
      share: ShareCardDto;
    }
  | {
      id: string;
      activityType: 'collection_add';
      createdAt: string;
      actor: { id: string; displayName: string; avatarColor: AvatarColor };
      collection: CollectionBadgeDto;
      shareId: string;
      track: TrackDto;
    };

export interface CollectionSummaryDto {
  id: string;
  title: string;
  description: string | null;
  emoji: string | null;
  bannerImageUrl: string | null;
  itemCount: number;
  previewArtworks: string[];
  updatedAt: string;
  createdBy: {
    id: string;
    displayName: string;
    avatarColor: AvatarColor;
  };
}

export interface CollectionItemDto {
  id: string;
  shareId: string;
  addedAt: string;
  addedBy: { id: string; displayName: string; avatarColor: AvatarColor };
  sharedBy: { id: string; displayName: string; avatarColor: AvatarColor };
  originalNote: string | null;
  track: TrackDto;
}

export interface AchievementResultDto {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  winnerUserId: string | null;
  winnerDisplayName: string | null;
  evidenceText: string;
}

export interface StatsResponseDto {
  range: StatsRange;
  totals: {
    totalShares: number;
    totalReactions: number;
    totalComments: number;
    totalCollections: number;
  };
  memberComparison: Array<{
    userId: string;
    displayName: string;
    avatarColor: AvatarColor;
    sharesCount: number;
    reactionsReceived: number;
    commentsWritten: number;
  }>;
  topArtists: Array<{
    artistName: string;
    count: number;
    byMember: Record<string, number>;
  }>;
  topReactedShares: ShareCardDto[];
  repeatSharedTracks: Array<{
    track: TrackDto;
    shareCount: number;
    lastSharedAt: string;
  }>;
  artistOverlap: Array<{
    artistName: string;
    countsByMember: Record<string, number>;
  }>;
  activityByWeekday: Array<{
    day: string;
    shares: number;
  }>;
  monthlyTrend: Array<{
    month: string;
    total: number;
    byMember: Record<string, number>;
  }>;
  topCollections: Array<{
    id: string;
    title: string;
    emoji: string | null;
    itemCount: number;
  }>;
  achievements: AchievementResultDto[];
}

export interface JamSessionDto {
  spaceId: string;
  hostUserId: string;
  hostDisplayName: string;
  currentTrack: TrackDto | null;
  upcoming: TrackDto[];
  isPlaying: boolean;
  revision: number;
  updatedAt: string;
}

export type SpaceSseEvent =
  | { type: 'share:created'; shareId: string }
  | { type: 'reaction:toggled'; shareId: string }
  | { type: 'comment:created'; shareId: string; commentId: string }
  | { type: 'comment:deleted'; shareId: string; commentId: string }
  | { type: 'collection:updated'; collectionId: string }
  | { type: 'member:joined'; userId: string };
