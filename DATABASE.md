# TwoTune — Database Schema (`DATABASE.md`)

**Engine:** PostgreSQL 16  
**ORM:** Drizzle ORM (`drizzle-orm/pg-core`)  
**IDs:** `uuid` primary keys generated via `gen_random_uuid()` (or `crypto.randomUUID()`).  
**Timestamps:** `timestamp with time zone` (`timestamptz`), UTC.

---

## 1. Entity-Relationship Overview

```text
users ──1:N──► sessions
users ──1:N──► external_connections (unique: user_id + provider)
users ──1:N──► push_subscriptions
users ──1:1──► space_members (MVP: 1 space per user, <= 2 members per space)

spaces ──1:N──► space_invites
spaces ──1:2──► space_members
spaces ──1:N──► shares ──N:1──► tracks
spaces ──1:N──► collections

shares ──1:N──► share_reactions
shares ──1:N──► share_comments
collections ──M:N──► shares (via collection_items)
```

---

## 2. Table Definitions

### 2.1 `users`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, default random | |
| `email` | `text` | `NOT NULL`, `UNIQUE` | Normalized lowercase |
| `password_hash` | `text` | `NOT NULL` | `scrypt` salt + hash |
| `display_name` | `text` | `NOT NULL` | Shown in feed & stats (max 50 chars) |
| `avatar_color` | `text` | `NOT NULL` | Theme accent key (`purple`, `pink`, `green`, etc.) |
| `timezone` | `text` | `NOT NULL`, default `'UTC'` | IANA timezone for stats windows |
| `created_at` | `timestamptz` | `NOT NULL`, default `now()` | |
| `updated_at` | `timestamptz` | `NOT NULL`, default `now()` | |

### 2.2 `sessions`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `user_id` | `uuid` | `NOT NULL`, FK → `users.id` (`ON DELETE CASCADE`) | |
| `token_hash` | `text` | `NOT NULL`, `UNIQUE` | SHA-256 of session cookie token |
| `expires_at` | `timestamptz` | `NOT NULL` | 30-day rolling TTL |
| `user_agent` | `text` | nullable | Optional device label |
| `created_at` | `timestamptz` | `NOT NULL`, default `now()` | |

**Indexes:** `idx_sessions_user_id (user_id)`, `idx_sessions_expires_at (expires_at)`.

### 2.3 `spaces`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `name` | `text` | `NOT NULL` | e.g., `"The Listening Room"` |
| `created_by_user_id` | `uuid` | `NOT NULL`, FK → `users.id` | |
| `created_at` | `timestamptz` | `NOT NULL`, default `now()` | |

### 2.4 `space_members`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `space_id` | `uuid` | `NOT NULL`, FK → `spaces.id` (`ON DELETE CASCADE`) | |
| `user_id` | `uuid` | `NOT NULL`, `UNIQUE`, FK → `users.id` (`ON DELETE CASCADE`) | MVP: a user belongs to at most 1 space |
| `role` | `text` | `NOT NULL` | `'owner' \| 'member'` |
| `joined_at` | `timestamptz` | `NOT NULL`, default `now()` | |

**Indexes & Invariants:**
- `idx_space_members_space_id (space_id)`
- Unique constraint on `user_id` enforces 1 space per user in MVP.
- Application transaction locks `spaces` row (`FOR UPDATE`) and checks `COUNT(*) < 2` before inserting a second member.

### 2.5 `space_invites`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `space_id` | `uuid` | `NOT NULL`, FK → `spaces.id` (`ON DELETE CASCADE`) | |
| `created_by_user_id` | `uuid` | `NOT NULL`, FK → `users.id` | |
| `code_hash` | `text` | `NOT NULL`, `UNIQUE` | SHA-256 of invite code/token |
| `code_prefix` | `text` | `NOT NULL` | Non-secret short display prefix if needed |
| `expires_at` | `timestamptz` | `NOT NULL` | Default 7 days |
| `redeemed_by_user_id` | `uuid` | nullable, FK → `users.id` | |
| `redeemed_at` | `timestamptz` | nullable | |
| `revoked_at` | `timestamptz` | nullable | |
| `created_at` | `timestamptz` | `NOT NULL`, default `now()` | |

