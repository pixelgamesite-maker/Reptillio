/**
 * Reptile Rush stages. Built from small "pieces" (a trapdoor, a wall climb, a
 * pulse tunnel…) so they're easy to tweak. Each piece also writes the moves a
 * cooperating duo makes to get past it; rush.test.ts plays those moves to prove
 * every stage can be cleared — and that every troll kills a naive player.
 *
 * There are no checkpoints: a death sends both players back to the start of
 * the stage. Each match plays STAGES_PER_RUN stages drawn at random.
 *
 * Tile legend:
 *   # solid · ^ spikes · a/b plates · A/B gates (open while a matching plate is
 *   pressed) · E exit · X FAKE exit (looks exactly like the exit — it kills)
 *   f FAKE block (looks solid, isn't)
 *
 * Troll traps (state lives in the server's World, see sim.ts):
 *   collapse  — floor that drops away when something triggers it
 *   spikes    — spikes that pop out when you get close
 *   pulse     — spikes that pop in and out on a timer (in tunnels you can't jump over)
 *   invisible — solid tiles you can't see until someone touches them
 *   runaway   — the exit jumps somewhere nastier the first time you approach
 *   appear    — not a troll: a step pops out to help (e.g. out of the exit pit)
 * Collapses and pop-up spikes reset when you die. Revealed blocks and a moved
 * exit stay that way.
 *
 * Physics reference (sim.ts): jump ≈ 114px high (3.5 tiles), ≈ 149px far
 * (4.6 tiles); rope 224px (7 tiles). Ground surface is row 15.
 */
export type Rect = { x0: number; y0: number; x1: number; y1: number };

export type Trap =
  | { kind: "collapse"; tiles: Rect; zone?: Rect; plate?: "a" | "b"; delay: number }
  | { kind: "spikes"; tiles: Rect; zone: Rect; delay: number }
  | { kind: "pulse"; tiles: Rect; period: number; on: number; offset: number }
  | { kind: "invisible"; tiles: Rect }
  | { kind: "appear"; tiles: Rect; zone: Rect } // a helper block that pops out once someone stands in the zone
  | { kind: "runaway"; zone: Rect; to: Rect };

/** Moves for the test bot (see bot.ts). x values are tile columns (centre of the player). */
export type BotStep =
  | { k: "walk"; a: number; b: number } // P1 → a, P2 → b (together)
  | { k: "solo"; i: 0 | 1; x: number; tol?: number }
  | { k: "hop"; i: 0 | 1; jx: number; lx: number } // run right, jump at jx, land past lx
  | { k: "climb"; c: number; base?: number } // co-op climb of a 4-tile wall whose face is column c, from floor row `base` (15)
  | { k: "plateGate"; p: number } // plate at p, gate at p+4, far plate at p+7
  | { k: "well"; w: number } // well at w..w+1 on a plateau, gate at w+3, far plate at w+5
  | { k: "pulse"; trap: number; a: number; b: number } // wait for the pulse to switch off, then dash to a/b
  | { k: "exit"; a: number; b: number } // walk to the exit (hopping gaps on the way)
  | { k: "drop"; a: number; b: number }; // walk to a/b without jumping (drop into a hole)

export type Stage = {
  name: string;
  tagline: string;
  w: number;
  h: number;
  rows: string[];
  spawn: { tx: number; ty: number };
  exit: Rect;
  traps: Trap[];
  script: BotStep[];
  /** trap index per tile (-1 = none), for fast lookups */
  trapAt: Int16Array;
};

const R = (x0: number, y0: number, x1: number, y1: number): Rect => ({ x0, y0, x1, y1 });

