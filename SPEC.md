# TwoTune — Product Specification (`SPEC.md`)

**Version:** 0.1.0 (Phase 1 Draft)  
**Target Release:** MVP (Private Two-Person Web + PWA)

---

## 1. Product Overview

**TwoTune** is a private music-sharing and discovery space designed initially for **two people** (two brothers). It replaces scattered music links across WhatsApp and ephemeral Spotify Jam sessions with a dedicated, playful, dark-first clubhouse where both people can:

1. Share tracks in seconds (via search or pasted Spotify links) with personal messages.
2. Browse a private chronological timeline with reactions, comments, and collection saves.
3. Curate shared music collections together.
4. Explore entertaining statistics, taste comparisons, and playful achievements computed strictly from TwoTune activity.

TwoTune is **not** a public social network, **not** a Spotify clone, and **not** a music streaming player.

---

## 2. Scope Classification

### 2.1 MVP Scope (In-Scope for v1)

| Area | Included in MVP |
| --- | --- |
| **Accounts & Auth** | Email + password registration, login, logout, session management, profile display name & avatar initials/color. |
| **Private Two-Person Space** | Create a private space, generate a secure single-use invite link/code, join space (hard limit of **2 members** per space in MVP). |
| **Spotify Connection** | Individual Spotify OAuth 2.0 connection per user, connection status, disconnect/reconnect, automatic token refresh, graceful handling of revoked tokens. |
| **Music Search & Lookup** | Search Spotify tracks (and browse artist/album results to select tracks, or paste Spotify track URLs/URIs). |
| **Song Sharing** | Share a track to the space with an optional personal note (e.g., `"BRO YOU NEED TO LISTEN TO THIS."`). |
| **Shared Activity Feed** | Chronological timeline showing shared tracks, sharer, relative/exact timestamp, personal message, reactions, comment counts/previews, and collection additions. |
| **Song Detail & Threading** | Dedicated view/drawer for a shared track: artwork, metadata, "Open in Spotify" deep link, emoji reactions, comment thread, save-to-collection action. |
| **Shared Collections** | Create, rename, and delete collections (e.g., *"Songs that remind us of RDR2"*, *"Absolute bangers"*). Both members can add/remove shared tracks to/from any collection. |
| **Statistics & Achievements** | Entertaining comparison dashboard filtered by **This week**, **This month**, and **All time**, plus playful achievements calculated strictly from TwoTune DB data. |
| **Responsive Web + PWA** | First-class desktop sidebar dashboard and mobile bottom-nav app experience; installable PWA with manifest, icons, service worker, offline static fallback, and graceful offline/network-error handling. |
| **Web Push Notifications** | Opt-in Web Push notifications (VAPID) for new shared songs, reactions, and comments where supported by browser/OS, with honest platform-support messaging (iOS requires Home Screen PWA install on iOS 16.4+). |

### 2.2 Future Enhancements (Post-MVP, Not Built Now)

- **Steam Gaming Integration:** Recently played games, shared gaming activity, playtime comparisons, overlapping library, gaming achievements (architecture keeps external provider boundaries modular for this).
- **Multi-track / Album / Playlist Sharing:** Sharing full albums or curated Spotify playlists as first-class cards.
- **Additional Music Providers:** Apple Music / YouTube Music / Tidal link matching or cross-provider links.
- **Rich Push Controls:** Quiet hours, per-event notification toggles, notification deep-link actions.
- **Data Export:** Export shared history and collections as JSON/Markdown/CSV.
- **Optional Email / Passkey Auth:** Password reset via email, WebAuthn passkeys.

### 2.3 Explicitly Out of Scope

- Public profiles, followers, public feeds, or discovery of strangers.
- Spaces with 3+ members in MVP (enforced 2-member cap at DB/API level).
- In-app full-track audio playback or DRM streaming.
- Spotify-derived listening-time rankings, "Top Tracks / Recently Played" scraping, audio-feature mood/valence graphs, or restricted Spotify metadata analytics (per Spotify Developer Policy updates spanning Feb 2026 – Jan 7, 2027).
- React Native / Expo native mobile apps.
- Microservices or unnecessary multi-tenant enterprise billing/admin tooling.

---

## 3. Spotify Policy & Access Constraints (Verified Dec 2026)

Based on Spotify's 2026 platform changes and the **Developer Terms & Policy effective January 7, 2027**:

1. **Personal Tier (formerly Development Mode):**
   - Supports up to **5 authorized users** allowlisted in the Spotify Developer Dashboard—ideal for a 2-person private app without Business KYB verification.
   - **Requirement:** The developer account owning the Spotify Client ID **must hold an active Spotify Premium subscription**, and both brothers' Spotify accounts must be added to the app's user allowlist in the Spotify Developer Dashboard.
   - Quotas are pooled per developer account; `429 Too Many Requests` may indicate either rate limiting or `"reason": "QUOTA_EXCEEDED"`. Search requests must be debounced (`>= 350ms`) and track metadata cached cleanly for shared cards.
