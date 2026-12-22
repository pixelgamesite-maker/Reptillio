/**
 * Proves every stage is clearable by a cooperating duo (with zero deaths),
 * that the co-op obstacles can't be cleared solo, and that every troll trap
 * really kills a player who walks in without knowing. Run: npm run test:rush
 */
import { STAGES, randomRun, STAGES_PER_RUN } from "./stage";
import { DT, PHYS, TILE, inExitNow, newWorld, restartStage, step, type Input, type SimEvent, type World } from "./sim";
import { cx, feet, runPhases, stagePhases, type Phase } from "./bot";

function play(phases: Phase[], start: World, label: string) {
  let w = start;
  const jp = [0, 0];
  const events: SimEvent[] = [];
  let deaths = 0;
  for (const ph of phases) {
    let t = 0;
    const max = ph.maxSec ?? 30;
    for (;;) {
      const r = ph.run(w, t);
      if (r === "done") break;
      const inputs = r.map((c, i): Input => {
        if (c.press) jp[i]++;
        return { left: !!c.l, right: !!c.r, jump: !!c.jump || !!c.press, jp: jp[i] };
      }) as [Input, Input];
      w = step(w, inputs, events);
      t += DT;
      if (process.env.TRACE && Math.floor(t * 60) % 6 === 0)
        console.log(ph.name.slice(0, 24), t.toFixed(2), cx(w, 0).toFixed(2), feet(w, 0).toFixed(2), cx(w, 1).toFixed(2), feet(w, 1).toFixed(2), w.players[0].grounded, w.players[1].grounded);
      if (w.deaths > deaths) {
        return { ok: false, w, why: `${label}: died during "${ph.name}" (${events.filter((e) => e.startsWith("death")).pop()}) at P1 (${cx(w, 0).toFixed(2)}) P2 (${cx(w, 1).toFixed(2)})` };
      }
      if (w.status !== "playing") break;
      if (t > max) return { ok: false, w, why: `${label}: stuck in "${ph.name}" — P1 (${cx(w, 0).toFixed(2)}, ${feet(w, 0).toFixed(2)}) P2 (${cx(w, 1).toFixed(2)}, ${feet(w, 1).toFixed(2)}) rope ${w.rope.toFixed(0)}` };
    }
    if (w.status === "won") break;
  }
  return { ok: w.status === "won", w, why: w.status };
}

let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? "  ✓" : "  ✗"} ${msg}`); if (!ok) fails++; };
const idle: Input = { left: false, right: false, jump: false, jp: 0 };
const right: Input = { ...idle, right: true };
const stand = (row: number) => row * TILE - PHYS.h - 0.001;
const put = (w: World, i: number, x: number, row = 15) => { w.players[i].x = x * TILE - PHYS.w / 2; w.players[i].y = stand(row); };

console.log("Reptile Rush — every stage can be cleared by a duo");
STAGES.forEach((s, k) => {
  const r = play(stagePhases(k), newWorld([k]), s.name);
  check(r.ok, `${s.name} (${r.ok ? `${(r.w.tick / 60).toFixed(1)}s, 0 deaths` : r.why})`);
});
{
  // a whole random run, start to finish
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const run = randomRun(rand);
  const r = play(runPhases(run), newWorld(run), "run");
  check(run.length === STAGES_PER_RUN && new Set(run).size === run.length, `a run is ${STAGES_PER_RUN} different stages (${run.map((k) => STAGES[k].name).join(" → ")})`);
  check(r.ok, `a duo clears a full random run (${r.ok ? `${(r.w.tick / 60).toFixed(1)}s` : r.why})`);
  const seen = new Set<string>();
  for (let i = 0; i < 200; i++) seen.add(randomRun().join(","));
  check(seen.size > 20, `runs are shuffled (${seen.size} different orders in 200 draws)`);
}

console.log("\nCo-op obstacles can't be cleared alone");
{
  const w = newWorld([0]);
  put(w, 0, 46.9); put(w, 1, 44.4);
  let ww = w, jp = 0, top = 99;
  for (let i = 0; i < 600; i++) {
    if (i % 40 === 0) jp++;
    ww = step(ww, [{ ...right, jump: true, jp }, idle]);
    top = Math.min(top, feet(ww, 0));
  }
  check(top > 11.05, `Temple wall can't be jumped alone (best feet row ${top.toFixed(2)} vs wall top 11)`);
}
{
  const w = newWorld([0]);
  put(w, 0, 61.3, 11); put(w, 1, 58.3, 11);
  let ww = w, jp = 0, best = 0;
  for (let i = 0; i < 900; i++) {
    if (i % 30 === 0) jp++;
    ww = step(ww, [{ ...right, jump: true, jp }, right]);
    best = Math.max(best, (ww.players[0].x + PHYS.w) / TILE);
  }
  check(best < 65.05, `the Temple's well gate stays shut without the plate (furthest ${best.toFixed(2)} vs gate at 65)`);
}
{
  const w = newWorld([0]);
  put(w, 0, 62.5); put(w, 1, 60.3, 11);
  let ww = w, jp = 0, top = 99;
  for (let i = 0; i < 600; i++) {
    if (i % 35 === 0) jp++;
    ww = step(ww, [{ left: i % 120 < 60, right: i % 120 >= 60, jump: true, jp }, idle]);
    top = Math.min(top, feet(ww, 0));
  }
  check(top > 11.05, `can't climb out of a well without your partner pulling (best feet row ${top.toFixed(2)})`);
}

