/**
 * Reptile Rush — shared physics. The SAME code runs on the game server
 * (authoritative: it decides deaths and wins) and in the browser (to
 * predict your own movement instantly). Pure functions, no DOM, no timers.
 *
 * Mechanics
 *  - Two reptiles joined by a rope (max ROPE_MAX px). Slack until stretched.
 *  - PULL: partner stuck below a wall or in a well? They hold toward you, you
 *    walk AWAY from them: you dig in (you don't move) and the rope reels them
 *    up and over the edge. No extra button — it's just walking.
 *  - You can land on your partner's head (one-way) to reach higher ledges.
 *  - Plates (a, b) hold gates (A, B) open while someone stands on them.
 *  - Spikes / falling out / a fake exit = both restart the stage (no checkpoints).
 *  - Both inside the exit = stage cleared → next stage of the run; clear the last = win.
 *  - A run is a few stages drawn at random (World.run) so nobody can memorise it.
 *  - Troll traps (collapsing floors, pop-up spikes, fake/invisible blocks,
 *    timed pulse spikes, a runaway exit, fake exits) — see stage.ts. Their state lives in World.traps, so the
 *    server decides when they fire, exactly like everything else.
 */
import { STAGES, type Rect, type Stage } from "./stage";

export const TILE = 32;
export const TICK_HZ = 60;
export const DT = 1 / TICK_HZ;

export const PHYS = {
  w: 22,
  h: 26,
  gravity: 1800,
  maxFall: 950,
  runMax: 210,
  accelGround: 2600,
  accelAir: 1500,
  friction: 2800,
  airDrag: 500,
  jumpV: 640,
  jumpCutV: 260,
  coyote: 0.09,
  jumpBuffer: 0.12,
  ropeMax: 224,
  ropeMin: 20,
  mantle: 12, // pulled by the rope from above: hop onto a ledge whose top is within this many px of your feet
  reelSpeed: 170,
  pullDrop: 96, // partner's feet must be this far below yours (3 tiles) before walking away pulls them
  unreelSpeed: 260,
  groundedWeight: 0.35,
  timeLimitSec: 600, // per stage
};

export type Input = {
  left: boolean;
  right: boolean;
  jump: boolean;
  /** monotonically increasing count of jump presses — makes quick taps impossible to miss */
  jp: number;
};
export const NO_INPUT: Input = { left: false, right: false, jump: false, jp: 0 };

export type Player = {
  x: number; // top-left
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  /** pulling the partner up (dug in, doesn't move) */
  anchored: boolean;
  jumping: boolean;
  facing: 1 | -1;
  coyote: number;
  buffer: number;
  lastJp: number;
};

export type Status = "playing" | "won" | "timeout";

export type World = {
  tick: number; // total ticks this run
  run: number[]; // the stages this match plays (indices into STAGES)
  leg: number; // position in run
  stage: number; // index into STAGES (= run[leg])
  stageTick: number; // ticks since this stage started (traps + time limit use this)
  /** per trap: stageTick it fired at, or -1 */
  traps: number[];
  players: [Player, Player];
  rope: number;
  deaths: number;
  open: number; // bitmask of open gate letters (bit 0 = A)
  status: Status;
};

/** "death:0" / "death:1" (who fell for it), "restart:0|1", "stage", "trap:<kind>", "win", "timeout" */
export type SimEvent = string;

// ── stage helpers ──────────────────────────────────────────────────────
const at = (s: Stage, tx: number, ty: number) => {
  if (tx < 0 || tx >= s.w || ty < 0) return "#";
  if (ty >= s.h) return ".";
  return s.rows[ty][tx];
};
const gateBit = (ch: string) => 1 << (ch.charCodeAt(0) - 65); // 'A' → bit 0
const plateBit = (ch: string) => 1 << (ch.charCodeAt(0) - 97); // 'a' → bit 0

const inRect = (r: Rect, tx: number, ty: number) => tx >= r.x0 && tx <= r.x1 && ty >= r.y0 && ty <= r.y1;