2. **Restricted / Removed Endpoints (Do Not Use):**
   - `GET /v1/recommendations`, `GET /v1/audio-features`, `GET /v1/audio-analysis`, `GET /v1/artists/{id}/related-artists`, `GET /v1/browse/featured-playlists`, `preview_url`, `popularity`, `genres`, and `available_markets` are restricted/removed in Personal Tier.
3. **Compliant Integration Boundary:**
   - OAuth 2.0 Authorization Code flow with minimal scope (`user-read-private`) so each user authenticates their own Spotify connection.
   - `GET /v1/search` (debounced, respecting lower result `limit` caps such as `limit=10`), `GET /v1/tracks/{id}` (resolving pasted Spotify track URLs/URIs), `GET /v1/albums/{id}` / `GET /v1/artists/{id}` (optional drill-down to select a track).
   - "Open in Spotify" links (`https://open.spotify.com/track/{id}` / `spotify:track:{id}`).
   - **No fabricated or Spotify-derived analytics:** Every metric on the Statistics Dashboard comes exclusively from TwoTune events (shares, reactions, comments, collection memberships).

---

## 4. Detailed Functional Requirements

### 4.1 Authentication & Private Space
- **Registration & Login:** Users sign up with `name`, `email`, and `password` (Argon2id/scrypt hashed). Sessions use `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies backed by a database `sessions` table so sessions can be listed/revoked.
- **Space Creation:** A user without a space can create one (e.g., `"Andrew & Bro's Clubhouse"`). Creating a space sets them as member #1 (`owner`) and generates a cryptographically random invite code/link with an expiry (default 7 days, regeneratable).
- **Space Joining:** User B opens the invite link or enters the invite code. Joining validates:
  - Invite exists, is unrevoked, and is not expired.
  - Space currently has `< 2` members (atomic DB transaction / row lock prevents race conditions creating a 3rd member).
  - User B is not already in another space.
- **Authorization Invariant:** Every space resource (shares, feed events, reactions, comments, collections, stats, push context) verifies the authenticated user is a member of that `spaceId`. Cross-space access returns `403`/`404`.

### 4.2 Spotify Connection
- Each member connects their own Spotify account from Onboarding or Profile/Settings.
- Backend generates a signed/stored `state` + PKCE `code_verifier`, redirects to Spotify Authorize, handles callback, exchanges code for `access_token` + `refresh_token`, encrypts tokens at rest (`AES-256-GCM`), and stores Spotify user ID + display name + avatar URL.
- Users can disconnect Spotify (revoking local encrypted tokens). Searching/sharing requires at least an active Spotify connection for the acting user (or clearly prompts them to connect Spotify).

### 4.3 Music Search & Sharing
- **Fast Share Flow (< 5 seconds):**
  1. Tap "Share a track" (floating/primary CTA on mobile Discover/Home, quick-share bar or modal on desktop).
  2. Type a query (`"Nights Frank Ocean"`) **or** paste a Spotify link (`https://open.spotify.com/track/...` or `spotify:track:...`).
  3. Select the track (card shows artwork, title, artist(s), album, duration).
  4. Optionally type a short personal message (up to 500 chars) and optionally pick collections to save it to right away.
  5. Submit → creates a `share` + corresponding feed activity, optimistically/immediately updates the feed, and dispatches a push notification (if brother subscribed).
- **URL Validation:** Supports `open.spotify.com/track/{id}` (including query params like `?si=...` and localized paths like `/intl-en/track/{id}`) and `spotify:track:{id}`. Rejects invalid/non-Spotify URLs with clear inline feedback. If someone pastes an album/artist link, show a helpful message or load its tracks for picking (see Open Questions).

### 4.4 Shared Activity Feed
- **Feed Updates & Real-Time Sync:**
  - Reverse-chronological stream of space activity:
    - **Song Shared** (primary rich card: album art, track title, artist, album, duration, sharer badge, relative timestamp, personal note, reaction pills, comment count, collection badges, "Open in Spotify" button).
    - **Collection Updates** (compact inline event when a member creates a collection or adds an existing shared track to a collection, linking to the collection/track).
  - **Live Server-Sent Events (SSE):** Authenticated per-space SSE stream pushes new shares, reaction toggles, comments, and collection changes immediately to both brothers' open sessions without manual page refreshes, paired with automatic reconnect and TanStack Query reconciliation.
  - Supports cursor-based pagination ("Load more"), manual refresh, and explicit **empty**, **skeleton loading**, and **retryable error** states.