/** A stage under construction: a grid, its traps and the bot's moves. */
class Build {
  g: string[][];
  traps: Trap[] = [];
  script: BotStep[] = [];
  constructor(public W: number, public H = 20) {
    this.g = Array.from({ length: H }, () => Array(W).fill("."));
    // frame + ground (top surface row 15)
    this.fill(0, 0, W - 1, 0, "#");
    this.fill(0, 0, 0, H - 1, "#");
    this.fill(W - 1, 0, W - 1, H - 1, "#");
    this.fill(0, 15, W - 1, H - 1, "#");
  }
  fill(x0: number, y0: number, x1: number, y1: number, c: string) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.g[y][x] = c;
  }
  set(x: number, y: number, c: string) {
    this.g[y][x] = c;
  }
  trap(t: Trap) {
    this.traps.push(t);
    return this.traps.length - 1;
  }
  bot(...s: BotStep[]) {
    this.script.push(...s);
  }
  /** Open spike pit (no floor), columns x0..x1. */
  pit(x0: number, x1: number) {
    this.fill(x0, 15, x1, 17, ".");
    this.fill(x0, 18, x1, 18, "^");
  }
  /** Spike pit with a floor left at row 15 (for trapdoors). */
  under(x0: number, x1: number) {
    this.fill(x0, 16, x1, 17, ".");
    this.fill(x0, 18, x1, 18, "^");
  }

  // ── pieces ──────────────────────────────────────────────────────────
  /** Visible 3-wide spike pit. Both just run and jump it. */
  spikePit(x: number) {
    this.pit(x, x + 2);
    this.bot({ k: "walk", a: x + 5, b: x + 6 });
  }
  /** "Welcome": the floor ahead drops into spikes as you walk onto it. */
  trapdoor(x: number) {
    this.under(x, x + 2);
    this.trap({ kind: "collapse", tiles: R(x, 15, x + 2, 15), zone: R(x, 11, x + 2, 14), delay: 4 });
    this.bot({ k: "walk", a: x - 2, b: x - 0.8 }, { k: "hop", i: 1, jx: x - 0.6, lx: x + 3.6 }, { k: "hop", i: 0, jx: x - 0.6, lx: x + 3.2 });
  }
  /** A calm runway… spikes pop out two tiles after you step in. `y` = floor row. */
  popSpikes(z: number, y = 15) {
    this.trap({ kind: "spikes", tiles: R(z + 2, y - 1, z + 3, y - 1), zone: R(z, y - 6, z + 1, y - 1), delay: 0 });
    this.bot({ k: "walk", a: z - 1.5, b: z - 0.7 }, { k: "hop", i: 1, jx: z + 0.1, lx: z + 5 }, { k: "hop", i: 0, jx: z + 0.1, lx: z + 4.6 });
  }
  /** A bridge over spikes; two of its blocks are fakes. */
  fakeBridge(b: number) {
    this.pit(b, b + 6);
    this.fill(b, 15, b + 6, 15, "#");
    this.fill(b + 3, 15, b + 4, 15, "f");
    this.bot(
      { k: "walk", a: b - 2, b: b + 2.3 },
      { k: "hop", i: 1, jx: b + 2.45, lx: b + 5.6 },
      { k: "solo", i: 0, x: b + 2.3 },
      { k: "hop", i: 0, jx: b + 2.45, lx: b + 5.3 },
    );
  }
  /** A pit too wide to jump… unless you find the invisible stepping stones. */
  invisibleStones(d: number) {
    this.pit(d, d + 5);
    this.trap({ kind: "invisible", tiles: R(d + 2, 15, d + 4, 15) });
    this.bot(
      { k: "walk", a: d - 3, b: d - 0.5 },
      { k: "hop", i: 1, jx: d - 0.45, lx: d + 3.2 },
      { k: "solo", i: 1, x: d + 4.75 },
      { k: "solo", i: 0, x: d - 0.7 },
      { k: "hop", i: 0, jx: d - 0.75, lx: d + 3.0 },
      { k: "hop", i: 1, jx: d + 4.7, lx: d + 7.8 },
      { k: "solo", i: 0, x: d + 4.6 },
      { k: "hop", i: 0, jx: d + 4.6, lx: d + 7.3 },
    );
  }
  /** Partner trap: the plate opens the gate… and drops the floor where your partner waits. */
  partnerGate(e: number, plate: "a" | "b") {
    const gate = plate.toUpperCase();
    this.set(e, 14, plate);
    this.under(e + 2, e + 3);
    this.trap({ kind: "collapse", tiles: R(e + 2, 15, e + 3, 15), plate, delay: 30 });
    this.fill(e + 4, 1, e + 4, 8, "#");
    this.fill(e + 4, 9, e + 4, 14, gate);
    this.set(e + 6, 14, plate);
    this.bot(
      { k: "walk", a: e - 1.5, b: e - 0.5 },
      { k: "solo", i: 0, x: e + 0.5 },
      { k: "hop", i: 1, jx: e + 1.4, lx: e + 5.6 },
      { k: "solo", i: 1, x: e + 6.5 },
      { k: "hop", i: 0, jx: e + 1.4, lx: e + 5.2 },
    );
  }
  /** Plate on each side of a gate: one holds, the other walks through and holds the far one. */
  plateGate(p: number, plate: "a" | "b") {
    this.set(p, 14, plate);
    this.fill(p + 4, 1, p + 4, 8, "#");
    this.fill(p + 4, 9, p + 4, 14, plate.toUpperCase());
    this.set(p + 7, 14, plate);
    this.bot({ k: "walk", a: p - 4.5, b: p - 3.5 }, { k: "plateGate", p });
  }
  /** A 4-tile wall you can only climb together; plateau on top from c to c+len-1 (surface row 11). */
  wall(c: number, len: number) {
    this.fill(c, 11, c + len - 1, 14, "#");
    this.bot(...this.climbSteps(c));
  }
  climbSteps(c: number, base = 15): BotStep[] {
    return [{ k: "climb", c, base }];
  }
  /** On a plateau (surface row 11): a well with a plate at the bottom that holds the gate ahead. */
  well(w: number, plate: "a" | "b") {
    this.fill(w, 11, w + 1, 14, ".");
    this.set(w, 14, plate);
    this.fill(w + 3, 1, w + 3, 4, "#");
    this.fill(w + 3, 5, w + 3, 10, plate.toUpperCase());
    this.set(w + 5, 10, plate);
    this.bot({ k: "walk", a: w - 4, b: w - 2.5 }, { k: "well", w });
  }
  /** Stick together: whoever lags behind is standing on the trapdoor when the leader trips the wire. */
  ambush(x: number) {
    this.under(x, x + 2);
    this.trap({ kind: "collapse", tiles: R(x, 15, x + 2, 15), zone: R(x + 6, 9, x + 7, 14), delay: 0 });
    this.bot({ k: "walk", a: x + 3.6, b: x + 4.6 });
  }
  /** Mine tunnel too low to jump in; the floor spikes pulse on a timer. Tunnel floor x..x+len-1. */
  pulse(x: number, len: number, period: number, on: number, offset: number) {
    this.fill(x - 1, 1, x + len, 13, "#");
    const t = this.trap({ kind: "pulse", tiles: R(x, 14, x + len - 1, 14), period, on, offset });
    this.bot({ k: "walk", a: x - 2.6, b: x - 1.6 }, { k: "pulse", trap: t, a: x + len + 1.5, b: x + len + 2.4 });
  }
  /**
   * On top of a wall: the obvious exit is a fake that kills you — the real one
   * is at the bottom of the "pit" you'd jump over. If one of you drops in
   * before reeling the other up, a step pops out of the pit wall so you can
   * climb back out and help (no softlock).
   */
  decoyEnd(c: number) {
    this.fill(c, 11, c + 11, 14, "#");
    this.fill(c + 5, 11, c + 6, 14, ".");
    this.fill(c + 5, 13, c + 6, 14, "E");
    this.set(c + 6, 13, "."); // the rescue step's spot
    this.trap({ kind: "appear", tiles: R(c + 6, 13, c + 6, 13), zone: R(c + 5, 13, c + 6, 14) });
    this.fill(c + 9, 9, c + 10, 10, "X");
    this.bot(...this.climbSteps(c), { k: "drop", a: c + 5.45, b: c + 5.62 });
  }
  /** Pop-up spikes, then the exit… runs away to the top of a wall you climb together. */
  runawayEnd(z: number) {
    this.popSpikes(z);
    this.fill(z + 9, 13, z + 10, 14, "E");
    this.fill(z + 20, 11, z + 29, 14, "#");
    this.trap({ kind: "runaway", zone: R(z + 6, 9, z + 8, 14), to: R(z + 25, 9, z + 26, 10) });
    this.bot({ k: "walk", a: z + 14, b: z + 15 }, ...this.climbSteps(z + 20), { k: "exit", a: z + 25.3, b: z + 26.0 });
  }

  /** The Sky Ruins' ending: a two-tier tower. Climb, then climb again — the exit is at the very top. */
  towerEnd(c: number) {
    this.fill(c, 11, c + 13, 14, "#"); // tier 1 (surface row 11)
    this.fill(c + 6, 7, c + 13, 10, "#"); // tier 2 (surface row 7)
    this.fill(c + 10, 5, c + 11, 6, "E");
    this.bot(...this.climbSteps(c), { k: "walk", a: c + 2, b: c + 3 }, ...this.climbSteps(c + 6, 11), { k: "exit", a: c + 10.3, b: c + 11.0 });
  }
  /**
   * The Liar's Maze ending: the exit straight ahead is a fake. The real one
   * floats above, reached by invisible stairs. The first step is knee-high, so
   * you walk straight into it (touching a step makes it show).
   */
  secretStairs(c: number) {
    this.trap({ kind: "invisible", tiles: R(c + 3, 14, c + 5, 14) });
    this.trap({ kind: "invisible", tiles: R(c + 7, 12, c + 9, 12) });
    this.fill(c + 11, 10, c + 14, 10, "#");
    this.fill(c + 15, 6, c + 15, 10, "#"); // a backstop, so you can't overshoot the ledge
    this.fill(c + 12, 8, c + 13, 9, "E");
    this.fill(c + 18, 13, c + 19, 14, "X");
    this.bot(
      { k: "walk", a: c + 0.6, b: c + 1.4 },
      { k: "hop", i: 1, jx: c + 1.6, lx: c + 3.5 },
      { k: "solo", i: 1, x: c + 4.6 },
      { k: "hop", i: 0, jx: c + 1.6, lx: c + 3.3 },
      { k: "solo", i: 0, x: c + 3.6 },
      { k: "hop", i: 1, jx: c + 4.8, lx: c + 7.5 },
      { k: "solo", i: 1, x: c + 8.6 },
      { k: "hop", i: 0, jx: c + 4.6, lx: c + 7.3 },
      { k: "solo", i: 0, x: c + 7.6 },
      { k: "hop", i: 1, jx: c + 8.8, lx: c + 11.5 },
      { k: "hop", i: 0, jx: c + 8.6, lx: c + 11.3 },
      { k: "exit", a: c + 12.3, b: c + 13.0 },
    );
  }

  done(name: string, tagline: string, spawn = { tx: 4, ty: 14 }): Stage {
    const W = this.W, H = this.H;
    const rows = this.g.map((r) => r.join(""));
    let ex: Rect | null = null;
    for (let x = 0; x < W; x++)
      for (let y = 0; y < H; y++)
        if (rows[y][x] === "E") ex = ex ? R(Math.min(ex.x0, x), Math.min(ex.y0, y), Math.max(ex.x1, x), Math.max(ex.y1, y)) : R(x, y, x, y);
    const trapAt = new Int16Array(W * H).fill(-1);
    this.traps.forEach((t, i) => {
      if (t.kind === "runaway") return;
      for (let y = t.tiles.y0; y <= t.tiles.y1; y++) for (let x = t.tiles.x0; x <= t.tiles.x1; x++) trapAt[y * W + x] = i;
    });
    return { name, tagline, w: W, h: H, rows, spawn, exit: ex ?? R(W - 3, 13, W - 2, 14), traps: this.traps, script: this.script, trapAt };
  }
}

