# TwoTune — API Contracts (`API.md`)

**Base Path:** `/api`  
**Format:** `application/json` (except OAuth browser redirects)  
**Validation:** Zod schemas shared via `@twotune/shared`.

---

## 1. Conventions & Error Envelope

### Error Format
All `4xx`/`5xx` JSON responses use a consistent structure:
```json
{
  "error": {
    "code": "SPACE_FULL",
    "message": "This private space already has two members.",
    "details": {}
  }
}
```

### Standard Auth & Scope Rules
- **Public endpoints:** `GET /api/health`, `POST /api/auth/register`, `POST /api/auth/login`.
- **Authenticated endpoints:** Require valid `HttpOnly` session cookie; return `401 UNAUTHORIZED` otherwise.
- **Space-scoped endpoints:** Require authenticated user with an active `space_members` record; return `403 SPACE_REQUIRED` if no space joined yet, or `404`/`403` if accessing a resource outside their `space_id`.

---

## 2. Health

### `GET /api/health`
Returns service + DB liveness for Docker/monitoring.
- **200:** `{ "status": "ok", "db": "ok", "timestamp": "..." }`

---

## 3. Authentication & Profile

### `POST /api/auth/register`
- **Body:** `{ email, password, displayName, timezone?, avatarColor? }`
- **Behavior:** Creates user, hashes password (`scrypt`), opens session cookie.
- **201:** `{ user, space: null }`
- **409:** `EMAIL_ALREADY_EXISTS`

### `POST /api/auth/login`
- **Body:** `{ email, password, timezone? }`
- **200:** `{ user, space }` (with space + members summary if joined)
- **401:** `INVALID_CREDENTIALS`

### `POST /api/auth/logout`
- **Auth:** Required
- **Behavior:** Deletes current session row, clears cookie.
- **204:** Empty

### `GET /api/auth/me`
- **Auth:** Required
- **200:**
```json
{
  "user": { "id": "...", "email": "...", "displayName": "...", "avatarColor": "purple", "timezone": "..." },
  "space": {
    "id": "...",
    "name": "Andrew & Bro",
    "members": [
      { "id": "...", "displayName": "Andrew", "avatarColor": "purple", "role": "owner", "spotifyConnected": true }
    ]
  },
  "spotify": { "connected": true, "status": "active", "displayName": "Andrew", "avatarUrl": "..." }
}
```

### `PATCH /api/profile`
- **Auth:** Required
- **Body:** `{ displayName?, avatarColor?, timezone? }`. `avatarColor` uses the shared avatar palette.
- **200:** `{ user }`

---

## 4. Private Two-Person Space & Invitations

### `POST /api/spaces`
- **Auth:** Required (must not already belong to a space)
- **Body:** `{ name, creationSecret? }`
- **Guardrails:** If `MAX_SPACES` is configured and current space count >= `MAX_SPACES`, returns `403 SPACE_CREATION_DISABLED`. If `SPACE_CREATION_SECRET` is configured, requires matching `creationSecret` (returns `403 INVALID_CREATION_SECRET`).
- **201:** `{ space, invite: { code, inviteUrl, expiresAt } }`
- **409:** `ALREADY_IN_SPACE`

### `GET /api/spaces/current`
- **Auth + Space:** Required
- **200:** `{ space, members, activeInvite: { codePrefix, expiresAt } | null }`

### `POST /api/spaces/current/invites`
- **Auth + Space:** Required (only if space currently has `< 2` members)
- **Behavior:** Revokes prior unredeemed invites for the space and creates a new single-use invite (`7d` expiry).
- **201:** `{ code, inviteUrl, expiresAt }`
- **409:** `SPACE_FULL`

### `POST /api/spaces/join`
- **Auth:** Required (must not already belong to a space)
- **Body:** `{ code }`
- **Behavior:** Atomic transaction locking space, validating invite, enforcing `memberCount < 2`.
- **200:** `{ space }`
- **400/404:** `INVALID_OR_EXPIRED_INVITE`
- **409:** `SPACE_FULL` or `ALREADY_IN_SPACE`

---

## 5. Spotify Integration (`/api/integrations/spotify`)

### `GET /api/integrations/spotify/connect`
- **Auth:** Required
- **Behavior:** Generates `state` + PKCE `code_verifier`, stores hashed state in `oauth_states`, redirects (`302`) to `https://accounts.spotify.com/authorize` with scope `user-read-private`.