console.log("\nPulling your partner up (no anchor button)");
{
  // the stage from the bug report: Pulse Mines' fake-exit wall has only 5 tiles of top before the exit pit,
  // so walking away to tighten the rope dropped you into the pit. Now you dig in at the edge and pull.
  const w0 = newWorld([2]);
  put(w0, 0, 98.6, 11); put(w0, 1, 97.6);
  let w = w0, up = false, minX = 99;
  for (let i = 0; i < 300 && !up; i++) {
    w = step(w, [right, right]);
    up = w.players[1].grounded && feet(w, 1) < 11.1;
    minX = Math.max(minX, cx(w, 0));
  }
  check(up && minX < 100 && w.deaths === 0, `Pulse Mines wall: partner holds toward you + you walk away = pulled up at the edge (you never got past ${minX.toFixed(2)}; pit at 103)`);
}
{
  // you only dig in when your partner asks (holds toward you); otherwise walking just walks
  const w0 = newWorld([0]);
  put(w0, 0, 48.6, 11); put(w0, 1, 47.6);
  let w = w0;
  for (let i = 0; i < 20; i++) w = step(w, [right, idle]);
  check(cx(w, 0) > 49.5 && !w.players[0].anchored, "with your partner standing still, walking away just walks");
}

const RU = 3, LM = 4; // The Sky Ruins, The Liar's Maze
check(STAGES[RU].rows[5].slice(100, 102) === "EE" && STAGES[RU].rows[7][96] === "#", "the Sky Ruins ends on top of a two-tier tower");
{
  const { w } = trial(LM, 115, 15, 2, () => right, 113);
  check(w.deaths === 1, "Liar's Maze: the exit straight ahead is a fake that kills");
}
{
  // walk toward the floating exit: you bump into the knee-high first step and it shows itself
  const { w } = trial(LM, 100.5, 15, 1, () => right, 99);
  const ii = STAGES[LM].traps.findIndex((t) => t.kind === "invisible" && t.tiles.y0 === 14);
  check(w.traps[ii] >= 0 && w.deaths === 0 && cx(w, 0) < 103, "Liar's Maze: you walk into the first invisible step and it shows itself");
}
const endings = STAGES.map((s) => s.rows.map((r) => r.slice(-30)).join("\n"));
check(new Set(endings).size === STAGES.length, "every stage has its own ending");

console.log("\nNo checkpoints");
{
  let w = newWorld([1]);
  put(w, 0, 52.5); put(w, 1, 58);
  w.players[0].y = 17.5 * TILE; // into the spikes
  const ev: SimEvent[] = [];
  w = step(w, [idle, idle], ev);
  check(ev.includes("death:0") && cx(w, 0) < 5 && cx(w, 1) < 5 && w.deaths === 1, "a death sends BOTH back to the start of the stage (and says who died)");
}
{
  let w = newWorld([2, 0, 4], 1);
  put(w, 0, 120.3, 13); put(w, 1, 121, 13);
  const ev: SimEvent[] = [];
  w = step(w, [idle, idle], ev);
  check(ev.includes("stage") && w.leg === 2 && w.stage === 4 && w.status === "playing", "clearing a stage moves on to the next one in the run");
}

{
  // stuck in the Pulse Mines: one gecko in the real exit, the other below the wall
  const w = newWorld([2]);
  put(w, 0, 96); put(w, 1, 103.3);
  check(inExitNow(w, 1) && !inExitNow(w, 0), "one player alone in the exit doesn't finish the stage");
  const ev: SimEvent[] = [];
  restartStage(w, 1, ev);
  check(ev.includes("restart:1") && cx(w, 0) < 5 && cx(w, 1) < 5 && w.deaths === 0, "restart stage: both back to the start, not counted as a death");
}

{
  // drop into the exit pit alone → a step pops out → you can climb back out
  let w = newWorld([2]);
  put(w, 0, 103.5); put(w, 1, 100.5, 11);
  const ai = STAGES[2].traps.findIndex((t) => t.kind === "appear");
  for (let i = 0; i < 5; i++) w = step(w, [idle, idle]);
  check(w.traps[ai] >= 0, "exit pit: a step appears once someone is at the bottom");
  let jp = 0, out = false;
  for (let i = 0; i < 240 && !out; i++) {
    if (i === 2 || i === 70) jp++;
    // hop onto the step, then out onto the wall top
    w = step(w, [{ ...idle, right: cx(w, 0) < 105.3, jump: i < 30 || (i >= 68 && i < 100), jp }, idle]);
    out = w.players[0].grounded && feet(w, 0) < 11.1 && w.deaths === 0;
  }
  check(out, "exit pit: you can climb back out using the step");
}