// ── 1. The Overgrown Temple — gates, a wall, a well, and a few surprises ──
function temple(): Stage {
  const s = new Build(128);
  s.fill(10, 14, 13, 14, "#"); // warm-up steps
  s.fill(14, 13, 17, 14, "#");
  s.spikePit(21);
  s.plateGate(32, "a");
  s.wall(48, 33); // plateau 48..80
  s.well(62, "b");
  s.popSpikes(73, 11);
  // final run over a spike pit on little pillars
  s.pit(81, 106);
  s.fill(81, 15, 106, 17, ".");
  s.fill(83, 12, 85, 14, "#");
  s.fill(89, 13, 91, 14, "#");
  s.fill(95, 11, 96, 14, "#");
  s.fill(101, 12, 103, 14, "#");
  s.fill(107, 13, 126, 18, "#");
  s.fill(120, 11, 121, 12, "E");
  s.bot({ k: "walk", a: 77.9, b: 79.6 }, { k: "exit", a: 120.3, b: 121.0 });
  return s.done("The Overgrown Temple", "Climb, pull your partner up — and watch the floor.");
}

// ── 2. The Devil's Gauntlet — nothing here is what it looks like ─────────
function gauntlet(): Stage {
  const s = new Build(112);
  s.trapdoor(9);
  s.popSpikes(22);
  s.fakeBridge(35);
  s.invisibleStones(50);
  s.partnerGate(66, "a");
  s.runawayEnd(79);
  return s.done("The Devil's Gauntlet", "Nothing here is what it looks like.");
}