### 4.5 Reactions & Comments
- **Reactions:** Quick curated emoji reaction bar (e.g., `🔥`, `❤️`, `🤯`, `😭`, `🔁`, `💀`) plus toggle on/off per user per share. One user can add multiple distinct emojis or toggle their own off; counts and "who reacted" avatars/initials are visible.
- **Comments:** Chronological discussion thread on each shared song. Supports creating and deleting one's own comment (within space). Note: comments & reactions appear cleanly on the Song Detail view and inline preview on Feed cards.

### 4.6 Shared Collections
- Any member can create a collection (`title`, optional `description`, optional `cover_emoji` or auto-generated 2x2 album-art collage from its tracks).
- Both members can edit collection title/description, add any shared track from the space into the collection, and remove tracks from it.
- Deleting a collection removes the collection and its join rows, **not** the underlying shared songs in the feed.

### 4.7 Statistics & Comparison Dashboard
- **Time-Range Filter:** `This week` (last 7 days or current calendar week—see Open Questions), `This month`, `All time`.
- **Core Comparisons (100% TwoTune DB-derived):**
  1. **Head-to-Head Scoreboard:** Total songs shared by User A vs User B + share ratio bar.
  2. **Reaction Magnet:** Most reacted-to recommendations (songs and sharer totals).
  3. **Top Shared Artists:** Artists appearing most often across shared tracks (with breakdown by who shared them).
  4. **Repeat Shared Tracks:** Tracks shared more than once (if any) or most-discussed tracks (highest comment + reaction engagement).
  5. **Sharing Rhythm:** Most active days of the week & monthly sharing trend chart.
  6. **Artist Overlap:** Artists both brothers have independently shared inside TwoTune ("Taste Overlap").
  7. **Top Collections:** Collections with the most tracks / recent activity.
- **Playful Achievements (Computed Live from Real Data):**
  - *DJ of the Month / Top Selector:* Member with more shares in the selected window (requires >= 1 share).
  - *Music Influencer:* Member whose shared tracks received the highest average or total reactions from the *other* member.
  - *Repeat Offender:* Member who shared the same artist >= 3 times.
  - *Music Gatekeeper:* Member with significantly fewer shares than their brother (when total shares >= 5).
  - *Taste Twins:* Unlocked when both members have shared >= 3 artists in common.
  - *Sleeper Hit:* A shared track that received a reaction or comment >= 7 days after it was shared.
  - *Night Owl:* Unlocked when a member shares tracks late at night (e.g., 00:00–04:59 local/UTC—note timezone handling in Open Questions).
  - Every achievement displays the exact rule/evidence (e.g., *"Shared Fred again.. 4 times"*) and shows a locked/progress state when not yet earned—**never fabricated**.

### 4.8 PWA & Offline Behaviour
- **Installable:** Web App Manifest (`manifest.webmanifest`) with `display: standalone`, `theme_color`, `background_color`, and 192x192 / 512x512 / maskable icons + Apple touch icon.
- **Service Worker (Workbox via `vite-plugin-pwa`):**
  - Precaches static app shell assets (JS, CSS, fonts, offline fallback page).
  - **Security rule:** Never caches `/api/*` private user responses in Service Worker `CacheStorage` (uses `NetworkOnly` for authenticated API routes). TanStack Query holds ephemeral in-memory view state during a session, cleared on logout.
  - Network outage shows a clean non-blocking offline banner and allows viewing already-loaded screen state or a friendly offline fallback when navigating cold.

---

## 5. Key Assumptions

1. **Self-hosted single deployment:** One Node.js + PostgreSQL deployment (Docker Compose) serves both brothers over HTTPS (required for PWA installability, Secure cookies, and Web Push).
2. **Invite-only onboarding:** No public user directory; registration is open only to create an account and either create a new space or redeem a valid invite code (optionally gated by an `ALLOW_PUBLIC_SIGNUP` or invite-required env flag if hosted publicly on the internet).
3. **English UI copy** for MVP.
4. **Timezone:** Browser-reported IANA timezone (or UTC fallback) passed/stored per user for accurate "This week" / "Night Owl" calculations.

---

## 6. Resolved Decisions (Confirmed)

| # | Decision | Confirmed Choice |
| --- | --- | --- |
| **Q1** | **Space creation guard** | Support optional `SPACE_CREATION_SECRET` and `MAX_SPACES` env configuration so a self-hosted server can restrict new space creation while dev/tests stay unrestricted. |
| **Q2** | **Sharing unit** | **Tracks** are the sole share unit in MVP; searching artists/albums allows drilling down to pick a track to share. |
| **Q3** | **Real-time feed updates** | **Server-Sent Events (SSE)** in MVP (`GET /api/feed/stream`) for instant live updates across both brothers' sessions. |
| **Q4** | **Duplicate track sharing** | Allowed, with a gentle *"Already shared by [Name] on [Date]"* hint in the composer so repeat favorites still work naturally. |
| **Q5** | **Package manager & local testing** | Standardize on **npm workspaces**; run dev & verification directly in local Node + browser without requiring Docker for testing (`docker-compose.yml` remains final deployment config). |
