# Reptilio — Reptile Rush whitelist

A gamified whitelist on Robinhood Chain. Players sign in with X and do four social tasks (follow @reptiliorbh, then like, repost and comment on the campaign post). That unlocks **Reptile Rush**, a two-player roped-together platformer. **Clearing Reptile Rush with a friend gives both players GTD**, and they paste a wallet to claim it. There is one phase only: GTD (no FCFS).

The old Lab / DNA / evolution / quiz / leaderboard backend is still in `schema.sql` (harmless, unused by the site).

React + TypeScript + Vite · Supabase (Postgres + Auth) · Cloudflare Workers + Durable Objects (Rush game server). No wallet library: players paste their wallet address.

```
src/
  art/          gecko.ts (the gecko, all 6 levels, as SVG), items.ts (the 6 specimens)
  pages/        Landing (/ signed out), Rush lobby (/ signed in, /rush/:code), Callback (/callback)
  components/   Shell (header), Gecko, SocialTasks (the unlock checklist), WhitelistModal (wallet box), RushGame
  hooks/        useAuth (X sign-in, referrals), useGame (state + actions), useSound
  lib/          api.ts (every backend call), demo.ts (offline fake), game.ts, assets.ts,
                rush.ts (game netcode), voice.ts (WebRTC voice chat)
shared/rush/    sim.ts (physics: runs on server AND browser), stage.ts, protocol.ts, bot.ts + rush.test.ts
rush-server/    Cloudflare Worker + Durable Object rooms (authoritative game server)
supabase/
  schema.sql                     all tables, rules, RPCs, RLS
  migrations/                    one-time updates for databases set up with an older schema.sql
```

## Try it without a backend

```bash
npm install
VITE_DEMO=true npm run dev
```

Demo mode fakes the whole backend in the browser. Skip the social tasks with `?tasks=done` on first load, or clear localStorage to start over. To try Rush locally, also run the game server (below) and open a second browser profile with `?as=friend&tasks=done`.

## Go live

