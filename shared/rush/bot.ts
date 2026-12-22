/**
 * Scripted co-op duo used by the tests to prove every stage is clearable.
 * Each stage carries its own script (stage.ts → BotStep[]); this file turns
 * those steps into frame-by-frame controls. The bot "knows" where the trolls
 * are, like a duo on their second try.
 */
import { STAGES, type BotStep, type Trap } from "./stage";
import { PHYS, TILE, pulseIn, type World } from "./sim";

export type Ctl = { l?: boolean; r?: boolean; jump?: boolean; press?: boolean };
export type Phase = { name: string; run: (w: World, t: number) => [Ctl, Ctl] | "done"; maxSec?: number };

export const cx = (w: World, i: number) => (w.players[i].x + PHYS.w / 2) / TILE;
export const feet = (w: World, i: number) => (w.players[i].y + PHYS.h) / TILE;
const rowsOf = (w: World) => STAGES[w.stage].rows;
const solid = (w: World, tx: number, ty: number) => {
  const c = rowsOf(w)[ty]?.[tx];
  if (c === "#" || c === "A" || c === "B") return true;
  // the bot knows where the invisible blocks are (they're solid even before they show)
  const s = STAGES[w.stage];
  const t = tx >= 0 && tx < s.w && ty >= 0 && ty < s.h ? s.traps[s.trapAt[ty * s.w + tx]] : undefined;
  return t?.kind === "invisible";
};
const none = (c: Ctl) => !Object.keys(c).length;
/** standing still on the ground (so a lagging view can't call a step done while the gecko is still sliding) */
const settled = (w: World, i: number) => w.players[i].grounded && Math.abs(w.players[i].vx) < 1;
const pair = (i: number, c: Ctl): [Ctl, Ctl] => (i === 0 ? [c, {}] : [{}, c]);

/** Walk toward tile x; hop visible walls and gaps automatically (unless flat). */
function go(w: World, i: number, target: number, tol = 0.15, flat = false): Ctl {
  const p = w.players[i];
  const x = cx(w, i);
  if (Math.abs(target - x) <= tol) return {};
  const dir = target > x ? 1 : -1;
  const ctl: Ctl = dir > 0 ? { r: true } : { l: true };
  if (p.grounded && !flat) {
    const front = dir > 0 ? p.x + PHYS.w : p.x;
    const fx = Math.floor((front + dir * 6) / TILE);
    const fy = Math.floor((p.y + PHYS.h - 4) / TILE);
    const wallAhead = solid(w, fx, fy) || solid(w, fx, fy - 1);
    const gx = Math.floor((front + dir * 4) / TILE);
    const fr = Math.floor((p.y + PHYS.h + 4) / TILE);
    // a pit = nothing to stand on for 3 rows below the next column (a step down is fine)
    const gapAhead = [0, 1, 2].every((k) => !solid(w, gx, fr + k) && !"ab".includes(rowsOf(w)[fr + k]?.[gx] ?? "."));
    if (wallAhead || (gapAhead && Math.abs(target - x) > 1.2)) ctl.press = true;
  }
  if (p.vy < 0) ctl.jump = true;
  return ctl;
}

const both = (w: World, a: number, b: number, flat = false): [Ctl, Ctl] | "done" => {
  const c0 = go(w, 0, a, 0.15, flat), c1 = go(w, 1, b, 0.15, flat);
  if (none(c0) && none(c1) && w.players[0].grounded && w.players[1].grounded) return "done";
  // the leader waits if the rope is getting tight
  const gap = cx(w, 1) - cx(w, 0);
  if (gap > 5.5 && w.players[1].grounded) return [c0, {}];
  if (gap < -5.5 && w.players[0].grounded) return [{}, c1];
  return [c0, c1];
};

const walk = (name: string, a: number, b: number): Phase => ({ name, run: (w) => both(w, a, b) });
const solo = (name: string, i: number, x: number, tol = 0.1): Phase => ({
  name,
  run: (w) => {
    const c = go(w, i, x, tol);
    return none(c) && settled(w, i) ? "done" : pair(i, c);
  },
});
/** Run right, take off at jumpX (full-height jump), done once grounded past landX. */
const hop = (name: string, i: number, jumpX: number, landX: number): Phase => ({
  name,
  run: (w) => {
    const p = w.players[i];
    const x = cx(w, i);
    if (p.grounded && x >= landX) return "done";
    const c: Ctl = { r: true };
    if (p.grounded && x >= jumpX && x < landX - 0.5) c.press = true;
    if (p.vy < 0 || c.press) c.jump = true;
    return pair(i, c);
  },
  maxSec: 6,
});

