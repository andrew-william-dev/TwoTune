# TwoTune — System Architecture (`ARCHITECTURE.md`)

**Version:** 0.1.0 (Phase 1 Draft)

---

## 1. Architectural Principles

1. **Modular Monolith:** Single TypeScript repository with clean separation between `apps/web` (React PWA), `apps/api` (Fastify backend), and `packages/shared` (Zod schemas, shared domain types, achievement/date helpers). No microservices.
2. **Strict Boundary Between Integration and Domain:** Spotify OAuth, token lifecycle, rate-limit handling, and catalog mapping live behind an isolated `integrations/spotify` adapter in the backend. Future integrations (e.g., `integrations/steam`) follow the exact same provider pattern without touching core music-sharing tables.
3. **Space-Scoped Authorization by Construction:** Every domain query and mutation requires a verified `(userId, spaceId)` membership context injected by auth/space middleware.
4. **Backend-Owned Secrets:** Spotify Client Secret, session signing/encryption keys, and VAPID private keys live strictly in backend environment variables. The browser never receives Spotify tokens or secrets.

---

## 2. Technology Stack & Deviations Check

Matches all requested stack preferences with the following concrete selections:

| Layer | Choice | Rationale |
| --- | --- | --- |
| **Frontend** | React 19 + TypeScript (strict) + Vite | Fast builds, first-class TS, clean PWA plugin support (`vite-plugin-pwa`). |
| **UI & Styling** | Tailwind CSS + shadcn/ui (Radix primitives) + Lucide icons | Requested primary foundation; full ownership of component code for dark-first music clubhouse styling. |
| **Routing & Data** | React Router v7 + TanStack Query v5 | Clean route splitting and declarative server-state caching, optimistic reactions, and error/loading states. |
| **Client State** | React Context + minimal Zustand (only if needed, e.g., quick-share modal/toast queue) | Avoids overengineering; TanStack Query owns server data. |
| **Charts** | Recharts (via shadcn/ui chart wrappers) | Lightweight, responsive SVG charts styled cleanly with CSS theme tokens. |
| **Backend** | Node.js + TypeScript (strict) + **Fastify** | Fastify chosen over Express for native schema/TypeScript ergonomics, structured Pino logging, and clean plugin encapsulation. |
| **Validation** | **Zod** | Single source of truth for env config, API request/response validation, and shared frontend/backend types. |
| **Database & ORM** | **PostgreSQL 16** + **Drizzle ORM** + `drizzle-kit` | Type-safe SQL queries, explicit indexes/constraints, lightweight migrations, easy Docker Compose hosting. Supports standard `pg` (`postgres://...`) in production and optional local `PGlite` (`@electric-sql/pglite`) when running locally without a system Postgres daemon or Docker. |
| **Testing** | Vitest + React Testing Library + Supertest/Fastify `inject` + Playwright | Fast unit/API integration tests and real mobile+desktop E2E verification. |

> **Stack Note:** Fastify is selected from the suggested `Express or Fastify` pair; `npm` workspaces are used for package management. For local development and browser/automated testing without Docker or a local Postgres service, the Drizzle adapter can boot an embedded PostgreSQL (`@electric-sql/pglite`) instance backed by local disk/memory while using the identical `pg-core` schema and SQL migrations as `pg` in production.

---

## 3. Repository Structure