**Indexes:** `idx_space_invites_space_id (space_id)`.

### 2.6 `external_connections`
Designed for Spotify in MVP and extensible to future providers (e.g., Steam).

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `user_id` | `uuid` | `NOT NULL`, FK → `users.id` (`ON DELETE CASCADE`) | |
| `provider` | `text` | `NOT NULL` | `'spotify'` (future: `'steam'`) |
| `provider_user_id` | `text` | `NOT NULL` | Spotify user ID |
| `provider_display_name` | `text` | nullable | Spotify display name |
| `provider_avatar_url` | `text` | nullable | Spotify profile image |
| `access_token_enc` | `text` | `NOT NULL` | AES-256-GCM encrypted |
| `refresh_token_enc` | `text` | nullable | AES-256-GCM encrypted |
| `token_expires_at` | `timestamptz` | nullable | |
| `scopes` | `text` | `NOT NULL` | Granted space-separated scopes |
| `status` | `text` | `NOT NULL`, default `'active'` | `'active' \| 'revoked' \| 'error'` |
| `created_at` | `timestamptz` | `NOT NULL`, default `now()` | |
| `updated_at` | `timestamptz` | `NOT NULL`, default `now()` | |

**Constraints:** `UNIQUE (user_id, provider)`.

### 2.7 `oauth_states`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `user_id` | `uuid` | `NOT NULL`, FK → `users.id` (`ON DELETE CASCADE`) | |
| `provider` | `text` | `NOT NULL` | `'spotify'` |
| `state_hash` | `text` | `NOT NULL`, `UNIQUE` | SHA-256 of OAuth `state` |
| `pkce_verifier_enc` | `text` | `NOT NULL` | Encrypted PKCE verifier |
| `redirect_to` | `text` | nullable | Safe relative post-auth route |
| `expires_at` | `timestamptz` | `NOT NULL` | 10-minute TTL |
| `created_at` | `timestamptz` | `NOT NULL`, default `now()` | |

### 2.8 `tracks`
Canonical compliant Spotify track metadata cached for shared songs & collections.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `spotify_track_id` | `text` | `NOT NULL`, `UNIQUE` | e.g., `4uLU6hMCjMI75M1A2tKUQC` |
| `title` | `text` | `NOT NULL` | |
| `artists` | `jsonb` | `NOT NULL` | Array of `{ id: string, name: string }` |
| `primary_artist_name` | `text` | `NOT NULL` | Denormalized for fast stats/search |
| `album_id` | `text` | `NOT NULL` | |
| `album_name` | `text` | `NOT NULL` | |
| `artwork_url` | `text` | nullable | Highest/medium res cover art URL |
| `duration_ms` | `integer` | `NOT NULL` | |
| `explicit` | `boolean` | `NOT NULL`, default `false` | |
| `spotify_url` | `text` | `NOT NULL` | `https://open.spotify.com/track/...` |
| `spotify_uri` | `text` | `NOT NULL` | `spotify:track:...` |
| `created_at` | `timestamptz` | `NOT NULL`, default `now()` | |
| `updated_at` | `timestamptz` | `NOT NULL`, default `now()` | |

**Indexes:** `idx_tracks_primary_artist (primary_artist_name)`.

### 2.9 `shares`
A song shared into a space.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `space_id` | `uuid` | `NOT NULL`, FK → `spaces.id` (`ON DELETE CASCADE`) | |
| `shared_by_user_id` | `uuid` | `NOT NULL`, FK → `users.id` (`ON DELETE CASCADE`) | |
| `track_id` | `uuid` | `NOT NULL`, FK → `tracks.id` | |
| `note` | `text` | nullable | Optional personal message (max 500 chars) |
| `created_at` | `timestamptz` | `NOT NULL`, default `now()` | |

**Indexes:**
- `idx_shares_space_created (space_id, created_at DESC, id DESC)` — keyset feed pagination & time-window stats.
- `idx_shares_space_user (space_id, shared_by_user_id)`
- `idx_shares_space_track (space_id, track_id)`

