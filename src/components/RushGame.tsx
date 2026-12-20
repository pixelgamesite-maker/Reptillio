import { useEffect, useRef } from "react";
import { STAGES, type Stage } from "../../shared/rush/stage";
import { DT, PHYS, TILE, currentExit, pulseIn, spikeAt, type World } from "../../shared/rush/sim";
import type { GameClient } from "../lib/practice";
import { geckoSvg, poseOpts, type GeckoPose, type Skin } from "../art/gecko";


/**
 * Canvas renderer + local input for Reptile Rush. Runs a fixed 60 Hz
 * prediction step and draws at the display's refresh rate.
 */
export function RushGame({ client, names, levels, skins = ["green", "pink"], onFrame }: {
  client: GameClient;
  names: [string, string];
  /** each player's evolution level — their gecko wears that outfit in the game */
  levels: [number, number];
  /** each player's gecko colour */
  skins?: [Skin, Skin];
  onFrame?: (w: World) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cam = useRef({ x: 0, y: 0, init: false, stage: 0 });

  // Keyboard. Online: WASD or arrows drive your gecko. Practice: WASD = left gecko, arrows = right gecko.
  useEffect(() => {
    const keys = new Set<string>();
    const local = !!client.local;
    const sets = [
      { left: ["KeyA"], right: ["KeyD"], jump: ["KeyW", "Space"], anchor: ["KeyS", "ShiftLeft"] },
      { left: ["ArrowLeft"], right: ["ArrowRight"], jump: ["ArrowUp", "Enter"], anchor: ["ArrowDown", "ShiftRight"] },
    ];
    const any = (codes: string[]) => codes.some((c) => keys.has(c));
    const apply = () => {
      if (local) {
        sets.forEach((k, i) =>
          client.setInputFor!(i as 0 | 1, { left: any(k.left), right: any(k.right), anchor: any(k.anchor), jump: any(k.jump) })
        );
        return;
      }
      client.setInput({
        left: any([...sets[0].left, ...sets[1].left]),
        right: any([...sets[0].right, ...sets[1].right]),
        anchor: any([...sets[0].anchor, ...sets[1].anchor]),
        jump: any(["KeyW", "Space", "ArrowUp"]),
      });
    };
    const down = (e: KeyboardEvent) => {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "Tab"].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      keys.add(e.code);
      if (local) {
        if (e.code === "KeyQ" || e.code === "Tab") client.swap?.();
        sets.forEach((k, i) => k.jump.includes(e.code) && client.pressJumpFor!(i as 0 | 1));
      } else if (e.code === "ArrowUp" || e.code === "KeyW" || e.code === "Space") client.pressJump();
      apply();
    };
    const up = (e: KeyboardEvent) => {
      keys.delete(e.code);
      apply();
    };
    const blur = () => {
      keys.clear();
      apply();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [client]);

  // Loop: fixed-step prediction + draw
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const tiles = new Map<number, Tiles>();
    // two players can't share a colour in-game: the second one switches
    const s1 = skins[1] === skins[0] ? (skins[0] === "pink" ? "green" : "pink") : skins[1];
    const sprites = [loadSprites(levels[0], skins[0]), loadSprites(levels[1], s1)];

    // Positions before the latest physics step, so frames between steps can be
    // drawn in between (smooth on 90/120 Hz screens, where steps are 60/s).
    let prev: { x: number; y: number }[] | null = null;

    const frame = (now: number) => {
      acc += Math.min(100, now - last);
      last = now;
      while (acc >= DT * 1000) {
        const pw = client.predicted;
        prev = pw ? pw.players.map((p) => ({ x: p.x, y: p.y })) : null;
        client.tickLocal();
        acc -= DT * 1000;
      }
      const w = client.predicted;
      if (w) {
        if (!tiles.has(w.stage)) tiles.set(w.stage, prerenderTiles(STAGES[w.stage], w.stage));
        draw(ctx, canvas, w, client, names, cam.current, tiles.get(w.stage)!, sprites, now, prev, Math.min(1, acc / (DT * 1000)));
        onFrame?.(w);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [client, names, levels, skins, onFrame]);

  return (
    <div className="rush-stage">
      <canvas ref={canvasRef} className="rush-canvas" />
      <TouchControls client={client} />
    </div>
  );
}

function TouchControls({ client }: { client: GameClient }) {
  const held = useRef({ left: false, right: false, jump: false, anchor: false });
  const bind = (key: "left" | "right" | "jump" | "anchor") => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      held.current[key] = true;
      if (key === "jump") client.pressJump();
      else client.setInput({ [key]: true });
      e.currentTarget.classList.add("is-held");
    },
    onPointerUp: (e: React.PointerEvent) => {
      held.current[key] = false;
      client.setInput({ [key]: false });
      e.currentTarget.classList.remove("is-held");
    },
    onPointerCancel: (e: React.PointerEvent) => {
      held.current[key] = false;
      client.setInput({ [key]: false });
      e.currentTarget.classList.remove("is-held");
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  return (
    <div className="touch-pad" aria-hidden="true">
      <div className="touch-left">
        <button className="tbtn" {...bind("left")}>◀</button>
        <button className="tbtn" {...bind("right")}>▶</button>
      </div>
      <div className="touch-right">
        {client.local && (
          <button className="tbtn tbtn-swap" onPointerDown={(e) => { e.preventDefault(); client.swap?.(); }}>SWAP</button>
        )}
        <button className="tbtn tbtn-anchor" {...bind("anchor")}>ANCHOR</button>
        <button className="tbtn tbtn-jump" {...bind("jump")}>JUMP</button>
      </div>
    </div>
  );
}


// ── drawing ───────────────────────────────────────────────────────────
// Flat colours + ink outlines, like the NFT art. Each stage has its own palette.
const INK = "#141414";
type Theme = { sky: string; sky2: string; far: string; cloud: string; block: string; blockDot: string; top: string; topDark: string; spike: string };
const THEMES: Theme[] = [
  // The Overgrown Temple
  { sky: "#43c6ee", sky2: "#8fe0f7", far: "#2fae8f", cloud: "#ffffff", block: "#9c7148", blockDot: "#875f3a", top: "#7ed957", topDark: "#4aa53f", spike: "#f4f1e6" },
  // The Devil's Gauntlet
  { sky: "#ff8a6b", sky2: "#ffc27a", far: "#c8504a", cloud: "#ffd9c4", block: "#5d4870", blockDot: "#4c3a5d", top: "#ff8fb3", topDark: "#e0577f", spike: "#f4f1e6" },
  // The Pulse Mines
  { sky: "#1d4d44", sky2: "#28635a", far: "#163d36", cloud: "#2f7266", block: "#6b7682", blockDot: "#5a6470", top: "#9aa7b3", topDark: "#7b8894", spike: "#f4f1e6" },
  // The Sky Ruins
  { sky: "#8fdcff", sky2: "#d4f3ff", far: "#c3ecff", cloud: "#ffffff", block: "#e2c08a", blockDot: "#cfa96d", top: "#7ed957", topDark: "#4aa53f", spike: "#ffffff" },
  // The Liar's Maze
  { sky: "#a98aff", sky2: "#d2c2ff", far: "#7f62d9", cloud: "#e4dbff", block: "#3d3452", blockDot: "#332b46", top: "#ffc43d", topDark: "#e0a01c", spike: "#f4f1e6" },
];
const theme = (stage: number) => THEMES[stage % THEMES.length];

type Tiles = HTMLCanvasElement;

/** Sky, drifting clouds and far hills (parallax). */
function drawSky(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, scale: number, viewW: number, viewH: number, th: Theme, camX: number, t: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, th.sky);
  sky.addColorStop(1, th.sky2);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = th.cloud;
  ctx.globalAlpha = 0.75;
  for (let i = 0; i < 8; i++) {
    const span = viewW + 400;
    const x = ((i * 420 - camX * 0.15 + t * 6) % span + span) % span - 200;
    const y = 40 + ((i * 53) % 110);
    ctx.beginPath();
    ctx.ellipse(x, y, 54, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 30, y - 12, 34, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 26, y - 6, 26, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = th.far;
  ctx.beginPath();
  ctx.moveTo(0, viewH);
  for (let x = 0; x <= viewW + 40; x += 40) {
    const wx = x + camX * 0.35;
    ctx.lineTo(x, viewH * 0.62 - Math.sin(wx / 180) * 40 - Math.sin(wx / 67) * 14);
  }
  ctx.lineTo(viewW, viewH);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** A slowly panning view of a stage, used behind the Rush lobby. */
export function StageBackdrop({ stage }: { stage: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const S = STAGES[stage];
    const th = theme(stage);
    const tiles = prerenderTiles(S, stage);
    let raf = 0;
    const t0 = performance.now();
    const frame = (now: number) => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      const scale = (ch / (11 * TILE)) * dpr;
      const viewW = canvas.width / scale, viewH = canvas.height / scale;
      const t = (now - t0) / 1000;
      const span = Math.max(1, S.w * TILE - viewW);
      const ph = (t * 14) % (span * 2);
      const camX = ph < span ? ph : span * 2 - ph; // ping-pong
      const camY = S.h * TILE - viewH + TILE * 2.2; // ground near the bottom
      drawSky(ctx, canvas, scale, viewW, viewH, th, camX, t);
      ctx.setTransform(scale, 0, 0, scale, -camX * scale, -camY * scale);
      ctx.drawImage(tiles, 0, 0);
      drawDoor(ctx, S.exit.x0 * TILE, S.exit.y0 * TILE, t);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [stage]);
  return <canvas ref={ref} className="backdrop-canvas" aria-hidden="true" />;
}

/** One block, ink-outlined only on its exposed edges so walls read as one shape. */
function drawBlock(g: CanvasRenderingContext2D, x: number, y: number, px: number, py: number, th: Theme, open: { t: boolean; r: boolean; b: boolean; l: boolean }) {
  g.fillStyle = th.block;
  g.fillRect(px, py, TILE, TILE);
  // a few dots of texture
  g.fillStyle = th.blockDot;
  const k = (x * 7 + y * 13) % 4;
  g.fillRect(px + 6 + k * 3, py + 12 + (k % 2) * 6, 4, 4);
  g.fillRect(px + 20 - k, py + 22 - k * 2, 3, 3);
  if (open.t) {
    g.fillStyle = th.top;
    g.fillRect(px, py, TILE, 9);
    g.fillStyle = th.topDark;
    for (let i = 0; i < 4; i++) g.fillRect(px + 3 + i * 8, py + 9, 4, 3 + ((x + i) % 2) * 2);
  }
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.lineCap = "square";
  g.beginPath();
  if (open.t) { g.moveTo(px, py + 1.5); g.lineTo(px + TILE, py + 1.5); }
  if (open.b) { g.moveTo(px, py + TILE - 1.5); g.lineTo(px + TILE, py + TILE - 1.5); }
  if (open.l) { g.moveTo(px + 1.5, py); g.lineTo(px + 1.5, py + TILE); }
  if (open.r) { g.moveTo(px + TILE - 1.5, py); g.lineTo(px + TILE - 1.5, py + TILE); }
  g.stroke();
}

function drawSpikes(g: CanvasRenderingContext2D, px: number, py: number, th: Theme, rise = 1) {
  const top = py + TILE - (TILE - 6) * rise;
  g.fillStyle = th.spike;
  g.strokeStyle = INK;
  g.lineWidth = 2.2;
  g.lineJoin = "round";
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.moveTo(px + i * 8, py + TILE);
    g.lineTo(px + i * 8 + 4, top);
    g.lineTo(px + i * 8 + 8, py + TILE);
    g.closePath();
    g.fill();
    g.stroke();
  }
}

/** The exit door. The fake one ('X') is drawn exactly the same. */
function drawDoor(g: CanvasRenderingContext2D, px: number, py: number, t: number) {
  const w = TILE * 2, h = TILE * 2;
  const glow = 0.55 + Math.sin(t * 3) * 0.2;
  const gr = g.createRadialGradient(px + w / 2, py + h / 2, 4, px + w / 2, py + h / 2, 60);
  gr.addColorStop(0, `rgba(255,236,140,${glow})`);
  gr.addColorStop(1, "rgba(255,236,140,0)");
  g.fillStyle = gr;
  g.fillRect(px - 30, py - 30, w + 60, h + 60);
  g.lineJoin = "round";
  g.lineWidth = 3;
  g.strokeStyle = INK;
  // frame
  g.fillStyle = "#ffc43d";
  g.beginPath();
  g.moveTo(px + 2, py + h);
  g.lineTo(px + 2, py + 18);
  g.quadraticCurveTo(px + w / 2, py - 10, px + w - 2, py + 18);
  g.lineTo(px + w - 2, py + h);
  g.closePath();
  g.fill();
  g.stroke();
  // inside
  g.fillStyle = "#7ed957";
  g.beginPath();
  g.moveTo(px + 10, py + h);
  g.lineTo(px + 10, py + 22);
  g.quadraticCurveTo(px + w / 2, py + 2, px + w - 10, py + 22);
  g.lineTo(px + w - 10, py + h);
  g.closePath();
  g.fill();
  g.stroke();
  // swirl
  g.strokeStyle = "rgba(255,255,255,0.85)";
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(px + w / 2, py + h * 0.6, 7 + Math.sin(t * 4) * 1.5, t * 3, t * 3 + Math.PI * 1.4);
  g.stroke();
  // sign
  g.fillStyle = "#fff";
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.roundRect(px + w / 2 - 15, py - 22, 30, 14, 4);
  g.fill();
  g.stroke();
  g.fillStyle = INK;
  g.font = "bold 9px Nunito, system-ui, sans-serif";
  g.textAlign = "center";
  g.fillText("EXIT", px + w / 2, py - 12);
}

/** Draw a stage's static tiles once into an offscreen canvas. Trap tiles are drawn live. Fakes ('f') look exactly like real blocks. */
function prerenderTiles(S: Stage, stageIdx: number): Tiles {
  const th = theme(stageIdx);
  const c = document.createElement("canvas");
  c.width = S.w * TILE;
  c.height = S.h * TILE;
  const g = c.getContext("2d")!;
  const at = (x: number, y: number) => (x < 0 || x >= S.w || y < 0 || y >= S.h ? "#" : S.rows[y][x]);
  const looksSolid = (x: number, y: number) => {
    const ch = at(x, y);
    if (S.trapAt[y * S.w + x] >= 0 && x >= 0 && y >= 0 && x < S.w && y < S.h) {
      const tr = S.traps[S.trapAt[y * S.w + x]];
      return tr.kind === "collapse";
    }
    return ch === "#" || ch === "f";
  };
  for (let y = 0; y < S.h; y++) {
    for (let x = 0; x < S.w; x++) {
      const ch = at(x, y);
      const px = x * TILE, py = y * TILE;
      if (S.trapAt[y * S.w + x] >= 0) continue;
      if (ch === "#" || ch === "f") {
        drawBlock(g, x, y, px, py, th, { t: !looksSolid(x, y - 1), b: !looksSolid(x, y + 1), l: !looksSolid(x - 1, y), r: !looksSolid(x + 1, y) });
      } else if (ch === "^") {
        drawSpikes(g, px, py, th);
      }
    }
  }
  return c;
}

// ── gecko sprites (rasterised from the same SVG as the site) ─────────────
type SpriteSet = { frames: Map<GeckoPose, HTMLCanvasElement>; ready: boolean };
const POSES: GeckoPose[] = ["idle", "blink", "walk0", "walk1", "walk2", "walk3", "jump", "fall", "anchor"];
const SPRITE_H = 52; // world px tall (the hitbox is 26 — the head is big)
const SPRITE_W = (SPRITE_H * 120) / 160;

function loadSprites(level: number, skin: Skin): SpriteSet {
  const set: SpriteSet = { frames: new Map(), ready: false };
  const scale = 3; // rasterise at 3× for crisp zoom
  let left = POSES.length;
  for (const pose of POSES) {
    const svg = geckoSvg({ level, skin, uid: `${skin}${level}${pose}`, look: 0.6, ...poseOpts(pose) });
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = Math.round(SPRITE_W * scale);
      c.height = Math.round(SPRITE_H * scale);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      set.frames.set(pose, c);
      if (--left === 0) set.ready = true;
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
  return set;
}

function poseFor(p: World["players"][number], x: number, t: number, i: number): GeckoPose {
  if (p.anchored) return "anchor";
  if (!p.grounded) return p.vy < 0 ? "jump" : "fall";
  if (Math.abs(p.vx) > 25) return (["walk0", "walk1", "walk2", "walk3"] as const)[Math.floor(Math.abs(x) / 9) % 4];
  return (t + i * 1.3) % 3.4 < 0.12 ? "blink" : "idle";
}

function draw(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  w: World,
  client: GameClient,
  names: [string, string],
  cam: { x: number; y: number; init: boolean; stage: number },
  tiles: Tiles,
  sprites: SpriteSet[],
  now: number,
  prev: { x: number; y: number }[] | null = null,
  alpha = 1
) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
  }
  const STAGE = STAGES[w.stage];
  const th = theme(w.stage);
  // Show ~14 tiles tall / at least ~20 tiles wide (12 on a phone held upright).
  const portrait = ch > cw;
  const scale = Math.min(ch / (14 * TILE), cw / ((portrait ? 12 : 20) * TILE)) * dpr;
  const viewW = canvas.width / scale, viewH = canvas.height / scale;

  const pos = w.players.map((p, i) => {
    let x = p.x, y = p.y;
    const q = prev?.[i];
    // draw between the last two physics steps (but never across a respawn)
    if (q && Math.abs(p.x - q.x) < 40 && Math.abs(p.y - q.y) < 40) {
      x = q.x + (p.x - q.x) * alpha;
      y = q.y + (p.y - q.y) * alpha;
    }
    return { x: x + client.smooth[i].x, y: y + client.smooth[i].y };
  });
  const midX = (pos[0].x + pos[1].x) / 2 + PHYS.w / 2;
  const midY = (pos[0].y + pos[1].y) / 2;
  const tx = Math.max(0, Math.min(STAGE.w * TILE - viewW, midX - viewW / 2));
  const ty = Math.max(Math.min(0, STAGE.h * TILE - viewH), Math.min(STAGE.h * TILE - viewH, midY - viewH * 0.55));
  if (!cam.init || cam.stage !== w.stage) { cam.x = tx; cam.y = ty; cam.init = true; cam.stage = w.stage; }
  cam.x += (tx - cam.x) * 0.12;
  cam.y += (ty - cam.y) * 0.12;
  const t = now / 1000;

  drawSky(ctx, canvas, scale, viewW, viewH, th, cam.x, t);

  // death: shake the camera for a moment
  const sinceDeath = now - client.lastDeathAt;
  const shake = sinceDeath < 380 ? (1 - sinceDeath / 380) * 9 : 0;
  const sx = shake ? (Math.random() - 0.5) * shake * 2 : 0, sy = shake ? (Math.random() - 0.5) * shake * 2 : 0;

  ctx.setTransform(scale, 0, 0, scale, (-cam.x + sx) * scale, (-cam.y + sy) * scale);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tiles, 0, 0);

  // live trap tiles
  STAGE.traps.forEach((trap, i) => {
    if (trap.kind === "runaway") return;
    const fired = w.traps[i] ?? -1;
    const since = fired >= 0 ? w.stageTick - fired - ("delay" in trap ? trap.delay : 0) : -1;
    for (let y = trap.tiles.y0; y <= trap.tiles.y1; y++) {
      for (let x = trap.tiles.x0; x <= trap.tiles.x1; x++) {
        const px = x * TILE, py = y * TILE;
        if (trap.kind === "collapse") {
          const open = { t: !STAGE.rows[y - 1]?.[x] || STAGE.rows[y - 1][x] !== "#", b: false, l: x === trap.tiles.x0, r: x === trap.tiles.x1 };
          if (since < 0) {
            const jitter = fired >= 0 ? Math.sin(now / 18 + x) * 1.5 : 0;
            drawBlock(ctx, x, y, px + jitter, py, th, open);
          } else if (since < 30) {
            ctx.globalAlpha = 1 - since / 30;
            drawBlock(ctx, x, y, px, py + since * since * 0.35, th, open);
            ctx.globalAlpha = 1;
          }
        } else if (trap.kind === "spikes") {
          if (spikeAt(STAGE, w, x, y)) drawSpikes(ctx, px, py, th, Math.min(1, (since + 1) / 4));
        } else if (trap.kind === "pulse") {
          const wait = pulseIn(trap, w.stageTick);
          if (wait === 0) {
            const ph = (w.stageTick + trap.offset) % trap.period;
            drawSpikes(ctx, px, py, th, Math.min(1, (ph + 1) / 4));
          } else {
            // floor slots; they blink red just before the spikes come out
            const warn = wait < 24 && Math.floor(wait / 4) % 2 === 0;
            ctx.fillStyle = warn ? "#e5484d" : "rgba(20,20,20,0.55)";
            for (let k = 0; k < 4; k++) ctx.fillRect(px + 2 + k * 8, py + TILE - 4, 4, 3);
          }
        } else if (trap.kind === "appear") {
          if (fired >= 0) {
            // pops out of the wall
            const k = Math.min(1, (w.stageTick - fired + 1) / 8);
            ctx.save();
            ctx.translate(px + TILE, py + TILE / 2);
            ctx.scale(k, 1);
            drawBlock(ctx, x, y, -TILE, -TILE / 2, th, { t: true, b: true, l: true, r: false });
            ctx.restore();
          }
        } else if (trap.kind === "invisible") {
          if (fired >= 0) {
            ctx.fillStyle = "rgba(255,255,255,0.35)";
            ctx.fillRect(px, py, TILE, TILE);
            ctx.strokeStyle = INK;
            ctx.setLineDash([5, 4]);
            ctx.lineWidth = 2;
            ctx.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2);
            ctx.setLineDash([]);
          } else if (Math.sin(now / 260 + x * 1.7) > 0.985) {
            // the faintest sparkle — a hint for sharp eyes
            ctx.fillStyle = "#fff";
            ctx.fillRect(px + 10 + (x % 3) * 4, py + 4, 3, 3);
          }
        }
      }
    }
  });

  // dynamic tiles: plates, gates, the fake exit
  const drawnDecoys = new Set<string>();
  for (let y = 0; y < STAGE.h; y++) {
    const row = STAGE.rows[y];
    for (let x = 0; x < STAGE.w; x++) {
      const c = row[x];
      const px = x * TILE, py = y * TILE;
      if (c === "a" || c === "b") {
        const on = (w.open & (1 << (c.charCodeAt(0) - 97))) !== 0;
        ctx.fillStyle = on ? "#ffc43d" : "#c98b1e";
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(px + 3, py + TILE - (on ? 5 : 9), TILE - 6, on ? 5 : 9, 3);
        ctx.fill();
        ctx.stroke();
      } else if (c === "A" || c === "B") {
        const open = (w.open & (1 << (c.charCodeAt(0) - 65))) !== 0;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        if (!open) {
          ctx.fillStyle = "#ffc43d";
          ctx.fillRect(px + 7, py, TILE - 14, TILE);
          ctx.strokeRect(px + 7, py, TILE - 14, TILE);
          ctx.fillStyle = "#e0a01c";
          ctx.fillRect(px + 13, py, 6, TILE);
        } else {
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = "rgba(20,20,20,0.35)";
          ctx.strokeRect(px + 7, py, TILE - 14, TILE);
          ctx.setLineDash([]);
        }
      } else if (c === "X") {
        // draw the decoy once, from its top-left tile
        const key = `${x},${y}`;
        if (row[x - 1] !== "X" && STAGE.rows[y - 1]?.[x] !== "X" && !drawnDecoys.has(key)) {
          drawnDecoys.add(key);
          drawDoor(ctx, px, py, t);
        }
      }
    }
  }

  // the real exit (it may have run away)
  {
    const ex = currentExit(STAGE, w);
    drawDoor(ctx, ex.x0 * TILE, ex.y0 * TILE, t);
  }

  // rope
  const c0 = { x: pos[0].x + PHYS.w / 2, y: pos[0].y + PHYS.h / 2 };
  const c1 = { x: pos[1].x + PHYS.w / 2, y: pos[1].y + PHYS.h / 2 };
  const dist = Math.hypot(c1.x - c0.x, c1.y - c0.y);
  const sag = Math.min(16, Math.sqrt(Math.max(0, w.rope * w.rope - dist * dist)) * 0.45);
  const taut = sag < 4;
  ctx.lineCap = "round";
  const ropePath = () => {
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.quadraticCurveTo((c0.x + c1.x) / 2, (c0.y + c1.y) / 2 + sag, c1.x, c1.y);
  };
  ropePath();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.stroke();
  ropePath();
  ctx.strokeStyle = taut ? "#ffc43d" : "#d99a4a";
  ctx.lineWidth = 3;
  ctx.stroke();

  // geckos
  w.players.forEach((p, i) => {
    const x = pos[i].x, y = pos[i].y;
    const footY = y + PHYS.h + 1;
    const cx = x + PHYS.w / 2;
    if (i === client.seat) {
      ctx.fillStyle = "rgba(20,20,20,0.18)";
      ctx.beginPath();
      ctx.ellipse(cx, footY - 1, 15, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const img = sprites[i]?.frames.get(poseFor(p, x, t, i)) ?? sprites[i]?.frames.get("idle");
    ctx.save();
    ctx.translate(cx, footY);
    if (p.facing < 0) ctx.scale(-1, 1);
    if (img) ctx.drawImage(img, -SPRITE_W / 2, -SPRITE_H * 0.985, SPRITE_W, SPRITE_H);
    else {
      ctx.fillStyle = i === 0 ? "#7ed957" : "#ff9ec0";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, -PHYS.h / 2, PHYS.w / 2 + 2, PHYS.h / 2 + 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  });

  // name tags (stacked when the geckos stand close together)
  ctx.font = "800 11px Nunito, system-ui, sans-serif";
  ctx.textAlign = "center";
  const tags = w.players.map((_, i) => {
    const label = i === client.seat ? "YOU" : client.local ? names[i] : `@${names[i]}`;
    return { label, w: ctx.measureText(label).width + 12, x: pos[i].x + PHYS.w / 2, y: pos[i].y + PHYS.h - SPRITE_H - 14 };
  });
  if (Math.abs(tags[0].x - tags[1].x) < (tags[0].w + tags[1].w) / 2 + 4 && Math.abs(tags[0].y - tags[1].y) < 18) {
    const hi = tags[0].y <= tags[1].y ? 0 : 1;
    tags[hi].y = Math.min(tags[0].y, tags[1].y) - 19;
  }
  tags.forEach((tg, i) => {
    ctx.fillStyle = i === client.seat ? "#ffffff" : i === 0 ? "#c8f29a" : "#ffd3e2";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(tg.x - tg.w / 2, tg.y - 11, tg.w, 16, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.fillText(tg.label, tg.x, tg.y + 1);
  });
}