// ── trolls catch a naive player ───────────────────────────────────────
console.log("\nTrolls catch naive players");
/** P1 at x on floor `row` (P2 parked at p2x) in stage k, run `p0` until a death or `secs`. */
function trial(k: number, x: number, row: number, secs: number, p0: (w: World, i: number) => Input, p2x = x - 2, setup?: (w: World) => void) {
  let w = newWorld([k]);
  put(w, 0, x, row); put(w, 1, p2x, row);
  setup?.(w);
  const ev: SimEvent[] = [];
  for (let i = 0; i < secs * 60; i++) {
    w = step(w, [p0(w, i), idle], ev);
    if (w.deaths) break;
  }
  return { w, ev };
}
const G = 1; // The Devil's Gauntlet
{
  const { w, ev } = trial(G, 7, 15, 3, () => right);
  check(w.deaths === 1 && ev.includes("trap:collapse"), "trapdoor: walking onto the floor drops you into spikes");
}
{
  const { w, ev } = trial(G, 20, 15, 3, () => right);
  check(w.deaths === 1 && ev.includes("trap:spikes"), "pop-up spikes: walking the runway gets you spiked");
}
{
  const { w } = trial(G, 36, 15, 3, () => right, 34.5);
  check(w.deaths === 1, "fake bridge: the fake blocks drop you into spikes");
}
{
  const { w } = trial(G, 48.5, 15, 2, (_w, i) => ({ ...idle, right: i < 48, jump: i > 14, jp: i > 14 ? 1 : 0 }));
  const ii = STAGES[G].traps.findIndex((t) => t.kind === "invisible");
  check(w.traps[ii] >= 0 && w.deaths === 0, "invisible stones: jumping into the 'impossible' pit lands you on them (and reveals them)");
}
{
  let w = newWorld([G]);
  put(w, 0, 66.5); put(w, 1, 69.3);
  const ev: SimEvent[] = [];
  for (let i = 0; i < 120 && !w.deaths; i++) w = step(w, [idle, idle], ev);
  check(w.deaths === 1 && ev.includes("death:1"), "partner trap: holding the plate drops the floor under your waiting partner");
}
{
  const { w } = trial(G, 84.3, 15, 1.5, () => right, 82);
  const ri = STAGES[G].traps.findIndex((t) => t.kind === "runaway");
  check(w.traps[ri] >= 0 && w.status === "playing", "runaway exit: the exit runs away when you approach it");
}
{
  let w = newWorld([G]);
  const ri = STAGES[G].traps.findIndex((t) => t.kind === "runaway");
  w.traps[ri] = 0;
  put(w, 0, 88.6); put(w, 1, 89.2);
  w = step(w, [idle, idle]);
  check(w.status === "playing", "runaway exit: the old exit spot doesn't count once it has run away");
}
{
  let w = newWorld([G]);
  const ii = STAGES[G].traps.findIndex((t) => t.kind === "invisible"), ci = 0, ri = STAGES[G].traps.findIndex((t) => t.kind === "runaway");
  w.traps[ii] = 5; w.traps[ci] = 5; w.traps[ri] = 5;
  put(w, 0, 10); w.players[0].y = 18 * TILE;
  w = step(w, [idle, idle]);
  check(w.deaths === 1 && w.traps[ci] === -1 && w.traps[ii] === 5 && w.traps[ri] === 5, "after a death traps re-arm, but revealed stones and a moved exit stay");
}
const M = 2; // The Pulse Mines
{
  const { w } = trial(M, 8.4, 15, 3, () => right, 7.4);
  check(w.deaths === 1, "pulse tunnel: walking in on the wrong beat gets you spiked");
}
{
  // jumping over a pulse tunnel isn't possible: the roof is too high
  const { w } = trial(M, 7, 15, 3, (_w, i) => ({ ...right, jump: true, jp: 1 + Math.floor(i / 30) }), 6);
  check(w.deaths === 1, "pulse tunnel: you can't jump over it");
}
{
  // leader runs ahead, follower is still on the ambush trapdoor
  const { w, ev } = trial(M, 26, 15, 2, () => right, 23);
  check(w.deaths === 1 && ev.includes("death:1"), "ambush: lag behind your partner and the floor drops under you");
}
{
  const { w } = trial(M, 106, 11, 2, () => right, 101);
  check(w.deaths === 1, "fake exit: the obvious exit kills you");
}
{
  let w = newWorld([M]);
  put(w, 0, 103.3); put(w, 1, 104.0);
  w = step(w, [idle, idle]);
  check(w.status === "won", "the real exit is at the bottom of the 'pit'");
}

console.log(`\n${fails ? `${fails} FAILED` : "all passed"}`);
process.exit(fails ? 1 : 0);