// ── 3. The Pulse Mines — timing, tunnels and a fake exit ─────────────────
function mines(): Stage {
  const s = new Build(112);
  s.pulse(10, 4, 150, 60, 0);
  s.ambush(22);
  s.pulse(36, 5, 170, 70, 40);
  s.invisibleStones(48);
  s.partnerGate(62, "a");
  s.popSpikes(76);
  s.pulse(87, 3, 130, 60, 70);
  s.decoyEnd(98);
  return s.done("The Pulse Mines", "Move on the beat. Trust no exit.");
}

// ── 4. The Sky Ruins — up, over, and a runaway exit ──────────────────────
function ruins(): Stage {
  const s = new Build(122);
  s.trapdoor(9);
  s.popSpikes(20);
  s.wall(30, 31); // plateau 30..60
  s.well(40, "b");
  s.popSpikes(50, 11);
  s.fakeBridge(66);
  s.ambush(78);
  s.towerEnd(90);
  return s.done("The Sky Ruins", "The higher you climb, the harder you fall.");
}

// ── 5. The Liar's Maze — every shortcut is a lie ─────────────────────────
function maze(): Stage {
  const s = new Build(126);
  s.spikePit(9);
  s.plateGate(19, "a");
  s.invisibleStones(33);
  s.pulse(46, 4, 150, 60, 20);
  s.fakeBridge(56);
  s.popSpikes(68);
  s.ambush(78);
  s.partnerGate(90, "b");
  s.secretStairs(100);
  return s.done("The Liar's Maze", "Every shortcut is a lie.");
}

export const STAGES: Stage[] = [temple(), gauntlet(), mines(), ruins(), maze()];
/** How many stages one match plays (drawn at random from STAGES). */
export const STAGES_PER_RUN = 3;

/** Pick a random run of distinct stages. */
export function randomRun(rand: () => number = Math.random, n = STAGES_PER_RUN): number[] {
  const idx = STAGES.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, Math.min(n, idx.length));
}

export const STAGE_INFO = {
  perRun: STAGES_PER_RUN,
  total: STAGES.length,
  stages: STAGES.map((s) => ({ name: s.name, tagline: s.tagline })),
};
