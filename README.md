# Reptilio — Evolve to Claim

A gamified whitelist on Robinhood Chain. Players sign in with X, get a free Genesis Egg, earn **DNA**, buy specimens in **the Lab**, and evolve their reptile. **Hunter (Lv 3) unlocks FCFS and Reptile Rush. Clearing Reptile Rush with a friend gives both players GTD.**

React + TypeScript + Vite · Supabase (Postgres + Auth) · Cloudflare Workers + Durable Objects (Rush game server). No wallet library: players paste their wallet address.

```
src/
  art/          gecko.ts (the gecko, all 6 levels, as SVG), items.ts (the 6 specimens)
  pages/        Landing / Lab (/), Rush (/rush, /rush/:code), Den = leaderboard (/den), Callback (/callback)
  components/   Shell (header + nav), Gecko, ItemsPanel, ActivityPanel, QuizModal, WhitelistModal (wallet box), RushGame
  hooks/        useAuth (X sign-in, referrals), useGame (state + actions), useSound
  lib/          api.ts (every backend call), demo.ts (offline fake), game.ts, assets.ts,
                rush.ts (game netcode), voice.ts (WebRTC voice chat)
shared/rush/    sim.ts (physics: runs on server AND browser), stage.ts, protocol.ts, bot.ts + rush.test.ts
rush-server/    Cloudflare Worker + Durable Object rooms (authoritative game server)
supabase/
  schema.sql                     all tables, rules, RPCs, RLS
  migrations/                    one-time updates for databases set up with an older schema.sql
  quiz_questions.sql             70 crypto/NFT history questions
```

## Try it without a backend

```bash
npm install
VITE_DEMO=true npm run dev
```

Demo mode fakes the whole backend in the browser. Jump ahead with `?level=4&dna=900` on first load, or clear localStorage to start over. To try Rush locally, also run the game server (below) and open a second browser profile with `?as=friend&level=3`.

## Go live