### `GET /api/integrations/spotify/callback`
- **Auth:** Required (matches session user against `oauth_states.user_id`)
- **Query:** `code`, `state`, `error?`
- **Behavior:** Verifies state, exchanges code for tokens, fetches `/v1/me` profile, encrypts tokens with AES-256-GCM, upserts `external_connections`, redirects (`302`) to frontend `/settings?spotify=connected` (or onboarding).

### `DELETE /api/integrations/spotify`
- **Auth:** Required
- **Behavior:** Deletes user's Spotify `external_connections` row.
- **204:** Empty

### `GET /api/spotify/search`
- **Auth + Space + Active Spotify Connection:** Required
- **Query:** `q` (2–100 chars), `type` (`track | album | artist`, default `track`), `limit` (1–10, default `10`)
- **Behavior:** Uses user's refreshed Spotify token (with 5-min LRU query cache). Returns normalized compliant track/album/artist items.
- **200:** `{ items: [...], type }`
- **403:** `SPOTIFY_NOT_CONNECTED` / `SPOTIFY_RECONNECT_REQUIRED`
- **429:** `SPOTIFY_RATE_LIMITED` / `SPOTIFY_QUOTA_EXCEEDED`

### `GET /api/spotify/radio`
- **Auth + Space + Active Spotify Connection:** Required
- **Query:** `artistId` (22-character Spotify artist ID from the selected song); optional `genres` (one to three comma-separated supported genre values)
- **Behavior:** Uses the seed artist's Spotify genres when available, otherwise accepts the explicitly selected fallback genre(s). Searches up to 30 tracks per genre, interleaves results, and removes duplicates. Results are genre-based; the seed artist is not used as a filter.
- **200:** `{ genres: string[], items: TrackDto[], needsGenreSelection: boolean }`
- **Empty genre metadata:** Returns `needsGenreSelection: true` and empty `genres` and `items` when Spotify provides no genres and no fallback was selected.
- **400:** `VALIDATION_ERROR` for an invalid artist ID or unsupported fallback genre

### `GET /api/spotify/resolve-url`
- **Auth + Space + Active Spotify Connection:** Required
- **Query:** `url` (Spotify track URL or `spotify:track:...` URI)
- **Behavior:** Parses track ID, fetches `GET /v1/tracks/{id}`, checks if track was already shared in this space (`alreadySharedSummary`).
- **200:** `{ track, alreadySharedCount, lastSharedBy? }`
- **400:** `INVALID_SPOTIFY_URL`

---

## 6. Music Sharing & Activity Feed

