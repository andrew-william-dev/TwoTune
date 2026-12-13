import { z } from 'zod';
import { AVATAR_COLORS, FEED_FILTERS, REACTION_EMOJIS, STATS_RANGES } from './constants.js';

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