```text
TwoTune/
├── apps/
│   ├── api/                        # Fastify backend
│   │   ├── src/
│   │   │   ├── config/             # Zod-validated env config
│   │   │   ├── db/                 # Drizzle client, schema, migrations, seed (dev only)
│   │   │   ├── middleware/         # Auth session, space membership guard, error handler
│   │   │   ├── modules/            # Domain modules (auth, spaces, shares, collections, stats, notifications)
│   │   │   ├── integrations/       # External providers
│   │   │   │   └── spotify/        # OAuth, AES-GCM token crypto, API client, rate-limit handler
│   │   │   ├── app.ts              # Fastify app factory (testable via inject())
│   │   │   └── server.ts           # HTTP server entrypoint
│   │   └── tests/                  # Unit & integration tests
│   └── web/                        # React + Vite PWA frontend
│       ├── public/                 # App icons, offline fallback assets
│       ├── src/
│       │   ├── components/
│       │   │   ├── ui/             # Customized shadcn/ui primitives
│       │   │   ├── layout/         # Desktop sidebar shell, mobile bottom nav shell
│       │   │   ├── share/          # Track search, URL paste, share composer modal/sheet
│       │   │   ├── feed/           # Activity cards, reactions, comment thread
│       │   │   └── stats/          # Charts, comparisons, achievement badges
│       │   ├── hooks/              # Auth, space, PWA install, push subscription hooks
│       │   ├── lib/                # API client, query keys, formatting utilities
│       │   ├── pages/              # Route screens (9 core screens)
│       │   ├── sw.ts / manifest    # PWA service worker & push listener
│       │   └── main.tsx
│       └── tests/                  # Component & Playwright E2E tests
├── packages/
│   └── shared/                     # Shared Zod schemas, constants, achievement definitions, types
├── docker-compose.yml              # Postgres + API + Web/Nginx reverse proxy
├── .env.example
└── *.md                            # Specification & architecture docs
```

---

## 4. Core Architectural Flows

### 4.1 Authentication & Session Architecture
- **Password Hashing:** Node `crypto.scrypt` with per-user random 16-byte salt (or `argon2` if native build works cleanly on Windows/Docker—`node:crypto` `scrypt` has zero native addon risk across Windows & Alpine Docker while staying memory-hard with tuned `N/r/p`).
- **Sessions:** Opaque 256-bit cryptographically random session token stored as a SHA-256 hash in PostgreSQL `sessions` table (`expires_at` 30 days, sliding renewal when < 15 days left).
- **Cookie Settings:** `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure=true` when `NODE_ENV=production` / HTTPS.
- **CSRF Protection:** `SameSite=Lax` cookie + `Origin`/`Referer` verification on state-changing requests (`POST`, `PATCH`, `PUT`, `DELETE`) + JSON content-type enforcement.

### 4.2 Private Two-Person Space & Invite Flow
```
User A (authenticated) ──POST /api/spaces──► Creates space + space_members(role='owner')
                       ──POST /api/spaces/current/invites──► Generates high-entropy invite token (stored hashed)
User B (authenticated) ──POST /api/spaces/join──► DB Transaction:
   1. Lock space row (SELECT ... FOR UPDATE)
   2. Verify invite valid, unrevoked, unexpired
   3. Verify COUNT(space_members) < 2
   4. Verify User B has no existing space membership
   5. Insert space_members(role='member') + mark invite redeemed
```
This guarantees **at most 2 members** even under concurrent join attempts.

### 4.3 Spotify OAuth, Token Security & API Boundary
- **Encryption at Rest:** `access_token` and `refresh_token` are encrypted with `AES-256-GCM` using `SPOTIFY_TOKEN_ENCRYPTION_KEY` (32-byte key from env, stored as `iv:authTag:ciphertext`).
- **OAuth State Security:** Short-lived `oauth_states` DB row (10-minute TTL) storing random `state`, `pkce_verifier`, `user_id`, and `provider='spotify'`. Validated and deleted atomically on callback to prevent CSRF/replay.
- **Token Refresh:** Before calling Spotify on behalf of a user, `SpotifyClient` checks `expires_at` (with 60s buffer). Concurrent requests for the same user coalesce onto a single in-flight refresh promise so Spotify refresh tokens aren't raced.
- **Revocation / Disconnection Handling:**
  - If Spotify returns `401` / `invalid_grant` during refresh, mark `external_connections.status = 'revoked'`, clear tokens, and return a structured `SPOTIFY_RECONNECT_REQUIRED` code so the UI prompts that user to reconnect cleanly.
  - Manual disconnect deletes the connection row (past shared tracks remain visible in TwoTune using stored display metadata).
- **Rate Limit & Quota Protection:**
  - Frontend debounces search typing (`400ms`) and requires `>= 2` characters.
  - Backend includes a short in-memory LRU cache (`5 min` TTL) for identical search queries `(query, type, market)` to conserve Personal Tier pooled quota.
  - On HTTP `429`, inspect `Retry-After` header and JSON body (`reason === 'QUOTA_EXCEEDED'`) and return clear `429` / `503` user-facing errors without blind retry loops.