1. **Supabase project** → SQL Editor → run `supabase/schema.sql`, then `supabase/quiz_questions.sql`. Both are safe to re-run.
2. **X login**: Authentication → Providers → enable **X / Twitter (OAuth 2.0)**. Add `https://YOUR-SITE/callback` to Redirect URLs. If your project lists the provider as `twitter`, change `"x"` in `src/hooks/useAuth.tsx`.
3. **Env**: copy `.env.example` → `.env.local`, then fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the anon / publishable key, never the secret one).
4. **Whitelist**: nothing to set up. At Level 3 (or after a Rush win) players paste an EVM wallet; `submit_wallet()` checks the format, keeps one wallet per player and assigns FCFS/GTD.
5. **Campaign post**: once it's live, point the like/repost/quote tasks at it: `update task_catalog set href = 'https://x.com/reptiliorbh/status/<post id>' where key in ('like','repost','quote');`
6. **Make yourself admin**: `update profiles set is_admin = true where handle = 'yourhandle';`
7. **Reptile Rush server** — see [Reptile Rush](#reptile-rush) below, then set `VITE_RUSH_URL`.
8. `npm run build` → serve `dist/` (a Caddyfile for SPA routing is included).

Set up with an older `schema.sql`? Run the migrations you haven't run yet, then re-run `schema.sql`:
- `002_reptile_rush.sql`: only if you deployed before Reptile Rush existed.
- `003_wallet_box.sql`: removes the old sign-a-message wallet functions (the wallet box replaces them).

## The economy (tuned for a 3–5 day campaign)

| Evolution | Specimen | Cost | Running total |
|---|---|---|---|
| Lv 1 Hatchling | Genesis Egg | free | 0 |
| → Lv 2 Juvenile | Vitality Extract | 100 | 100 |
| → **Lv 3 Hunter · FCFS + Reptile Rush** | DNA Capsule | 150 | **250** |
| → Lv 4 Predator | Ancient Scale | 250 | 500 |
| → Lv 5 Alpha | Mutation Core | 300 | 800 |
| → Lv 6 Apex | Evolution Catalyst | 400 | 1,200 |

**GTD comes only from winning Reptile Rush** (both players must be Level 3). Levels 4–6 are optional bragging rights for the leaderboard. There's no GTD cap (`gtd_limit = 0`).

| Source | DNA |
|---|---|
| Missions (follow / like / repost / quote, one-time) | 200 |
| Daily check-in (per UTC day) | 50 |
| Quiz: 1 question, 60 s, every 5 h | 60 if correct, 10 if wrong |
| Referral (paid when the friend reaches Juvenile, max 10) | 50 each |
| Lifetime cap | 1,500 |

The four missions plus one check-in are exactly 250 DNA, so an engaged player reaches **Hunter (FCFS) on day 1**. To make FCFS a little harder, raise the DNA Capsule price (e.g. 200 means one quiz or a second day is also needed). Every number is a row in `app_config` or `items`, so you can retune live:

```sql
update app_config set value = 600 where key = 'quiz_cooldown_minutes';  -- 10h quizzes
update items set price = 350 where key = 'evolution_catalyst';
update app_config set value = extract(epoch from timestamptz '2026-11-26 18:00Z') where key = 'campaign_ends_epoch';
```

## How it's protected

- **The browser writes nothing directly.** RLS lets players read only their own rows; every change goes through a `SECURITY DEFINER` RPC. Internal helpers (`award_dna`, `player_state` …) have EXECUTE revoked.
- **DNA is a ledger.** Your balance is the sum of the ledger. A unique `(user, source, ref)` index means each task, check-in day, quiz and referral pays once.
- **Row locks on every action**, so double-taps can't spend the same DNA twice. Purchases and evolutions are all-or-nothing.
- **Quiz answers never reach the browser.** `quiz_questions` has no read policy. Options are shuffled per attempt, the server enforces the 60 s limit (+3 s grace) and the cooldown, and a reload resumes the same question instead of rolling a new one.
- **Whitelist**: players paste a wallet (no connection or signature); the format is checked and a wallet can belong to only one player. It can be changed until the campaign ends. FCFS and GTD are separate pools, capped under an advisory lock. Upgrading FCFS → GTD releases the FCFS slot in the same transaction.
- **Rush wins can't be faked.** Browsers send only button presses. The game server runs the physics and records a win with the service role; players can't call `rush_record_win()`, and it re-checks both players' level, ban status and the campaign window.
- Tested against real Postgres (PGlite): `npm run test:db` — 57 checks.

**Known gap:** X missions are honor-system, as in Floks. Checking follows and likes needs the paid X API. Quizzes and check-ins are the backbone instead.

## Admin (SQL editor, as an admin user)

```sql
select admin_adjust_dna('<user-uuid>', 100, 'Meme contest winner');
select admin_set_banned('<user-uuid>', true, 'Bot farm');
select admin_revoke_allocation('<user-uuid>', 'Duplicate account');
select admin_set_config('gtd_limit', 600);
select * from admin_export_whitelist();   -- CSV-ready
```

Every admin action is written to `admin_audit_logs`.

## Art

- The gecko and the six specimens are drawn in code, in the same style as the NFT art (ink outlines, flat colour, halftone): `src/art/gecko.ts` and `src/art/items.ts`. The same gecko drawing is used on the site (animated with CSS) and turned into sprite frames for the game, so each player's in-game gecko wears their level's outfit.
- Sounds reuse the two Floks clips, pitch-shifted (`src/hooks/useSound.tsx`).

## Reptile Rush

A two-player co-op platformer. The players are roped together (up to 7 tiles apart). Both have to reach the exit; when they've cleared the whole run, **both** get GTD and paste their wallets in the wallet box.

**Controls:** A/D or ←/→ move · W/↑/Space jump · S/↓/Shift **anchor** (become a fixed point) · **anchor + jump = reel** your partner in. On phones, on-screen buttons appear (landscape is best). Players can stand on each other's heads.

A run is **3 stages drawn at random from 5** (`STAGES_PER_RUN` in `stage.ts`), in random order, so nobody can memorise a run. **There are no checkpoints**: one death sends both players back to the start of the stage. Clear all 3 and you both win.

The stages are built from troll "pieces" (Level Devil style):

| Piece | What happens |
|---|---|
| Trapdoor | The floor right in front of you drops into spikes |
| Pop-up spikes | A calm, flat runway, until spikes pop out of it |
| Fake bridge | A bridge over spikes with two fake blocks |
| Invisible stones | A pit too wide to jump, with invisible stepping stones (watch for the faint sparkle) |
| Partner trap | The plate opens the gate, then drops the floor under whoever is waiting by it |
| Ambush | The leader trips a wire that drops the floor under a partner lagging behind |
| Pulse tunnel | A tunnel too low to jump in; the floor spikes pulse on a timer (red slots = about to fire) |
| Wall + well | Co-op moves: climb on your partner, anchor and reel them up; hold a plate from the bottom of a well |
| Runaway exit | The exit runs away up a wall the first time you approach |
| Fake exit | The obvious exit kills you; the real one is at the bottom of the "pit" |

| Stage | Pieces |
|---|---|
| The Overgrown Temple | spike pit, plate gate, wall, well, pop-up spikes, final run |
| The Devil's Gauntlet | trapdoor, pop-up spikes, fake bridge, invisible stones, partner trap, runaway exit |
| The Pulse Mines | 3 pulse tunnels, ambush, invisible stones, partner trap, pop-up spikes, fake exit |
| The Sky Ruins | trapdoor, pop-up spikes, wall, well, fake bridge, ambush, runaway exit |
| The Liar's Maze | spike pit, plate gate, invisible stones, pulse tunnel, fake bridge, pop-up spikes, ambush, partner trap, fake exit |

When a player dies, both screens shake and show who fell for it ("💀 @bob killed you both"). Collapsed floors and pop-up spikes reset when you die. Revealed stones and a moved exit stay as they are.

There's a 10-minute limit **per stage**. If time runs out, the same duo replays the same run from the stage they reached.

`npm run test:rush` runs a bot duo that clears every stage, and a full random run, without dying. It also proves that the co-op obstacles can't be cleared solo, and that **every troll really catches a player who walks in without knowing it's there**. Edit the stages and traps in `stage.ts`, then re-run the test.

### How it runs

- **Game server:** `rush-server/` is a Cloudflare Worker with one Durable Object per room. It authenticates players with their Supabase token and checks their level server-side. It runs the 60 Hz simulation, sends 20 snapshots a second, and records wins.
- **Browser:** runs the same simulation to predict your own movement instantly, then corrects itself smoothly to the server's version.
- **Voice:** browser-to-browser WebRTC (audio only). Signaling goes through the room's WebSocket. Cloudflare's TURN relay is the fallback for strict mobile networks.

### Deploy

```bash
cd rush-server && npm install
npx wrangler login
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
# Optional, but recommended for voice on mobile networks — create a TURN key in
# Cloudflare dashboard → Realtime → TURN, then:
npx wrangler secret put TURN_KEY_ID
npx wrangler secret put TURN_KEY_API_TOKEN
# Put your site's URL in ALLOWED_ORIGINS in wrangler.toml, then:
npx wrangler deploy
```

Set `VITE_RUSH_URL` in the site's env to the `https://reptilio-rush.<you>.workers.dev` URL that wrangler prints.

**Cost:**

- The Workers Free plan works for testing: 100,000 requests and 13,000 GB-s of Durable Object time a day, which is roughly a few hundred matches.
- For launch, use **Workers Paid ($5/month)** for headroom.
- TURN relay: the first 1,000 GB a month are free. Voice is tiny, and most calls connect directly without the relay.

### Local testing

```bash
cd rush-server && npx wrangler dev --var DEV_AUTH:true --port 8787   # accepts dev tokens, no Supabase
npx tsx test/net.test.ts                                              # two bot clients clear the stage over WebSockets
```

`DEV_AUTH` must stay `"false"` in production.

### Anti-abuse notes

- Each account can win once. The same pair winning twice creates no new GTD.
- A player who already won can still play to help a friend, and only the friend gains GTD.
- One person running two Level 3 accounts can still play both sides. With no cap, the real gate is reaching Level 3 on both accounts. To tighten it, raise `rush_min_level`, add an X account-age check in `rush_player()`, or set `gtd_limit`.