/** Co-op climb of a 4-tile wall whose face is at tile column `wallX`, from floor row `base`. */
const climb = (wallX: number, base = 15): Phase[] => [
  walk("both to the wall", wallX - 3, wallX - 0.34),
  { name: "P1 onto P2's head", run: (w) => {
      const p = w.players[0], q = w.players[1];
      if (p.grounded && Math.abs(p.y + PHYS.h - q.y) < 1) return "done";
      if (p.grounded && feet(w, 0) > base - 0.1) return [{ press: true, jump: true }, {}];
      return [{ jump: p.vy < 0, r: cx(w, 0) < cx(w, 1) - 0.05 }, {}];
    } },
  { name: "P1 jumps onto the wall", run: (w, t) => {
      const p = w.players[0];
      if (t > 0.1 && p.grounded && feet(w, 0) < base - 3.9) return "done";
      return [{ press: p.grounded && feet(w, 0) > base - 1.5, jump: true, r: true }, {}];
    }, maxSec: 2 },
  solo("P1 steps to the edge", 0, wallX + 0.45),
  { name: "P1 walks away from the edge → pulls P2 up", run: (w) => {
      if (w.players[1].grounded && feet(w, 1) < base - 3.9 && cx(w, 1) > wallX + 0.2) return "done";
      return [{ r: true }, { r: true }];
    }, maxSec: 6 },
];

function compile(stage: number, st: BotStep, n: number): Phase[] {
  const tag = `#${n} ${st.k}`;
  const left = (w: World) => w.stage !== stage || w.status === "won";
  switch (st.k) {
    case "walk":
      return [walk(`${tag} → ${st.a}/${st.b}`, st.a, st.b)];
    case "solo":
      return [solo(`${tag} P${st.i + 1} → ${st.x}`, st.i, st.x, st.tol)];
    case "hop":
      return [hop(`${tag} P${st.i + 1} ${st.jx}→${st.lx}`, st.i, st.jx, st.lx)];
    case "climb":
      return climb(st.c, st.base).map((p) => ({ ...p, name: `${tag} ${st.c}: ${p.name}` }));
    case "plateGate": {
      const p = st.p;
      return [
        { name: `${tag} P1 holds the plate`, run: (w) => { const c = go(w, 0, p + 0.5, 0.1); return none(c) && settled(w, 0) ? "done" : [c, go(w, 1, p + 1.4)]; } },
        { name: `${tag} P2 through the gate to the far plate`, run: (w) => { const c = go(w, 1, p + 7.5, 0.1); return none(c) && settled(w, 1) ? "done" : [{}, c]; } },
        { name: `${tag} P1 through the gate`, run: (w) => { const c = go(w, 0, p + 9, 0.2); return none(c) ? "done" : [c, {}]; } },
      ];
    }
    case "well": {
      const x = st.w;
      return [
        { name: `${tag} P2 drops into the well`, run: (w) => { const c = go(w, 1, x + 0.5, 0.1); return !none(c) || !settled(w, 1) ? [go(w, 0, x - 1.8), c] : "done"; } },
        { name: `${tag} P1 hops the well, through the gate`, run: (w) => { const c = go(w, 0, x + 5.5, 0.1); return !none(c) || !settled(w, 0) ? [c, {}] : "done"; } },
        { name: `${tag} P1 walks away on the far plate → pulls P2 out`, run: (w) => {
            if (w.players[1].grounded && feet(w, 1) < 11.1 && cx(w, 1) > x + 3.5) return "done";
            return [{ r: true }, { r: true, jump: w.players[1].vy < 0 }];
          }, maxSec: 8 },
      ];
    }
    case "pulse": {
      const t = STAGES[stage].traps[st.trap] as Extract<Trap, { kind: "pulse" }>;
      return [
        { name: `${tag} wait for the spikes to drop`, run: (w) => {
            const since = t.period - t.on - pulseIn(t, w.stageTick); // ticks since it switched off
            return pulseIn(t, w.stageTick) > 0 && since <= 2 ? "done" : [{}, {}];
          }, maxSec: 5 },
        { name: `${tag} dash through`, run: (w) => both(w, st.a, st.b, true), maxSec: 4 },
      ];
    }
    case "exit":
      return [{ name: `${tag} into the exit`, run: (w) => (left(w) ? "done" : both(w, st.a, st.b)) }];
    case "drop":
      return [{ name: `${tag} drop into the exit`, run: (w) => (left(w) ? "done" : both(w, st.a, st.b, true)) }];
  }
}

/** Every phase the duo plays to clear STAGES[stage]. */
export function stagePhases(stage: number): Phase[] {
  return STAGES[stage].script.flatMap((st, n) => compile(stage, st, n));
}

/** Phases for a whole run of stages. A stage can end mid-phase (e.g. a jump that lands in the exit), so each phase stops once its stage is over. */
export function runPhases(run: number[]): Phase[] {
  return run.flatMap((k, leg) =>
    stagePhases(k).map((p): Phase => ({ ...p, run: (w, t) => (w.leg !== leg || w.status !== "playing" ? "done" : p.run(w, t)) }))
  );
}
