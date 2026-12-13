# TwoTune

A private two-person music sharing clubhouse, shared collection vault, and playful taste dashboard built as a responsive web app + PWA.

## Quick Local Run (No Docker Needed)

1. Copy `.env.example` to `.env` and fill in your Spotify Developer Dashboard credentials (`SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`).
   - Make sure `http://127.0.0.1:5173/api/integrations/spotify/callback` is registered as a Redirect URI in your Spotify App (Personal Tier).
   - Ensure both brothers' Spotify accounts are allowlisted in the Spotify Developer Dashboard (Personal Tier requires the app owner to have Spotify Premium).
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
