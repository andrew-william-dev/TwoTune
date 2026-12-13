# TwoTune — Testing & Verification Strategy (`TESTING.md`)

**Version:** 0.1.0 (Phase 1 Draft)

---

## 1. Testing Pyramid & Tooling

| Layer | Tooling | Scope | Target Speed |
| --- | --- | --- | --- |
| **Unit Tests** | Vitest | Shared Zod schemas, Spotify URL parser, achievement rules, stats window calculations, AES-256-GCM token crypto, `scrypt` hashing. | `< 5s` |
| **API Integration Tests** | Vitest + Fastify `app.inject()` + PostgreSQL (`PGlite` in-memory or `DATABASE_URL`) | Full HTTP request → validation → Drizzle DB → authorization & SSE checks (with mocked Spotify HTTP adapter via interface injection). | `< 20s` |
| **Frontend Component Tests** | Vitest + React Testing Library | Feed card states, reaction toggle optimistic UI, share composer validation, empty/error states, stats filter switching. | `< 15s` |
| **End-to-End (E2E) Tests** | Playwright (Desktop `1440x900` + Mobile `390x844`) | Full two-user journey across two browser contexts, responsive layout assertions, PWA manifest/SW registration checks. | `< 60s` |

> **Strict Integrity Rule:** Every test must assert real behavior against a clean test state. No skipping failed assertions or faking passing metrics.

---

## 2. Critical Security & Authorization Test Cases

1. **Cross-Space Isolation:**
   - Create Space 1 (User A + User B) and Space 2 (User C + User D).
   - Verify User C receives `403`/`404` when attempting to read/react/comment/modify Space 1's shares, feed, collections, or stats.
2. **Two-Member Space Cap:**
   - User A creates space; User B joins via invite.
   - User C attempts to join with the same or a new invite → rejected with `409 SPACE_FULL`.
   - Concurrent join test (`Promise.all([joinB, joinC])`) → exactly one succeeds and one fails with `SPACE_FULL`.
3. **Invite Lifecycle:**
   - Expired or revoked invite code → rejected (`400`/`404`).
   - User already in a space attempting to join/create another → rejected (`409 ALREADY_IN_SPACE`).
4. **Spotify Token Isolation & Failure Modes:**
   - Encrypted tokens in DB never equal plaintext tokens.
   - API responses (`/api/auth/me`, `/api/feed`) never leak `access_token`, `refresh_token`, or `password_hash`.
   - Mocked Spotify `401 invalid_grant` marks connection `'revoked'` and returns `SPOTIFY_RECONNECT_REQUIRED`.
   - Mocked Spotify `429` (`QUOTA_EXCEEDED` vs rate limit) returns clean `429`/`503` error without crashing or hanging.

---

## 3. Core Acceptance Criteria (MVP Gate)

### Authentication & Onboarding
- [ ] User A can register, log out, and log back in with persisted session.
- [ ] User A can create a private space and copy an invite link/code.
- [ ] User B can register and join User A's space using the invite link/code.
- [ ] A 3rd user cannot join the full 2-person space.

### Spotify & Music Sharing
- [ ] Each user can initiate Spotify OAuth, complete callback (real or integration-tested mock), see connected status, and disconnect.
- [ ] Pasting `https://open.spotify.com/track/...` or `spotify:track:...` resolves track metadata and warns if invalid.
- [ ] Searching tracks returns results with artwork, artist, title, and duration; empty/error/rate-limit states render clearly.
- [ ] Sharing a song with a message takes <= 3 clicks/taps and immediately appears in the shared feed (and pushes live via SSE to the other member's open session).

### Feed, Reactions, Comments & Collections
- [ ] Feed renders chronological shares, sharer identity, timestamps, personal messages, reactions, and comment counts.
- [ ] Empty feed displays a welcoming prompt and quick-share CTA (no blank screen).
- [ ] Both users can toggle reactions and post/delete their own comments on Song Detail.
- [ ] Both users can create collections, add shared songs, remove items, and edit/delete collections without deleting feed shares.

### Statistics & Achievements
- [ ] Switching between `This week`, `This month`, and `All time` updates all counts, charts, and achievements.
- [ ] All statistics match exact DB row counts (verified by integration tests).
- [ ] Achievements remain locked when criteria are unmet (zero fabricated stats) and display accurate evidence text once unlocked.

### Responsive UI & PWA
- [ ] Desktop (`1440x900`) shows sidebar navigation and spacious multi-column layouts without horizontal overflow.
- [ ] Mobile (`390x844`) shows bottom navigation bar, touch-friendly controls (`>= 44px` tap targets), and no horizontal overflow.
- [ ] `manifest.webmanifest` is valid, service worker registers cleanly, static shell assets cache without caching `/api/*`, and offline banner appears when network is disconnected.