### `POST /api/shares`
- **Auth + Space:** Required
- **Body:** `{ spotifyTrackId, note?, collectionIds?: string[] }`
- **Behavior:**
  - Looks up `tracks` by `spotifyTrackId` (or fetches & persists track metadata from Spotify using user's token if not cached yet).
  - Inserts `shares` row and optional `collection_items` rows inside a transaction.
  - Triggers async Web Push notification to the other space member (non-blocking).
- **201:** `{ share }`

### `GET /api/feed`
- **Auth + Space:** Required
- **Query:** `cursor?` (ISO timestamp + ID), `limit?` (1–50, default 20), `filter?` (`all | shares | collections`)
- **Behavior:** Returns reverse-chronological activity items (shared songs with reactions, comment counts, collection badges; plus collection-addition milestones).
- **200:**
```json
{
  "items": [
    {
      "id": "...",
      "activityType": "share",
      "createdAt": "...",
      "actor": { "id": "...", "displayName": "Andrew", "avatarColor": "purple" },
      "share": {
        "id": "...",
        "note": "BRO YOU NEED TO LISTEN TO THIS.",
        "track": { "spotifyTrackId": "...", "title": "...", "artists": [...], "albumName": "...", "artworkUrl": "...", "durationMs": 243000, "spotifyUrl": "..." },
        "reactions": [{ "emoji": "🔥", "count": 1, "userIds": ["..."], "reactedByMe": false }],
        "commentCount": 2,
        "collections": [{ "id": "...", "title": "Absolute bangers", "emoji": "⚡" }]
      }
    }
  ],
  "nextCursor": "..."
}
```

### `GET /api/feed/stream`
- **Auth + Space:** Required
- **Content-Type:** `text/event-stream`
- **Behavior:** Keeps an SSE stream open for the user's `spaceId`, emitting events (`share:created`, `reaction:toggled`, `comment:created`, `comment:deleted`, `collection:updated`, `member:joined`) with `25s` heartbeat comments.

### `GET /api/shares/:shareId`
- **Auth + Space:** Required
- **200:** `{ share, reactions, comments, collections }`

### `POST /api/shares/:shareId/reactions`
- **Auth + Space:** Required
- **Body:** `{ emoji }` (validated against curated allowlist: `["🔥", "❤️", "🤯", "😭", "🔁", "💀"]`)
- **Behavior:** Toggles reaction on/off for current user.
- **200:** `{ active: boolean, reactions: [...] }`

### `POST /api/shares/:shareId/comments`
- **Auth + Space:** Required
- **Body:** `{ body }` (1–1000 chars)
- **Behavior:** Inserts comment + triggers async Web Push to the other member.
- **201:** `{ comment }`

### `DELETE /api/shares/:shareId/comments/:commentId`
- **Auth + Space:** Required (only comment author may delete)
- **204:** Empty

---

## 7. Shared Collections

### `GET /api/collections`
- **Auth + Space:** Required
- **200:** `{ collections: [{ id, title, description, emoji, itemCount, previewArtworks, updatedAt, createdBy }] }`

### `POST /api/collections`
- **Auth + Space:** Required
- **Body:** `{ title, description?, emoji? }`
- **201:** `{ collection }`

### `GET /api/collections/:collectionId`
- **Auth + Space:** Required
- **200:** `{ collection, items: [{ id, shareId, track, addedBy, addedAt, originalShareNote, sharedBy }] }`

### `PATCH /api/collections/:collectionId`
- **Auth + Space:** Required
- **Body:** `{ title?, description?, emoji? }`
- **200:** `{ collection }`

### `DELETE /api/collections/:collectionId`
- **Auth + Space:** Required
- **204:** Empty

### `POST /api/collections/:collectionId/items`
- **Auth + Space:** Required
- **Body:** `{ shareId }`
- **201:** `{ item }`
- **409:** `TRACK_ALREADY_IN_COLLECTION`

### `DELETE /api/collections/:collectionId/items/:itemId`
- **Auth + Space:** Required
- **204:** Empty

---

## 8. Statistics & Achievements

### `GET /api/stats`
- **Auth + Space:** Required
- **Query:** `range` (`week | month | all`, default `month`)
- **Behavior:** Computes all stats and achievements strictly from TwoTune DB tables scoped to `space_id`.
- **200:**
```json
{
  "range": "month",
  "totals": { "totalShares": 42, "totalReactions": 68, "totalComments": 31, "totalCollections": 5 },
  "memberComparison": [
    { "userId": "...", "displayName": "Andrew", "sharesCount": 24, "reactionsReceived": 41, "commentsWritten": 18 }
  ],
  "topArtists": [{ "artistName": "Fred again..", "count": 6, "byMember": { "...": 4, "...": 2 } }],
  "topReactedShares": [...],
  "repeatSharedTracks": [...],
  "artistOverlap": [{ "artistName": "Frank Ocean", "countsByMember": { "...": 2, "...": 3 } }],
  "activityByWeekday": [{ "day": "Fri", "shares": 11 }],
  "monthlyTrend": [{ "month": "2026-11", "byMember": { "...": 12, "...": 9 } }],
  "topCollections": [{ "id": "...", "title": "Absolute bangers", "itemCount": 14 }],
  "achievements": [
    {
      "id": "music-influencer",
      "title": "Music Influencer",
      "description": "Most reactions received from your brother on shared tracks.",
      "unlocked": true,
      "winnerUserId": "...",
      "evidenceText": "18 reactions received across 12 shares"
    }
  ]
}
```

---

## 9. Web Push Notifications

### `GET /api/notifications/vapid-public-key`
- **Auth:** Required
- **200:** `{ enabled: boolean, publicKey: string | null }`

### `POST /api/notifications/subscriptions`
- **Auth:** Required
- **Body:** `{ endpoint, keys: { p256dh, auth } }`
- **201:** `{ subscribed: true }`

### `DELETE /api/notifications/subscriptions`
- **Auth:** Required
- **Body:** `{ endpoint }`
- **204:** Empty