/** Has trap i fired long enough ago to be "on"? */
function trapOn(s: Stage, w: World, i: number) {
  const t = s.traps[i];
  if (t.kind === "pulse") return (w.stageTick + t.offset) % t.period < t.on;
  const at0 = w.traps[i] ?? -1;
  if (at0 < 0) return false;
  return w.stageTick - at0 >= ("delay" in t ? t.delay : 0);
}

function trapIndex(s: Stage, tx: number, ty: number) {
  if (tx < 0 || tx >= s.w || ty < 0 || ty >= s.h) return -1;
  return s.trapAt[ty * s.w + tx];
}

function solidAt(s: Stage, w: World, tx: number, ty: number) {
  const ti = trapIndex(s, tx, ty);
  if (ti >= 0) {
    const t = s.traps[ti];
    if (t.kind === "collapse") return !trapOn(s, w, ti);
    if (t.kind === "invisible") return true;
    if (t.kind === "appear") return w.traps[ti] >= 0;
    if (t.kind === "spikes" || t.kind === "pulse") return false;
  }
  const c = at(s, tx, ty);
  if (c === "#") return true;
  if (c === "A" || c === "B") return (w.open & gateBit(c)) === 0;
  return false;
}

function boxHitsSolid(s: Stage, w: World, x: number, y: number) {
  const x0 = Math.floor(x / TILE), x1 = Math.floor((x + PHYS.w - 0.001) / TILE);
  const y0 = Math.floor(y / TILE), y1 = Math.floor((y + PHYS.h - 0.001) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (solidAt(s, w, tx, ty)) return true;
  return false;
}

function boxTouches(s: Stage, x: number, y: number, ch: (c: string) => boolean, inset = 0) {
  const x0 = Math.floor((x + inset) / TILE), x1 = Math.floor((x + PHYS.w - inset - 0.001) / TILE);
  const y0 = Math.floor((y + inset) / TILE), y1 = Math.floor((y + PHYS.h - inset - 0.001) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (ch(at(s, tx, ty))) return { tx, ty };
  return null;
}

/** Move along x with tile collision, in ≤8px steps (no tunnelling). Returns true if blocked. */
function moveX(s: Stage, w: World, p: Player, dx: number) {
  if (dx === 0) return false;
  const steps = Math.ceil(Math.abs(dx) / 8);
  const step = dx / steps;
  for (let i = 0; i < steps; i++) {
    const nx = p.x + step;
    if (boxHitsSolid(s, w, nx, p.y)) {
      if (step > 0) p.x = Math.floor((nx + PHYS.w) / TILE) * TILE - PHYS.w - 0.001;
      else p.x = Math.floor(nx / TILE) * TILE + TILE + 0.001;
      return true;
    }
    p.x = nx;
  }
  return false;
}

/** Move along y. Landing on the partner's head counts as ground (one-way). */
function moveY(s: Stage, w: World, p: Player, dy: number, other: Player | null): "floor" | "ceiling" | null {
  if (dy === 0) return null;
  const steps = Math.ceil(Math.abs(dy) / 8);
  const step = dy / steps;
  for (let i = 0; i < steps; i++) {
    const ny = p.y + step;
    if (step > 0 && other) {
      const overlapX = p.x < other.x + PHYS.w - 2 && p.x + PHYS.w > other.x + 2;
      if (overlapX && p.y + PHYS.h <= other.y + 0.5 && ny + PHYS.h > other.y) {
        p.y = other.y - PHYS.h;
        return "floor";
      }
    }
    if (boxHitsSolid(s, w, p.x, ny)) {
      if (step > 0) {
        p.y = Math.floor((ny + PHYS.h) / TILE) * TILE - PHYS.h - 0.001;
        return "floor";
      }
      p.y = Math.floor(ny / TILE) * TILE + TILE + 0.001;
      return "ceiling";
    }
    p.y = ny;
  }
  return null;
}

const center = (p: Player) => ({ x: p.x + PHYS.w / 2, y: p.y + PHYS.h / 2 });

function boxAny(x: number, y: number, inset: number, pred: (tx: number, ty: number) => boolean) {
  const x0 = Math.floor((x + inset) / TILE), x1 = Math.floor((x + PHYS.w - inset - 0.001) / TILE);
  const y0 = Math.floor((y + inset) / TILE), y1 = Math.floor((y + PHYS.h - inset - 0.001) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (pred(tx, ty)) return true;
  return false;
}

/** The exit rectangle right now (a runaway exit moves once triggered). */
export function currentExit(s: Stage, w: World): Rect {
  const i = s.traps.findIndex((t) => t.kind === "runaway");
  if (i >= 0 && (w.traps[i] ?? -1) >= 0) return (s.traps[i] as Extract<Stage["traps"][number], { kind: "runaway" }>).to;
  return s.exit;
}

/** Is tile (tx,ty) deadly right now? */
export function spikeAt(s: Stage, w: World, tx: number, ty: number) {
  const c = at(s, tx, ty);
  if (c === "^" || c === "X") return true;
  const ti = trapIndex(s, tx, ty);
  if (ti < 0) return false;
  const k = s.traps[ti].kind;
  return (k === "spikes" || k === "pulse") && trapOn(s, w, ti);
}

/** Ticks until a pulse trap switches on (0 while it's on). For drawing the warning. */
export function pulseIn(t: Extract<Stage["traps"][number], { kind: "pulse" }>, stageTick: number) {
  const ph = (stageTick + t.offset) % t.period;
  return ph < t.on ? 0 : t.period - ph;
}

export { trapOn };

/** When the rope pulls you into a wall from above, get hauled up over its lip. Needs a partner above you, so it never helps a solo climb. */
function tryMantle(s: Stage, w: World, p: Player, dir: number) {
  if (dir === 0) return;
  const front = dir > 0 ? p.x + PHYS.w + 1 : p.x - 1;
  const tx = Math.floor(front / TILE);
  const bottom = p.y + PHYS.h;
  const ty = Math.floor((bottom - 1) / TILE);
  if (!solidAt(s, w, tx, ty) || solidAt(s, w, tx, ty - 1)) return;
  const top = ty * TILE;
  if (bottom - top > PHYS.mantle) return;
  const ny = top - PHYS.h - 0.001;
  const nx = p.x + dir * 3;
  if (boxHitsSolid(s, w, nx, ny)) return;
  p.x = nx;
  p.y = ny;
  p.vy = 0;
  p.grounded = true;
}

// ── world lifecycle ────────────────────────────────────────────────────
function placeAt(s: Stage): [Player, Player] {
  const c = s.spawn;
  const mk = (cx: number): Player => ({
    x: cx - PHYS.w / 2,
    y: c.ty * TILE + TILE - PHYS.h - 0.001,
    vx: 0, vy: 0, grounded: true, anchored: false, jumping: false, facing: 1, coyote: 0, buffer: 0, lastJp: 0,
  });
  const base = c.tx * TILE + TILE / 2;
  return [mk(base - 14), mk(base + 14)];
}

/** Both players back to the start of the stage (no checkpoints). */
function respawn(s: Stage, w: World) {
  const ps = w.players;
  w.players = placeAt(s);
  // carry jump counters across the respawn so stale presses aren't replayed
  w.players[0].lastJp = ps[0].lastJp;
  w.players[1].lastJp = ps[1].lastJp;
  w.rope = PHYS.ropeMax;
  w.open = 0;
  // collapses + pop-up spikes re-arm (you know where they are now);
  // revealed blocks and a moved exit stay as they are
  s.traps.forEach((t, i) => {
    if (t.kind === "collapse" || t.kind === "spikes") w.traps[i] = -1;
  });
}

/** Someone pressed "restart stage" (e.g. you got yourselves stuck). Not counted as a death. */
export function restartStage(w: World, who: 0 | 1, events?: SimEvent[]) {
  if (w.status !== "playing") return;
  respawn(STAGES[w.stage], w);
  events?.push(`restart:${who}`);
}

/** Is this player standing in the (current) exit? */
export function inExitNow(w: World, i: 0 | 1) {
  const s = STAGES[w.stage];
  const ex = currentExit(s, w);
  const p = w.players[i];
  return boxAny(p.x, p.y, 4, (tx, ty) => inRect(ex, tx, ty));
}

/** A fresh world for a run of stages (default: just the first stage), starting at leg `leg`. */
export function newWorld(run: number[] = [0], leg = 0): World {
  const stage = run[leg] ?? 0;
  const s = STAGES[stage];
  return {
    tick: 0, run: [...run], leg, stage, stageTick: 0, traps: s.traps.map(() => -1),
    players: placeAt(s), rope: PHYS.ropeMax, deaths: 0, open: 0, status: "playing",
  };
}

export function cloneWorld(w: World): World {
  return { ...w, run: w.run, traps: [...w.traps], players: [{ ...w.players[0] }, { ...w.players[1] }] };
}

// ── one fixed step ─────────────────────────────────────────────────────
export function step(w: World, inputs: [Input, Input], events?: SimEvent[]): World {
  if (w.status !== "playing") return w;
  const s = STAGES[w.stage];
  const ps = w.players;

  // 1. Each player's own motion
  for (let i = 0; i < 2; i++) {
    const p = ps[i];
    const inp = inputs[i];
    const other = ps[1 - i];

    // keep jp in sync after respawns/reconnects (never consume old presses)
    if (inp.jp < p.lastJp) p.lastJp = inp.jp;
    if (inp.jp > p.lastJp) {
      p.buffer = PHYS.jumpBuffer;
      p.lastJp = inp.jp;
    }

    // Pull: you're on the ground, your partner is well below you and holding
    // toward you ("help me up"), and you walk away from them. A jump cancels it.
    const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const oin = inputs[1 - i];
    const odir = (oin.right ? 1 : 0) - (oin.left ? 1 : 0);
    const towards = other.x - p.x;
    const close = Math.abs(towards) < TILE / 2;
    p.anchored =
      p.grounded && dir !== 0 && !(p.buffer > 0) &&
      other.y - p.y >= (p.anchored ? 6 : PHYS.pullDrop) && // once you've started, keep pulling until they're up
      (close || Math.sign(towards) !== dir) &&
      (p.anchored || oin.jump || (odir !== 0 && (close || Math.sign(-towards) === odir)));
    if (p.anchored) {
      p.vx = 0;
      p.facing = dir as 1 | -1;
    } else {
      if (dir !== 0) {
        p.vx += dir * (p.grounded ? PHYS.accelGround : PHYS.accelAir) * DT;
        p.vx = Math.max(-PHYS.runMax, Math.min(PHYS.runMax, p.vx));
        p.facing = dir as 1 | -1;
      } else {
        const f = (p.grounded ? PHYS.friction : PHYS.airDrag) * DT;
        p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f;
      }
    }

    p.coyote = p.grounded ? PHYS.coyote : p.coyote - DT;
    p.buffer -= DT;
    if (p.buffer > 0 && p.coyote > 0 && !p.anchored) {
      p.vy = -PHYS.jumpV;
      p.buffer = 0;
      p.coyote = 0;
      p.grounded = false;
      p.jumping = true;
    }
    if (p.jumping && !inp.jump && p.vy < -PHYS.jumpCutV) p.vy = -PHYS.jumpCutV; // short hop on release
    if (p.vy >= 0) p.jumping = false;

    p.vy = Math.min(PHYS.maxFall, p.vy + PHYS.gravity * DT);

    if (moveX(s, w, p, p.vx * DT)) p.vx = 0;
    const hit = moveY(s, w, p, p.vy * DT, other);
    if (hit === "floor") {
      p.grounded = true;
      p.vy = 0;
      p.jumping = false;
    } else {
      p.grounded = false;
      if (hit === "ceiling") p.vy = 0;
    }
  }

  // 2. Rope length: someone pulling reels it in (starting from how far apart you are now); otherwise it pays back out
  const reeling = ps[0].anchored || ps[1].anchored;
  if (reeling) {
    const ca = center(ps[0]), cb = center(ps[1]);
    w.rope = Math.max(PHYS.ropeMin, Math.min(w.rope, Math.hypot(cb.x - ca.x, cb.y - ca.y)) - PHYS.reelSpeed * DT);
  } else w.rope = Math.min(PHYS.ropeMax, w.rope + PHYS.unreelSpeed * DT);

  // 3. Rope constraint (distance ≤ rope), position + velocity
  for (let iter = 0; iter < 2; iter++) {
    const a = ps[0], b = ps[1];
    const ca = center(a), cb = center(b);
    const dx = cb.x - ca.x, dy = cb.y - ca.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= w.rope || dist === 0) break;
    const nx = dx / dist, ny = dy / dist;
    const wa = a.anchored ? 0 : a.grounded ? PHYS.groundedWeight : 1;
    const wb = b.anchored ? 0 : b.grounded ? PHYS.groundedWeight : 1;
    if (wa + wb === 0) break;
    const excess = dist - w.rope;
    const ka = (excess * wa) / (wa + wb), kb = (excess * wb) / (wa + wb);
    if (ka) {
      moveX(s, w, a, nx * ka);
      if (moveY(s, w, a, ny * ka, b) === null && ny * ka < 0) a.grounded = false;
    }
    if (kb) {
      moveX(s, w, b, -nx * kb);
      if (moveY(s, w, b, -ny * kb, a) === null && -ny * kb < 0) b.grounded = false;
    }
    // a taut rope pulls a dangling partner up over a ledge (needs someone above — never helps solo)
    if (wa > 0 && !a.anchored && ny < 0.2) tryMantle(s, w, a, Math.sign(nx));
    if (wb > 0 && !b.anchored && -ny < 0.2) tryMantle(s, w, b, -Math.sign(nx));
    const vrel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vrel > 0) {
      const ia = (vrel * wa) / (wa + wb), ib = (vrel * wb) / (wa + wb);
      a.vx += nx * ia; a.vy += ny * ia;
      b.vx -= nx * ib; b.vy -= ny * ib;
    }
  }

  // 4. Plates → gates (a gate never closes on someone standing in it)
  let pressed = 0;
  for (const p of ps) {
    if (!p.grounded) continue;
    const c = at(s, Math.floor((p.x + PHYS.w / 2) / TILE), Math.floor((p.y + PHYS.h - 2) / TILE));
    if (c === "a" || c === "b") pressed |= plateBit(c);
  }
  let open = pressed;
  for (const p of ps) {
    const g = boxTouches(s, p.x, p.y, (c) => c === "A" || c === "B");
    if (g) open |= gateBit(at(s, g.tx, g.ty)) & w.open;
  }
  w.open = open;

  // 5. Troll traps: fire when someone walks into the zone / onto the plate
  s.traps.forEach((t, i) => {
    if (w.traps[i] >= 0) return;
    let fire = false;
    if (t.kind === "pulse") return;
    if (t.kind === "collapse" && t.plate) fire = (pressed & plateBit(t.plate)) !== 0;
    else if (t.kind === "appear") {
      // someone is standing in the zone, and nobody is where the block will appear
      fire =
        ps.some((p) => p.grounded && inRect(t.zone, Math.floor((p.x + PHYS.w / 2) / TILE), Math.floor((p.y + PHYS.h / 2) / TILE))) &&
        !ps.some((p) => boxAny(p.x, p.y, 0, (tx, ty) => inRect(t.tiles, tx, ty)));
    } else if (t.kind === "invisible") {
      // revealed by bumping/standing on it (box grown by 3px touches the tiles)
      fire = ps.some((p) => boxAny(p.x, p.y, -3, (tx, ty) => inRect(t.tiles, tx, ty)));
    } else if ("zone" in t && t.zone) {
      const z = t.zone;
      fire = ps.some((p) => inRect(z, Math.floor((p.x + PHYS.w / 2) / TILE), Math.floor((p.y + PHYS.h / 2) / TILE)));
    }
    if (fire) {
      w.traps[i] = w.stageTick;
      events?.push(`trap:${t.kind}`);
    }
  });

  // 6. Hazards, exit
  let died = -1;
  ps.forEach((p, i) => {
    if (died >= 0) return;
    if (p.y > s.h * TILE + 64) died = i;
    else if (boxAny(p.x, p.y, 5, (tx, ty) => spikeAt(s, w, tx, ty))) died = i;
  });
  if (died >= 0) {
    w.deaths++;
    respawn(s, w);
    events?.push(`death:${died}`);
  } else {
    const ex = currentExit(s, w);
    const inExit = (p: Player) => boxAny(p.x, p.y, 4, (tx, ty) => inRect(ex, tx, ty));
    if (inExit(ps[0]) && inExit(ps[1])) {
      if (w.leg < w.run.length - 1) {
        // next stage of the run
        w.leg++;
        w.stage = w.run[w.leg];
        const next = STAGES[w.stage];
        const keep = [ps[0].lastJp, ps[1].lastJp];
        w.stageTick = -1; // becomes 0 below
        w.traps = next.traps.map(() => -1);
        w.open = 0;
        w.rope = PHYS.ropeMax;
        w.players = placeAt(next);
        w.players[0].lastJp = keep[0];
        w.players[1].lastJp = keep[1];
        events?.push("stage");
      } else {
        w.status = "won";
        events?.push("win");
      }
    }
  }

  w.tick++;
  w.stageTick++;
  if (w.status === "playing" && w.stageTick >= PHYS.timeLimitSec * TICK_HZ) {
    w.status = "timeout";
    events?.push("timeout");
  }
  return w;
}

// ── network encoding (compact arrays, shared by server + client) ───────
export function encodeInput(i: Input): [number, number] {
  return [(i.left ? 1 : 0) | (i.right ? 2 : 0) | (i.jump ? 4 : 0), i.jp];
}
export function decodeInput(bits: number, jp: number): Input {
  return { left: !!(bits & 1), right: !!(bits & 2), jump: !!(bits & 4), jp: jp | 0 };
}

type PackedPlayer = [number, number, number, number, number, number, number, number, number];
const r2 = (n: number) => Math.round(n * 100) / 100;

export function packWorld(w: World): unknown[] {
  const pp = (p: Player): PackedPlayer => [
    r2(p.x), r2(p.y), r2(p.vx), r2(p.vy),
    (p.grounded ? 1 : 0) | (p.anchored ? 2 : 0) | (p.jumping ? 4 : 0) | (p.facing < 0 ? 8 : 0),
    r2(p.coyote), r2(p.buffer), p.lastJp, 0,
  ];
  return [w.tick, pp(w.players[0]), pp(w.players[1]), r2(w.rope), w.leg, w.deaths, w.open, w.status, w.stage, w.stageTick, w.traps, w.run];
}

export function unpackWorld(a: unknown[]): World {
  const up = (q: PackedPlayer): Player => ({
    x: q[0], y: q[1], vx: q[2], vy: q[3],
    grounded: !!(q[4] & 1), anchored: !!(q[4] & 2), jumping: !!(q[4] & 4), facing: q[4] & 8 ? -1 : 1,
    coyote: q[5], buffer: q[6], lastJp: q[7],
  });
  return {
    tick: a[0] as number,
    players: [up(a[1] as PackedPlayer), up(a[2] as PackedPlayer)],
    rope: a[3] as number,
    leg: (a[4] as number) ?? 0,
    deaths: a[5] as number,
    open: a[6] as number,
    status: a[7] as Status,
    stage: (a[8] as number) ?? 0,
    stageTick: (a[9] as number) ?? 0,
    traps: [...((a[10] as number[]) ?? [])],
    run: [...((a[11] as number[]) ?? [(a[8] as number) ?? 0])],
  };
}