### 2.10 `share_reactions`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `space_id` | `uuid` | `NOT NULL`, FK → `spaces.id` (`ON DELETE CASCADE`) | Redundant scope for fast checks |
| `share_id` | `uuid` | `NOT NULL`, FK → `shares.id` (`ON DELETE CASCADE`) | |
| `user_id` | `uuid` | `NOT NULL`, FK → `users.id` (`ON DELETE CASCADE`) | |
| `emoji` | `text` | `NOT NULL` | Curated reaction emoji |
| `created_at` | `timestamptz` | `NOT NULL`, default `now()` | |

**Constraints & Indexes:**
- `UNIQUE (share_id, user_id, emoji)` — prevents duplicate identical reactions from the same user.
- `idx_share_reactions_share (share_id)`
- `idx_share_reactions_space_created (space_id, created_at)`

### 2.11 `share_comments`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `space_id` | `uuid` | `NOT NULL`, FK → `spaces.id` (`ON DELETE CASCADE`) | |
| `share_id` | `uuid` | `NOT NULL`, FK → `shares.id` (`ON DELETE CASCADE`) | |
| `user_id` | `uuid` | `NOT NULL`, FK → `users.id` (`ON DELETE CASCADE`) | |
| `body` | `text` | `NOT NULL` | 1–1000 chars |
| `created_at` | `timestamptz` | `NOT NULL`, default `now()` | |

**Indexes:** `idx_share_comments_share_created (share_id, created_at ASC)`.

### 2.12 `collections`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `space_id` | `uuid` | `NOT NULL`, FK → `spaces.id` (`ON DELETE CASCADE`) | |
| `created_by_user_id` | `uuid` | `NOT NULL`, FK → `users.id` | |
| `title` | `text` | `NOT NULL` | Max 80 chars |
| `description` | `text` | nullable | Max 300 chars |
| `emoji` | `text` | nullable | Optional collection icon |
| `created_at` | `timestamptz` | `NOT NULL`, default `now()` | |
| `updated_at` | `timestamptz` | `NOT NULL`, default `now()` | |

**Indexes:** `idx_collections_space_updated (space_id, updated_at DESC)`.

### 2.13 `collection_items`
Links a `share` (or `track` inside a `share`) to a `collection`. Linking to `share_id` preserves who originally shared it into the space, while keeping `track_id` allows deduplicating the same track inside a single collection.

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `space_id` | `uuid` | `NOT NULL`, FK → `spaces.id` (`ON DELETE CASCADE`) | |
| `collection_id` | `uuid` | `NOT NULL`, FK → `collections.id` (`ON DELETE CASCADE`) | |
| `share_id` | `uuid` | `NOT NULL`, FK → `shares.id` (`ON DELETE CASCADE`) | |
| `track_id` | `uuid` | `NOT NULL`, FK → `tracks.id` | |
| `added_by_user_id` | `uuid` | `NOT NULL`, FK → `users.id` | |
| `added_at` | `timestamptz` | `NOT NULL`, default `now()` | |

**Constraints & Indexes:**
- `UNIQUE (collection_id, track_id)` — prevents duplicate identical tracks in the same collection.
- `idx_collection_items_collection_added (collection_id, added_at DESC)`
- `idx_collection_items_space_added (space_id, added_at DESC)` — powers feed "saved to collection" activity items.

### 2.14 `push_subscriptions`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `user_id` | `uuid` | `NOT NULL`, FK → `users.id` (`ON DELETE CASCADE`) | |
| `endpoint` | `text` | `NOT NULL`, `UNIQUE` | Push service endpoint |
| `p256dh_key` | `text` | `NOT NULL` | Client public key |
| `auth_key` | `text` | `NOT NULL` | Client auth secret |
| `user_agent` | `text` | nullable | Browser/device hint |
| `created_at` | `timestamptz` | `NOT NULL`, default `now()` | |
| `last_used_at` | `timestamptz` | nullable | |

**Indexes:** `idx_push_subscriptions_user_id (user_id)`.

---

## 3. Migration & Seed Strategy

- All schema changes are managed with `drizzle-kit generate` + SQL migrations in `apps/api/src/db/migrations/`.
- Demo/dev seed (`apps/api/src/db/seed.ts`) only runs when explicitly invoked (`npm run db:seed`) and refuses to run when `NODE_ENV === 'production'`.