- **Track Metadata Storage:** When a song is shared, TwoTune stores a `tracks` record containing compliant display metadata (`spotify_track_id`, `name`, `artist_names`, `artist_ids`, `album_name`, `album_id`, `artwork_url`, `duration_ms`, `spotify_url`, `spotify_uri`). This avoids hammering Spotify on every feed load and keeps feed rendering fast and reliable. We do **not** fetch or store restricted fields (`popularity`, `genres`, `audio_features`, `preview_url`, or user listening history).

### 4.4 Real-Time Feed Updates via SSE
- Single-process per-space event hub (`spaceEvents`) emits lightweight typed events (`share:created`, `reaction:toggled`, `comment:created`, `comment:deleted`, `collection:updated`, `member:joined`) whenever a mutation commits.
- Authenticated endpoint `GET /api/feed/stream` opens a `text/event-stream` response after verifying session + space membership, sends `25s` keepalive comments (`: ping\n\n`), and cleans up listeners on socket close.
- Frontend `useSpaceEvents` hook manages `EventSource` connection (with automatic browser reconnect) and updates/invalidates the corresponding TanStack Query keys (`['feed']`, `['share', shareId]`, `['collections']`, `['stats']`).

### 4.5 Statistics & Achievements Engine
- Pure TypeScript domain module (`statsService`) querying PostgreSQL (`shares`, `share_reactions`, `share_comments`, `collections`, `collection_items`, `tracks`).
- **Zero Spotify API calls** during stats calculation.
- Time filters (`week`, `month`, `all`) convert cleanly into UTC timestamp boundaries using the space/user timezone offset.
- Achievements are evaluated deterministically via pure functions covered by unit tests, returning `{ id, title, description, unlocked, winnerUserId, progressText, evidenceText }`.

### 4.6 PWA & Web Push Architecture
- **Build:** `vite-plugin-pwa` in `injectManifest` mode using Workbox so we control both static precaching and `push` / `notificationclick` Service Worker event handlers.
- **Caching Rules:**
  - Precache built app shell (`index.html`, JS/CSS bundles, SVG/PNG icons).
  - `NetworkOnly` for `/api/**` — private feed, auth, and user data are never persisted in `CacheStorage`.
  - `StaleWhileRevalidate` (with bounded max entries/age) permitted for public Spotify album artwork CDN (`i.scdn.co`) only if desired, or `CacheFirst` with expiration `<= 7 days` for fast cover-art rendering without stale bloat.
  - `NavigationRoute` fallback to offline shell notice when offline.
- **Web Push:**
  - Standard Web Push (`web-push` npm package + VAPID keys) stored per browser/device in `push_subscriptions`.
  - Platform reality handled transparently: works on Desktop Chrome/Edge/Firefox, Android Chrome/PWA, and iOS 16.4+ **only when installed to Home Screen**. Unsupported browsers hide or explain the limitation instead of throwing errors.

### 4.7 Extensibility for Future Steam Integration
- `external_connections` table uses `(user_id, provider, ...)` where `provider` is an enum/string (`'spotify'`, future `'steam'`).
- Activity feed uses a polymorphic `activity_type` or feed projection so future `'game_shared'` or `'steam_milestone'` cards can plug into the timeline without breaking music shares.
- No Steam tables, routes, or UI stubs are created in MVP.

---

## 5. Deployment Topology (Docker Compose Target)

In production / self-hosted deployment:
- **`caddy` or `nginx` (reverse proxy):** Terminates HTTPS (required for PWA + Web Push + Secure cookies), serves the static built `apps/web` bundle, and proxies `/api/*` to `apps/api`.
- **`api` container:** Runs Fastify Node.js server (`apps/api`), runs Drizzle migrations on deploy/startup.
- **`postgres` container:** PostgreSQL 16 with persistent volume (`pgdata`).

In local development:
- Vite dev server (`localhost:5173`) proxies `/api` to Fastify (`localhost:3001`), backed by embedded `PGlite` (zero-setup default) or an external `DATABASE_URL` PostgreSQL instance.