1. **Supabase project** → SQL Editor → run `supabase/schema.sql`. It's safe to re-run.
2. **X login**: Authentication → Providers → enable **X / Twitter (OAuth 2.0)**. Add `https://YOUR-SITE/callback` to Redirect URLs. If your project lists the provider as `twitter`, change `"x"` in `src/hooks/useAuth.tsx`.
3. **Env**: copy `.env.example` → `.env.local`, then fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the anon / publishable key, never the secret one).
4. **Whitelist**: nothing to set up. After a Rush win players paste an EVM wallet; `submit_wallet()` checks the format, keeps one wallet per player and assigns GTD.
5. **Campaign post**: the like / repost / comment tasks use X intent links for post `2131756277542142058`. For a new post, change the id in the `task_catalog` insert in `schema.sql` and re-run it (or `update task_catalog set href = ... where key = ...`). To add or drop a task, insert a row or set `active = false`: Rush unlocks when every **active** task is done.
6. **Make yourself admin**: `update profiles set is_admin = true where handle = 'yourhandle';`
7. **Reptile Rush server** — see [Reptile Rush](#reptile-rush) below, then set `VITE_RUSH_URL`.
8. `npm run build` → serve `dist/` (a Caddyfile for SPA routing is included).

Set up with an older `schema.sql`? Run the migrations you haven't run yet, then re-run `schema.sql`:
- `002_reptile_rush.sql`: only if you deployed before Reptile Rush existed.
- `003_wallet_box.sql`: removes the old sign-a-message wallet functions (the wallet box replaces them).

## The gate

| Step | What it takes |
|---|---|
| Unlock Reptile Rush | Follow @reptiliorbh, like, repost and comment on the campaign post |
| GTD | Clear all 3 random stages of Reptile Rush with a friend (both get GTD) |

Both the game server (`rush_player().unlocked`) and the win recorder (`rush_record_win`) check that the social tasks are done. There's no GTD cap (`gtd_limit = 0`). There is no FCFS: `submit_wallet()` only accepts Rush winners.

## How it's protected

- **The browser writes nothing directly.** RLS lets players read only their own rows; every change goes through a `SECURITY DEFINER` RPC. Internal helpers (`award_dna`, `player_state` …) have EXECUTE revoked.
- **DNA is a ledger.** Your balance is the sum of the ledger. A unique `(user, source, ref)` index means each task, check-in day, quiz and referral pays once.
- **Row locks on every action**, so double-taps can't spend the same DNA twice. Purchases and evolutions are all-or-nothing.
- **Quiz answers never reach the browser.** `quiz_questions` has no read policy. Options are shuffled per attempt, the server enforces the 60 s limit (+3 s grace) and the cooldown, and a reload resumes the same question instead of rolling a new one.
- **Whitelist**: players paste a wallet (no connection or signature); the format is checked and a wallet can belong to only one player. It can be changed until the campaign ends. Only Rush winners can submit, and GTD numbers are handed out under an advisory lock so an optional cap can't be overshot.
- **Rush wins can't be faked.** Browsers send only button presses. The game server runs the physics and records a win with the service role; players can't call `rush_record_win()`, and it re-checks both players' social tasks, ban status and the campaign window.
- Tested against real Postgres (PGlite): `npm run test:db` — 59 checks.

**Known gap:** X tasks are honor-system: tapping a task opens X and ticks it. Checking follows, likes and replies needs the paid X API.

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

- The gecko and the six specimens are drawn in code, in the same style as the NFT art (ink outlines, flat colour, halftone): `src/art/gecko.ts` and `src/art/items.ts`. The same gecko drawing is used on the site (animated with CSS) and turned into sprite frames for the game, and every player plays as the full-body gecko in their chosen colour.
- Sounds reuse the two Floks clips, pitch-shifted (`src/hooks/useSound.tsx`).

## Reptile Rush

A two-player co-op platformer. The players are roped together (up to 7 tiles apart). Both have to reach the exit; when they've cleared the whole run, **both** get GTD and paste their wallets in the wallet box.

**Controls:** A/D or ←/→ move · W/↑/Space jump. That's it. On phones: ◀ ▶ and JUMP (landscape is best). Players can stand on each other's heads. **Pulling:** if your partner is stuck 3+ tiles below you (under a wall, in a well) and holds toward you, walk away from them: you dig in and the rope reels them up over the edge.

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
| Wall + well | Co-op moves: climb on your partner's head, then walk away from the edge to pull them up; hold a plate from the bottom of a well |
| Runaway exit | The exit runs away up a wall the first time you approach |
| Fake exit | The obvious exit kills you; the real one is at the bottom of the "pit" |
| Tower | Two walls stacked: climb and pull twice; the exit is at the very top |
| Secret stairs | The exit straight ahead is a fake; the real one floats above, up invisible steps (walk into the first one) |

| Stage | Pieces |
|---|---|
| The Overgrown Temple | spike pit, plate gate, wall, well, pop-up spikes, final run |
| The Devil's Gauntlet | trapdoor, pop-up spikes, fake bridge, invisible stones, partner trap, runaway exit |
| The Pulse Mines | 3 pulse tunnels, ambush, invisible stones, partner trap, pop-up spikes, fake exit |
| The Sky Ruins | trapdoor, pop-up spikes, wall, well, fake bridge, ambush, tower |
| The Liar's Maze | spike pit, plate gate, invisible stones, pulse tunnel, fake bridge, pop-up spikes, ambush, partner trap, secret stairs |

When a player dies, both screens shake and show who fell for it ("💀 @bob killed you both"). Collapsed floors and pop-up spikes reset when you die. Revealed stones and a moved exit stay as they are.

There's a 10-minute limit **per stage**. If time runs out, the same duo replays the same run from the stage they reached.

`npm run test:rush` runs a bot duo that clears every stage, and a full random run, without dying. It also proves that the co-op obstacles can't be cleared solo, and that **every troll really catches a player who walks in without knowing it's there**. Edit the stages and traps in `stage.ts`, then re-run the test.

### How it runs

- **Game server:** `rush-server/` is a Cloudflare Worker with one Durable Object per room. It authenticates players with their Supabase token and checks server-side that they've done the social tasks. It runs the 60 Hz simulation, sends 20 snapshots a second, and records wins.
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
- One person running two X accounts can still play both sides. To tighten it, add an X account-age check in `rush_player()`, or set `gtd_limit`.
