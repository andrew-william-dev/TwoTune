# TwoTune — Implementation Roadmap (`ROADMAP.md`)

**Version:** 0.1.0 (Phase 1 Draft)

Each phase ends with verification gates: `tsc --noEmit`, linter, unit/integration tests, and responsive UI checks (desktop & mobile viewports). No phase begins until regressions from the previous phase are resolved.

---

## Phase 0 — Discovery & Policy Research (Completed)
- Inspected empty Git repo (`main` branch, `origin` remote configured).
- Checked local Node (`v26.15.0`) / npm (`11.21.3`) tooling.
- Audited Spotify Developer Policy (Feb 2026 lockdown & Jan 7, 2027 terms): verified Personal Tier (<= 5 allowlisted users, Premium developer account required), removed restricted endpoints (`recommendations`, `audio-features`, `popularity`, `genres`, `preview_url`), and scoped TwoTune analytics strictly to internal activity.

## Phase 1 — Product & Technical Specification (Current)
- Author `SPEC.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`, `ROADMAP.md`, `TESTING.md`, `DESIGN.md`.
- Review unresolved decisions (`SPEC.md` §6) with the user before starting Phase 3 implementation.

## Phase 2 — Architecture & Design Sign-off
- Finalize workspace layout (`apps/web`, `apps/api`, `packages/shared`), env schema, Drizzle schema definitions, component tokens, and wireframe behavior across desktop & mobile breakpoints.

---

## Phase 3 — Incremental Implementation

### Milestone 3.1: Project Foundation & Design System
- Initialize monorepo workspaces, strict `tsconfig.base.json`, ESLint/Prettier, Vitest setup, and `.env.example`.
- Configure Tailwind CSS + shadcn/ui dark-first theme tokens (`DESIGN.md`) and base UI primitives (`Button`, `Card`, `Input`, `Badge`, `Dialog`, `Sheet`, `Skeleton`, `Toast`).
- Set up Fastify app factory, Pino logger, Zod env validation, PostgreSQL connection + Drizzle config, and `/api/health`.

### Milestone 3.2: Responsive Application Shell
- Build Desktop layout (persistent sidebar + main content container + optional right contextual panel).
- Build Mobile layout (compact top header + fixed 5-tab bottom navigation bar: Home, Discover, Collections, Stats, Profile).
- Implement route scaffolding for all 9 screens + loading/error boundaries.

### Milestone 3.3: PWA Configuration
- Configure `vite-plugin-pwa` (`injectManifest`) with Web App Manifest, custom SVG/PNG/maskable icons, theme colors, offline fallback handling, and strict `NetworkOnly` policy for `/api/*`.
- Add non-intrusive PWA install prompt helper & offline status banner.

### Milestone 3.4: Authentication
- Implement `users` & `sessions` Drizzle tables + migrations.
- Build `scrypt` password hashing, `HttpOnly` cookie session middleware, CSRF origin checks, `/api/auth/*` endpoints.
- Build Onboarding / Login / Register screens and protected route guards.

### Milestone 3.5: Private Two-Person Shared Space
- Implement `spaces`, `space_members`, `space_invites` tables + atomic join transaction (`<= 2` members).
- Build Create Space & Join via Invite Code/Link flow, copyable invite link, and regenerate invite action.

### Milestone 3.6: Spotify Account Connection
- Implement `external_connections` & `oauth_states` tables + AES-256-GCM token encryption.
- Build Spotify OAuth Authorization Code + PKCE flow, token refresh coalescing, revocation handling, and Profile/Settings integration card.

### Milestone 3.7: Music Search & Sharing
- Implement `tracks` & `shares` tables.
- Build debounced Spotify track/artist/album search (`/api/spotify/search`), URL resolver (`/api/spotify/resolve-url`), rate-limit/quota error UX, and fast Share Composer (mobile bottom sheet / desktop modal) with optional note and collection pre-selection.

### Milestone 3.8: Shared Activity Feed & Real-Time SSE
- Implement `/api/feed` cursor pagination, unified feed item projection (shares + collection additions), and `/api/feed/stream` SSE live event hub.
- Build rich Activity Cards, empty state (first-share welcome), skeleton loaders, error retry, live SSE query sync, and "Open in Spotify" deep links.

### Milestone 3.9: Reactions & Comments
- Implement `share_reactions` & `share_comments` tables and endpoints.
- Build interactive emoji reaction bar with optimistic updates and Song Detail view/drawer with full comment thread.
- Add optional Web Push notification support (`push_subscriptions`, VAPID, SW push handler) for shares and comments where supported.

### Milestone 3.10: Shared Collections
- Implement `collections` & `collection_items` tables and CRUD endpoints.
- Build Collections grid (2x2 album-art collages), Collection Detail page, add-to-collection picker on feed/detail, and remove/edit actions.

### Milestone 3.11: Statistics & Comparison Dashboard
- Build pure TypeScript `statsService` & `achievements` calculator (`week | month | all` filters).
- Build playful comparison cards, Recharts visualizations, taste overlap list, and evidence-backed achievement badges.

### Milestone 3.12: Deployment Configuration & Hardening
- Author multi-stage `Dockerfile`s, `docker-compose.yml` (Postgres + API + Web/Caddy/Nginx), and self-hosting guide (`README.md`).
- Security audit (headers, rate limiting, input sanitization, space isolation checks).

---

## Phase 4 — End-to-End Verification
- Execute the full 12-step user journey (User A & User B registration → space creation & invite → Spotify connection → sharing → feed → reactions/comments → collections → stats → PWA installability → desktop & mobile checks).
- Run full unit, integration, and Playwright E2E suites cleanly and fix any defects.

---

## Future Scope (Post-MVP)
- Steam gaming integration (`integrations/steam` + `external_connections` with `provider = 'steam'`).
- Album/playlist first-class sharing cards.
- SSE live feed updates & notification preference toggles.
