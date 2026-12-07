# SEQUENCE — Royal Tabletop Edition

A tactile, zero-scroll progressive web app (PWA) tabletop implementation of **SEQUENCE** built with React 19, TypeScript, Vite, Web Audio synthesis, and optional zero-cost Firebase Realtime Database multiplayer.

---

## Features

- **Official 10×10 SEQUENCE Rules (2 Teams & 3 Teams)**
  - Authentic 100-cell board layout (`4` shared `FREE` corners + `2` copies of every non-Jack card from a double 104-card deck).
  - **2 Teams** (Royal Blue vs Crimson Red, 2 sequences to win; 2–12 seats) and **3 Teams** (Royal Blue, Crimson Red, Emerald Green, 1 sequence to win; 3, 6, 9, or 12 seats) with alternating seat order.
  - **Two-Eyed Jacks (`J♦`, `J♣`)** act as wild placements on any open non-corner square; **One-Eyed Jacks (`J♥`, `J♠`)** remove any unlocked opponent chip.
  - Enforces the **max-1-shared-chip rule** for intersecting/extended sequences, **locked chip immunity**, and **Dead Card Swap** (once per turn when both matching board spaces are occupied).
  - Series modes: Single Game, Best of 3, Best of 5, and Endless Series with rotating starting seats.
- **Luxury Tabletop Craft & 3 Switchable Themes**
  - **Monte Carlo Emerald** (woven baize felt & brushed brass)
  - **Midnight Obsidian** (velvet slate & champagne gold)
  - **Warm Walnut** (burled parlor wood & heritage bronze)
  - Custom pure-JSX SVG cards (board tiles with corner pips clear of the chip zone, 2.5:3.5 hand cards with distinct Two-Eyed `WILD` and One-Eyed `REMOVE` court art + `DEAD · SWAP` badges), 3D ribbed casino chips with engraved Gold Shield lock bezels, and 16 vector player crests.
  - Pure Web Audio API procedural sound effects (card snap, chip clack, Jack removal, marimba/brass sequence flourish, victory fanfare, turn alerts) with mute & haptics toggles.
- **Showstopper Sequence & Victory Celebrations**
  - **5-Chip Domino Wave + Golden Connector Beam**: newly forged sequences animate chip-by-chip with shockwave rings, engraved lock bezels, an SVG golden beam, and a floating *"SEQUENCE FORGED!"* banner.
  - **60fps Gold Foil Confetti Victory**: canvas confetti celebration, **Post-Game Awards** (*Sequence Finisher*, *Jack Assassin*, *Wild Architect*, *Speed Demon*), instant host **Rematch**, and an interactive **Board Replay Scrubber** to step through every move of the match.
- **Tabletop Social & Quality-of-Life Features**
  - **Smart AI Bots** (`Casual`, `Tactical`, `Shark`) assignable to any team in the lobby or instant 1-tap *Play vs AI Bots* from the home screen.
  - **Turn Shot-Clock & Polite Nudge**: SVG circular timer (`Off` / `30s` / `45s` / `60s`) with automatic turn expiry handling and opponent nudge reactions.
  - **X-Ray Peek**: hold or toggle to render board chips at ghost opacity so underlying card faces stay 100% readable.
  - **Banter & Emoji Reactions**: quick-send emojis and tabletop phrases floating cleanly beside player seats, plus spectator mode (`Watch as Spectator`) and vector QR code room invites.
- **Solo Test Lab (`#/solo`)**
  - Playable immediately with zero network setup: includes **Auto-Follow Turn**, clickable **Seat Switcher Pills**, **2-Team ↔ 3-Team** toggle, **Seat 2 Human / Shark Bot** toggle, and 1-tap rule/animation test presets (**Jacks + Dead Card**, **1 Move from Sequence**, **1 Move from Victory**).

---

## Local Development & Testing

Requirements: **Node.js 22+** and **npm**.

```bash
# Install dependencies
npm install

# Start Vite dev server (defaults to Local Multi-Tab Demo mode when Firebase env vars are unset)
npm run dev

# Run all unit & integration tests (Vitest)
npm test

# Run TypeScript typecheck
npm run typecheck

# Build production bundle & PWA service worker into dist/
npm run build
```

### Local Multi-Tab Fallback (Zero Configuration)

When `VITE_FIREBASE_*` environment variables are not set, the app automatically falls back to **`BroadcastChannel('sequence-pwa-v1')` + `localStorage`**, allowing full multiplayer testing across multiple browser tabs, bots, shot-clock, spectators, and rematches on `localhost` without any Firebase project.

---

## Live Multiplayer Setup (Firebase Spark Free Tier — Zero Credit Card)

To play online across phones and computers, create a free **Firebase Spark Plan** project (no billing account or credit card required):

1. **Create a Firebase Project**
   - Go to [Firebase Console](https://console.firebase.google.com/) and create a new project on the free **Spark** plan.
   - Register a **Web App** (`</>`) to obtain your public `firebaseConfig` values (`apiKey`, `authDomain`, `databaseURL`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
2. **Enable Anonymous Authentication**
   - Open **Build → Authentication → Sign-in method**.
   - Enable **Anonymous** sign-in and save.
3. **Create a Realtime Database & Deploy Security Rules**
   - Open **Build → Realtime Database → Create Database** (pick any region, start in locked mode).
   - Deploy or paste [`database.rules.json`](./database.rules.json) into the **Rules** tab (or run `firebase deploy --only database` with Firebase CLI).
   - The rules enforce zero-trust anti-cheat: private `/rooms/$code/hands/$uid` reads are restricted strictly to `auth.uid === $uid`, `/rooms/$code/secret` (draw pile, discard pile, SHA-256 card commits, bot hands) is restricted strictly to `hostUid`, and player teams/seats lock once `status === 'playing'`.
4. **Configure Local Environment Variables**
   - Copy [`.env.example`](./.env.example) to `.env.local` and fill in your values:

```bash
cp .env.example .env.local
```

```env
VITE_FIREBASE_API_KEY=your-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_DATABASE_URL=https://your-project-default-rtdb.firebaseio.com
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=1234567890
VITE_FIREBASE_APP_ID=1:1234567890:web:abcdef
```

*(Minimum required keys to activate Live Cloud Sync are `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_DATABASE_URL`, and `VITE_FIREBASE_PROJECT_ID`.)*

---

## GitHub Pages Deployment

This repository includes [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) configured for automatic **GitHub Pages** deployment on every push to `main` (and manual `workflow_dispatch`):

1. In your GitHub repository, go to **Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions**.
2. *(Optional — required only for online Firebase multiplayer)* Add the following **Repository Secrets** under **Settings → Secrets and variables → Actions**:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_DATABASE_URL`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
3. Push to `main` (or trigger **Actions → Deploy SEQUENCE PWA to GitHub Pages → Run workflow**). The workflow runs `npm ci`, `npm test`, `npm run build`, and deploys `dist/` to GitHub Pages (`base: './'` with hash routing `#/` so subpaths work out of the box).
