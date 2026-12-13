# TwoTune — Design System & UI Specification (`DESIGN.md`)

**Version:** 0.1.0 (Phase 1 Draft)

---

## 1. Visual Direction: "Late-Night Vinyl Clubhouse"

TwoTune should feel like a cozy, personal dark-mode music room built for two brothers—never a sterile SaaS admin panel and never a Spotify clone.

### Core Aesthetic Principles
1. **Dark-First Rich Surfaces:** Deep charcoal/obsidian backgrounds (`#0B0B10`) layered with elevated slate-violet cards (`#14141F` and `#1B1B29`), crisp `1px` subtle borders (`rgba(255,255,255,0.08)`), and soft ambient color bleed from album artwork.
2. **Controlled Color Accents:**
   - **Primary Accent — Electric Violet/Purple (`#8B5CF6` / `#A855F7`):** Primary CTAs, active nav highlights, User A identity default.
   - **Secondary Accent — Warm Neon Pink (`#EC4899` / `#F472B6`):** Playful highlights, reactions, User B identity contrast.
   - **Tertiary Accent — Subtle Mint Green (`#22C55E` / `#34D399`):** "Open in Spotify" links, connected status badges, positive deltas.
3. **Avoid Visual Clutter:** No heavy glassmorphism (`backdrop-blur` used sparingly only on sticky mobile nav/header), no multi-color rainbow gradients everywhere, no loud animated confetti unless earning an achievement.
4. **Album Art as Hero:** Square rounded album covers (`rounded-xl`, soft shadow) carry the visual warmth on every card.

---

## 2. Typography & Tokens

- **Display / Headings:** `Plus Jakarta Sans` or `Outfit` (tight tracking `-0.02em`, crisp weights `600`/`700`).
- **Body / UI:** `Inter` (clean readability for notes, comments, and stats labels).
- **Tabular Numerals:** `tabular-nums` on durations (`3:42`), counts, and leaderboard numbers.

### Color Token Map (Tailwind / CSS Variables)
| Token | Hex / Value | Usage |
| --- | --- | --- |
| `--bg-canvas` | `#0B0B10` | App background |
| `--bg-surface` | `#13131D` | Cards, panels, feed items |
| `--bg-elevated` | `#1B1B28` | Hover states, modals, bottom sheets |
| `--border-subtle` | `rgba(255, 255, 255, 0.08)` | Card & divider hairlines |
| `--text-primary` | `#F4F4F8` | Titles, track names, primary copy |
| `--text-secondary` | `#A1A1B5` | Artists, timestamps, helper text |
| `--accent-purple` | `#8B5CF6` | Primary buttons, focus rings |
| `--accent-pink` | `#EC4899` | Secondary highlights, reactions |
| `--accent-green` | `#22C55E` | Spotify connection & open-link pill |
| `--danger` | `#EF4444` | Errors, destructive confirmations |

---

## 3. Responsive Layout & Navigation

Breakpoints follow Tailwind defaults (`sm: 640px`, `md: 768px`, `lg: 1024px`, `xl: 1280px`), with primary structural switch at **`md` (`768px`) / `lg` (`1024px`)**:

