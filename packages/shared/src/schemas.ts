import { z } from 'zod';
import {
  AVATAR_COLORS,
  FEED_FILTERS,
  RADIO_GENRES,
  REACTION_EMOJIS,
  STATS_RANGES,
} from './constants.js';

export const registerSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').max(255),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  displayName: z.string().trim().min(1, 'Display name is required').max(50),
  avatarColor: z.enum(AVATAR_COLORS).optional(),
  timezone: z.string().trim().min(1).max(100).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').max(255),
  password: z.string().min(1, 'Password is required').max(128),
  timezone: z.string().trim().min(1).max(100).optional(),
});

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(50).optional(),
  avatarColor: z.enum(AVATAR_COLORS).optional(),
  timezone: z.string().trim().min(1).max(100).optional(),
});

export const createSpaceSchema = z.object({
  name: z.string().trim().min(2, 'Space name must be at least 2 characters').max(60),
  creationSecret: z.string().trim().max(128).optional(),
});

export const joinSpaceSchema = z.object({
  code: z.string().trim().min(6, 'Invite code is required').max(128),
});

export const spotifySearchQuerySchema = z.object({
  q: z.string().trim().min(2, 'Type at least 2 characters').max(100),
  type: z.enum(['track', 'album', 'artist']).default('track'),
  limit: z.coerce.number().int().min(1).max(10).default(10),
});

export const spotifyRadioQuerySchema = z.object({
  artistId: z.string().regex(/^[A-Za-z0-9]{22}$/),
  genres: z
    .string()
    .transform((value) => value.split(',').map((genre) => genre.trim()))
    .pipe(
      z
        .array(z.enum(RADIO_GENRES))
        .min(1)
        .max(3)
        .refine((genres) => new Set(genres).size === genres.length),
    )
    .optional(),
});

export const createShareSchema = z.object({
  spotifyTrackId: z.string().trim().regex(/^[A-Za-z0-9]{22}$/, 'Invalid Spotify track ID'),
  note: z
    .string()
    .trim()
    .max(500, 'Message must be 500 characters or fewer')
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  collectionIds: z.array(z.string().uuid()).max(20).optional(),
});

const jamTrackSchema = z
  .object({
    id: z.string().uuid().optional(),
    spotifyTrackId: z.string().regex(/^[A-Za-z0-9]{22}$/),
    title: z.string().trim().min(1).max(300),
    artists: z
      .array(
        z.object({
          id: z.string().max(64),
          name: z.string().trim().min(1).max(200),
        }),
      )
      .min(1)
      .max(10),
    primaryArtistName: z.string().trim().min(1).max(200),
    albumId: z.string().max(64),
    albumName: z.string().trim().min(1).max(300),
    artworkUrl: z
      .string()
      .url()
      .refine((value) => {
        const url = new URL(value);
        return (
          url.protocol === 'https:' &&
          (url.hostname === 'i.scdn.co' ||
            url.hostname.endsWith('.spotifycdn.com'))
        );
      })
      .nullable(),
    durationMs: z.number().int().min(1).max(3_600_000),
    explicit: z.boolean(),
    spotifyUrl: z.string().url(),
    spotifyUri: z.string(),
  })
  .strict()
  .superRefine((track, context) => {
    if (track.spotifyUri !== `spotify:track:${track.spotifyTrackId}`) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['spotifyUri'],
        message: 'Spotify URI does not match the track ID.',
      });
    }

    try {
      const url = new URL(track.spotifyUrl);
      if (
        url.origin !== 'https://open.spotify.com' ||
        url.pathname !== `/track/${track.spotifyTrackId}`
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['spotifyUrl'],
          message: 'Spotify URL does not match the track ID.',
        });
      }
    } catch {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['spotifyUrl'],
        message: 'Invalid Spotify URL.',
      });
    }
  });

export const jamQueueSchema = z.object({
  track: jamTrackSchema,
  position: z.enum(['next', 'end']).default('end'),
});

export const jamPlaybackSchema = z.object({
  track: jamTrackSchema.optional(),
  isPlaying: z.boolean(),
  clearUpcoming: z.boolean().optional(),
});

export const feedQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  filter: z.enum(FEED_FILTERS).default('all'),
});

export const toggleReactionSchema = z.object({
  emoji: z.enum(REACTION_EMOJIS),
});

export const createCommentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty').max(1000),
});

export const MAX_COLLECTION_BANNER_BYTES = 1024 * 1024;
const MAX_COLLECTION_BANNER_DATA_URL_LENGTH = Math.ceil(
  (MAX_COLLECTION_BANNER_BYTES * 4) / 3,
) + 40;
const collectionBannerUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .url()
  .refine((value) => {
    try {
      return ['http:', 'https:'].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  });
const collectionBannerDataSchema = z
  .string()
  .max(MAX_COLLECTION_BANNER_DATA_URL_LENGTH)
  .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i);
const collectionBannerSchema = z.union([
  collectionBannerUrlSchema,
  collectionBannerDataSchema,
]);

export const createCollectionSchema = z.object({
  title: z.string().trim().min(1, 'Collection title is required').max(80),
  description: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  emoji: z
    .string()
    .trim()
    .max(16)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  bannerImage: collectionBannerSchema.optional(),
});

export const updateCollectionSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  description: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .optional(),
  emoji: z.string().trim().max(16).nullable().optional(),
  bannerImage: collectionBannerSchema.nullable().optional(),
});

export const addCollectionItemSchema = z.object({
  shareId: z.string().uuid(),
});

export const statsQuerySchema = z.object({
  range: z.enum(STATS_RANGES).default('month'),
});

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export const deletePushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
});
