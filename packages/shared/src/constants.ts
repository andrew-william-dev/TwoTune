export const REACTION_EMOJIS = ['🔥', '❤️', '🤯', '😭', '🔁', '💀'] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export const AVATAR_COLORS = [
  'purple',
  'pink',
  'green',
  'indigo',
  'amber',
  'cyan',
  'red',
  'orange',
  'yellow',
  'rose',
  'teal',
  'blue',
] as const;
export type AvatarColor = (typeof AVATAR_COLORS)[number];

export const RADIO_GENRES = [
  'alternative rock',
  'ambient',
  'blues',
  'classical',
  'country',
  'dance',
  'electronic',
  'folk',
  'funk',
  'hip hop',
  'house',
  'indie',
  'indie pop',
  'jazz',
  'latin',
  'metal',
  'pop',
  'punk',
  'reggae',
  'r&b',
  'rock',
  'soul',
  'techno',
  'world music',
] as const;
export type RadioGenre = (typeof RADIO_GENRES)[number];

export const STATS_RANGES = ['week', 'month', 'all'] as const;
export type StatsRange = (typeof STATS_RANGES)[number];

export const FEED_FILTERS = ['all', 'shares', 'collections'] as const;
export type FeedFilter = (typeof FEED_FILTERS)[number];

export const MAX_SPACE_MEMBERS = 2;

export const ACHIEVEMENT_DEFINITIONS = [
  {
    id: 'dj-of-the-period',
    title: 'DJ of the Moment',
    description: 'Shared the most tracks in this time window.',
  },
  {
    id: 'music-influencer',
    title: 'Music Influencer',
    description: 'Received the most reactions from your brother on shared tracks.',
  },
  {
    id: 'repeat-offender',
    title: 'Repeat Offender',
    description: 'Shared the same artist at least 3 times.',
  },
  {
    id: 'music-gatekeeper',
    title: 'Music Gatekeeper',
    description: 'Holding back the vault — shared significantly fewer tracks than your brother.',
  },
  {
    id: 'taste-twins',
    title: 'Taste Twins',
    description: 'Both brothers independently shared at least 3 artists in common.',
  },
  {
    id: 'sleeper-hit',
    title: 'Sleeper Hit',
    description: 'A shared track got a reaction or comment at least 7 days after being shared.',
  },
  {
    id: 'night-owl',
    title: 'Night Owl',
    description: 'Dropped at least 2 late-night tracks between midnight and 5 AM.',
  },
] as const;