### Desktop (`>= 1024px`, also comfortable down to `768px`)
- **Left Sidebar (`240px` fixed):** TwoTune wordmark, Private Space badge (showing both brothers' avatar pills & online/Spotify status), navigation links (`Home Feed`, `Discover & Share`, `Collections`, `Stats & Awards`, `Profile & Settings`), and a prominent **"Share a Track"** CTA button.
- **Main Content Area:** Centered readable column (`max-w-3xl` for Feed, `max-w-5xl` for Collections & Stats).
- **Optional Right Contextual Panel (`xl: >= 1280px` on Home Feed):** Compact "This Week Between Us" scoreboard widget + quick-access recent collections so desktop feels rich without crowding the feed.

### Mobile (`< 768px` — Deliberate Mobile-First Design)
- **Top Compact Header (`56px`):** Space name + quick Spotify status dot / install badge (or page title with back button on detail screens).
- **Fixed Bottom Navigation Bar (`64px` + `env(safe-area-inset-bottom)`):**
  1. `Home` (Activity Feed)
  2. `Discover` (Search & Share Music — centered or highlighted quick-share flow)
  3. `Collections`
  4. `Stats`
  5. `Profile`
- **Touch Ergonomics:** Minimum `44x44px` tap targets, bottom sheets (`Sheet`) instead of centered desktop modals for Share Composer, Add-to-Collection picker, and Song Detail on small screens.

---

## 4. Required Screens (9 Core Views)

### Screen 1: Onboarding & Account Creation (`/login`, `/register`)
- Clean centered dark card with subtle violet/pink ambient glow, TwoTune mark, tab/link switch between **Sign In** and **Create Account**, inline Zod validation errors, and optional invite-code detection when arriving from `/invite/:code`.

### Screen 2: Private Space Creation & Invitation (`/onboarding/space`, `/invite/:code`)
- If authenticated without a space, user sees two clear cards:
  - **Create a Private Space:** Name your clubhouse → generates invite link + 8-char code with one-click copy & Web Share API button on mobile.
  - **Join Your Brother's Space:** Paste invite link or enter code.
- Shows live "Waiting for brother to join..." state with invite regeneration until the 2nd member arrives.

### Screen 3: Spotify Connection (`/onboarding/spotify` & integrated in Profile)
- Clear explanation of why Spotify is connected (*"Search tracks, load artwork, and jump straight into Spotify—we never post without asking or track your private listening minutes"*).
- Single "Connect Spotify" button + option to finish later (though sharing/search prompts connection if missing).

### Screen 4: Home / Shared Activity Feed (`/`)
- Quick-share prompt bar at top (*"Got a track stuck in your head? Drop it here..."*).
- Filter pills (`All Activity`, `Songs Only`, `Collections`).
- **Song Activity Card:**
  - Header: Sharer avatar + name + `"shared a track"` + relative timestamp (`"2h ago"`, tooltip shows exact date/time).
  - Personal note bubble if present (`"BRO YOU NEED TO LISTEN TO THIS."`).
  - Embedded Track Card: `64x64` (mobile) / `80x80` (desktop) album art, track title, artist(s), album, duration, and green **"Open in Spotify"** action.
  - Footer: Interactive emoji reaction pills (`🔥 1`, `+ React`), comment count button, and `"Save to collection"` bookmark button.
- **Empty State:** Friendly illustration/icon, `"Your clubhouse is quiet — drop the very first track!"`, and primary CTA button.

### Screen 5: Search & Share Music (`/discover` + Quick Share Sheet/Modal)
- **Unified Input:** Search by track, artist, or album **OR** paste a Spotify URL (`open.spotify.com/track/...`).
- **Segmented Search Filter:** `Tracks` | `Artists` | `Albums` (drilling into an artist/album shows its tracks to pick and share).
- **Share Composer Step:** Selected track preview + duplicate-share notice if already shared before + optional personal message input + optional collection checkboxes + instant **Share to Space** button.

### Screen 6: Song Detail & Reactions (`/shares/:shareId`)
- Large album artwork hero with subtle blurred backdrop tint sampled from theme, track metadata, explicit badge if applicable, duration, and prominent **"Open in Spotify"** button.
- Original sharer card + personal note + collection tags (`+ Add to collection`).
- Full reaction breakdown (showing which brother reacted with which emoji).
- Chronological comment thread with sticky bottom reply bar (mobile-friendly keyboard behavior).

### Screen 7: Shared Collections (`/collections` & `/collections/:id`)
- **Index:** Grid of collection cards (`2 cols` on tablet/desktop, `1–2 cols` compact on mobile) featuring a 2x2 album-art collage (or emoji placeholder when empty), title, track count, and last-updated badge + **"New Collection"** button.
- **Detail:** Collection header (title, description, edit/delete actions) + ordered track list showing who originally shared each track and who added it to the collection, with quick "Open in Spotify" and remove actions.

### Screen 8: Statistics & Comparison Dashboard (`/stats`)
- Top segmented time filter: `This week` | `This month` | `All time`.
- **Top Hero Card — "Who's Running the Aux?":** Playful head-to-head split bar comparing total shares between User A (purple) and User B (pink).
- **Entertaining Metric Cards:**
  - *Reaction Magnet* (most reacted-to share)
  - *Taste Overlap* (artists both brothers have shared)
  - *Most Shared Artists* (horizontal bar comparison)
  - *Sharing Rhythm* (weekday bar chart + monthly trend)
  - *Top Collections*
- **Playful Achievements Shelf:** Grid of collectible badge cards (locked badges appear dimmed with progress/criteria; unlocked badges glow softly with winner avatar and exact DB evidence).

### Screen 9: Profile & Integration Settings (`/settings`)
- Profile editor (display name, avatar accent color, timezone).
- Space overview (member list, invite management if 1/2 joined).
- **Integrations:** Spotify connection status card (connected Spotify account name/avatar, Reconnect / Disconnect buttons). *(Future Steam slot intentionally omitted from MVP UI until implemented).*
- **Notifications & App:** Web Push toggle (with honest iOS Home Screen / browser support hint), PWA Install button when install prompt is available, and Sign Out button.

---

## 5. Standard States Checklist (Every Screen)

1. **Loading:** Structural skeletons matching card geometry (no generic full-screen spinners on feed/stats).
2. **Empty:** Clear, encouraging copy + primary action button (never blank whitespace).
3. **Error:** Inline alert or retryable card with human-readable message and `Retry` button.
4. **Offline:** Non-blocking top/bottom status pill (*"You're offline — reconnect to share or refresh"*).
