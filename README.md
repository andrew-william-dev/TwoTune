# TwoTune

A private two-person music sharing clubhouse with Spotify in-app playback, a personal song queue, shared collection banners, and a playful taste dashboard built as a responsive web app + PWA.

## In-App Playback

Tracks can be played from the feed, Discover, share details, and collections using Spotify's official embedded player. Discover search results can be played or queued without sharing them first. The player stays compact by default and can be expanded to show Spotify's full embed. Add songs to a personal queue, play a song next, reorder or remove queued tracks, and choose shuffle, repeat, automatic next-track, and artist-radio auto-fill behavior. Auto-fill uses Spotify Search to add more tracks by the current track's artist when the queue ends; it requires a connected Spotify account.

Use **Jam** to start or join the shared queue for your TwoTune space. The host controls playback, while everyone in the group can add or prioritize tracks directly from Spotify search. The current track, play/pause state, and queue sync between open clients; playback position can drift slightly because each client uses its own Spotify embed. Leaving the jam restores your personal queue. The jam is stored in the database and remains active until the host ends it. Personal queues and preferences are stored per user in that browser and are not synchronized to other devices. Spotify's player may require each listener to start playback inside the embed, depending on browser autoplay rules and Spotify account/region availability.

## Quick Local Run (No Docker Needed)

1. Copy `.env.example` to `.env` and fill in your Spotify Developer Dashboard credentials (`SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`).
   - Make sure `http://127.0.0.1:5173/api/integrations/spotify/callback` is registered as a Redirect URI in your Spotify App (Personal Tier).
   - Ensure both brothers' exact Spotify accounts are allowlisted in the Spotify Developer Dashboard (Personal Tier requires the app owner to have Spotify Premium). If profile connection returns 403, add the account under the app's allowed users, then reconnect and approve `user-read-private`.
2. Install & start:
   ```bash
   npm install
   npm run dev
   ```
3. Open `http://127.0.0.1:5173` in your browser.
   - By default, `DATABASE_URL` is blank so TwoTune runs an embedded local PostgreSQL (`PGlite`) stored in `.twotune/pgdata`.

## Optional Demo Seed (Development Only)

```bash
npm run db:seed --workspace=@twotune/api
```

## Verification Commands

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

## Self-Hosting with Docker Compose

Put the `web` service behind an HTTPS reverse proxy (Caddy/Traefik/Cloudflare Tunnel) so PWA installability, Secure session cookies, and Web Push work cleanly.

```bash
docker compose up -d --build
```

## Deploying to Vercel

The Vercel configuration deploys the Vite frontend and Fastify API together. The API runs as a Vercel Function and requires a persistent PostgreSQL database; do not use the local PGlite database in production because Vercel function filesystems are temporary and isolated per instance. The existing PostgreSQL schema works with a Neon database provisioned through the Vercel Marketplace. Production builds run database migrations before publishing the new deployment; preview builds do not change the production schema.

One-time setup from the repository root:

```bash
npx vercel@latest link
npx vercel@latest install neon
```

Configure these production environment variables in the linked Vercel project:

- `DATABASE_URL` — the Neon PostgreSQL connection string.
- `SESSION_SECRET` — a unique production secret.
- `SPOTIFY_TOKEN_ENCRYPTION_KEY` — a unique 64-character hexadecimal key.
- Enable Vercel system environment variables so the API can derive the preview and production origins. Set `APP_URL` and `API_URL` manually only when using custom domains or a separately hosted API.

Then deploy with:

```bash
npx vercel@latest --prod
```

The Vercel system URL is used as the app origin when `APP_URL` is omitted. After the first deployment, set `SPOTIFY_REDIRECT_URI` to `https://<production-domain>/api/integrations/spotify/callback` in both the Vercel project and Spotify Developer Dashboard. Keep Spotify credentials in the Vercel server environment, never in `VITE_` variables. Vercel builds use 15-second visible-page polling instead of SSE to avoid keeping serverless functions open; self-hosted builds retain SSE.
