/**
 * The Reptilio gecko, drawn in the same style as the NFT collection: thick
 * ink outlines, flat colour, halftone shading, big yellow eyes.
 *
 * geckoSvg() returns plain SVG markup so the SAME drawing is used inline on
 * the site (animated with CSS) and rasterised into sprite frames for the game.
 *
 * Each evolution level wears a little more:
 *   1 Hatchling  egg with eyes peeking out
 *   2 Juvenile   fresh out of the shell (shell still on its head)
 *   3 Hunter     cap
 *   4 Predator   shirt, vest, bow tie — and it's on fire
 *   5 Alpha      red track jacket + cap
 *   6 Apex       suit, tie, crown, bubblegum
 */

export type Skin = "green" | "pink" | "gold" | "blue";

export type GeckoOpts = {
  level?: number;
  skin?: Skin;
  /** legs: rotation in degrees for the left / right leg */
  legs?: [number, number];
  /** arms: rotation in degrees (positive = forward/up) */
  arms?: [number, number];
  /** vertical body bob in px (negative = up) */
  bob?: number;
  /** -1 … 1: where the pupils look */
  look?: number;
  /** flip horizontally (facing left) */
  flip?: boolean;
  /** eyes closed (blink frame) */
  closed?: boolean;
  /** unique suffix for ids (needed when several are inline on one page) */
  uid?: string;
  /** add CSS hooks for the site's idle animation */
  animated?: boolean;
};

const INK = "#141414";

type Pal = { skin: string; shade: string; spot: string; belly: string; eye: "slit" | "dot" };
export const SKINS: Record<Skin, Pal> = {
  green: { skin: "#7ed957", shade: "#55b544", spot: "#4aa53f", belly: "#c8f29a", eye: "slit" },
  pink: { skin: "#ff9ec0", shade: "#f2709c", spot: "#e65b8a", belly: "#ffd3e2", eye: "slit" },
  gold: { skin: "#ffd24d", shade: "#f2a92e", spot: "#e3962a", belly: "#fff0b8", eye: "slit" },
  blue: { skin: "#6fd3f5", shade: "#3fa9d6", spot: "#3596c4", belly: "#c9f0ff", eye: "slit" },
};

const ln = (d: string, w: number, c: string) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const shape = (d: string, fill: string, sw = 3) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;

/** A limb: ink line under a coloured line (so it reads as one outlined tube). */
const limb = (d: string, color: string, w = 7) => ln(d, w + 5, INK) + ln(d, w, color);

function halftone(id: string, color: string) {
  return `<pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="2" cy="2" r="1.05" fill="${color}"/></pattern>`;
}

/** Big round eye with a slit (or dot) pupil and a shine. */
function eye(cx: number, cy: number, r: number, look: number, pal: Pal, closed: boolean, lid: string) {
  if (closed) {
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${pal.skin}" stroke="${INK}" stroke-width="3"/>` + ln(`M${cx - r + 3} ${cy + 1} Q${cx} ${cy + 6} ${cx + r - 3} ${cy + 1}`, 2.6, INK);
  }
  const px = cx + look * r * 0.32;
  const pupil =
    pal.eye === "slit"
      ? `<ellipse cx="${px}" cy="${cy + 1}" rx="${r * 0.2}" ry="${r * 0.56}" fill="#e2533b"/>`
      : `<circle cx="${px}" cy="${cy + 1}" r="${r * 0.12}" fill="${INK}"/>`;
  return (
    `<g>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffe486" stroke="${INK}" stroke-width="3"/>` +
    `<path d="M${cx - r * 0.86} ${cy + r * 0.42} A${r} ${r} 0 0 0 ${cx + r * 0.86} ${cy + r * 0.42} Q${cx} ${cy + r * 0.1} ${cx - r * 0.86} ${cy + r * 0.42}Z" fill="#f6b23f"/>` +
    pupil +
    `<circle cx="${cx - r * 0.38}" cy="${cy - r * 0.42}" r="${r * 0.2}" fill="#fff"/>` +
    `<circle cx="${cx - r * 0.12}" cy="${cy - r * 0.6}" r="${r * 0.08}" fill="#fff"/>` +
    // blink lid (CSS slides it down); drawn last, clipped to the eye
    `<g clip-path="url(#${lid})"><rect class="g-lid" x="${cx - r - 2}" y="${cy - r * 3 - 2}" width="${r * 2 + 4}" height="${r * 2 + 2}" fill="${pal.skin}"/></g>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${INK}" stroke-width="3"/>` +
    `</g>`
  );
}

// ── the egg (level 1) ──────────────────────────────────────────────────
function egg(o: Required<Pick<GeckoOpts, "uid" | "look" | "closed" | "legs">> & { pal: Pal }) {
  const { uid, look, pal } = o;
  const E = "M60 18 C86 18 101 58 101 88 C101 117 84 135 60 135 C36 135 19 117 19 88 C19 58 34 18 60 18 Z";
  const [l, r] = o.legs;
  const foot = (x: number, a: number) =>
    `<g transform="rotate(${a} ${x} 128)"><g class="g-leg" style="transform-box:view-box;transform-origin:${x}px 128px">${shape(`M${x - 10} 134 C${x - 10} 128 ${x + 10} 128 ${x + 10} 134 C${x + 10} 139 ${x - 10} 139 ${x - 10} 134Z`, pal.skin, 2.8)}</g></g>`;
  return (
    `<defs>${halftone(`ht${uid}`, "#e7c98a")}<clipPath id="ec${uid}"><path d="${E}"/></clipPath>` +
    `<clipPath id="lidA${uid}"><circle cx="53" cy="59" r="5.4"/></clipPath><clipPath id="lidB${uid}"><circle cx="67" cy="59" r="5.4"/></clipPath></defs>` +
    foot(46, l) + foot(74, r) +
    `<path d="${E}" fill="#fff3d6"/>` +
    `<g clip-path="url(#ec${uid})">` +
    `<path d="M101 60 C96 104 84 128 52 140 L110 140 L110 60Z" fill="url(#ht${uid})"/>` +
    `<ellipse cx="38" cy="104" rx="7" ry="5" fill="${pal.skin}" stroke="${INK}" stroke-width="2.2"/>` +
    `<ellipse cx="80" cy="94" rx="5.5" ry="4.5" fill="${pal.skin}" stroke="${INK}" stroke-width="2.2"/>` +
    `<ellipse cx="62" cy="120" rx="4.5" ry="3.5" fill="${pal.skin}" stroke="${INK}" stroke-width="2.2"/>` +
    `<ellipse cx="86" cy="116" rx="3" ry="2.6" fill="${pal.skin}" stroke="${INK}" stroke-width="2"/>` +
    // the crack, with a dark gap and two eyes peeking out
    shape("M43 60 L48 51 L54 55 L60 47 L66 54 L72 50 L77 60 L71 68 L65 64 L60 70 L54 64 L48 68 Z", "#20301f", 2.6) +
    ln("M43 60 L35 64 L29 60 M77 60 L85 65 L91 61 M60 47 L58 40 L62 34", 2.4, INK) +
    `</g>` +
    `<path d="${E}" fill="none" stroke="${INK}" stroke-width="3.2"/>` +
    eye(53, 59, 5.4, look, pal, o.closed, `lidA${uid}`) +
    eye(67, 59, 5.4, look, pal, o.closed, `lidB${uid}`) +
    `<path d="M36 34 C40 27 46 24 50 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".9"/>`
  );
}

// ── outfits ─────────────────────────────────────────────────────────────
type Outfit = { sleeve?: string; body?: string };
function outfitFor(level: number): Outfit {
  if (level === 4) return { body: "vest" };
  if (level === 5) return { sleeve: "#d63a40", body: "jacket" };
  if (level >= 6) return { sleeve: "#2f4a86", body: "suit" };
  return {};
}

function torsoClothes(kind: string | undefined, uid: string, flip = false) {
  const T = "M41 84 C37 97 37 110 40 120 L80 120 C83 110 83 97 79 84 Z";
  if (kind === "vest") {
    return (
      shape(T, "#eef4ff", 3) +
      shape("M41 86 C38 98 38 110 40 120 L56 120 L56 98 L47 86Z", "#4a5563", 2.6) +
      shape("M79 86 C82 98 82 110 80 120 L64 120 L64 98 L73 86Z", "#4a5563", 2.6) +
      `<rect x="48" y="104" width="24" height="7" rx="1.5" fill="#6b7682" stroke="${INK}" stroke-width="2.2"/>` +
      `<rect x="52" y="106" width="16" height="2.6" fill="#c9d3dc"/>` +
      // bow tie
      shape("M60 87 L48 81 L48 93 Z", "#e5484d", 2.4) + shape("M60 87 L72 81 L72 93 Z", "#e5484d", 2.4) + `<circle cx="60" cy="87" r="3.6" fill="#c8363b" stroke="${INK}" stroke-width="2.2"/>`
    );
  }
  if (kind === "jacket") {
    return (
      shape(T, "#d63a40", 3) +
      `<path d="M44 92 C50 90 52 96 50 104" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>` +
      `<path d="M76 92 C70 90 68 96 70 104" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>` +
      shape("M47 80 C52 86 68 86 73 80 L74 88 C68 93 52 93 46 88 Z", "#2a2d33", 2.6) +
      ln("M60 90 L60 120", 2.4, "#9aa3ad") +
      `<rect x="57.5" y="92" width="5" height="9" rx="1.6" fill="#b9c2cb" stroke="${INK}" stroke-width="1.8"/>` +
      // when the whole gecko is mirrored, mirror the text back so it stays readable
      `<text x="60" y="114"${flip ? ' transform="translate(120 0) scale(-1 1)"' : ""} font-family="Lilita One, Arial Black, sans-serif" font-size="6.6" text-anchor="middle" fill="#fff" letter-spacing=".3">REPTILIO</text>`
    );
  }
  if (kind === "suit") {
    return (
      shape(T, "#2f4a86", 3) +
      shape("M50 84 L60 104 L70 84 Z", "#f4f7fb", 2.4) +
      shape("M60 88 L56.5 92 L58.5 108 L60 111 L61.5 108 L63.5 92 Z", "#d63a40", 2) +
      shape("M50 84 L47 96 L54 98 L58 102 Z", "#263d70", 2.2) +
      shape("M70 84 L73 96 L66 98 L62 102 Z", "#263d70", 2.2) +
      `<circle cx="66" cy="110" r="1.9" fill="#ffc43d" stroke="${INK}" stroke-width="1.2"/><circle cx="66" cy="116" r="1.9" fill="#ffc43d" stroke="${INK}" stroke-width="1.2"/>`
    );
  }
  return "";
}

function hat(level: number, pal: Pal, uid: string) {
  if (level === 2) {
    // a piece of eggshell still on its head
    return (
      shape("M38 30 C38 6 82 6 82 30 L76 24 L70 31 L63 23 L56 31 L49 23 L43 31 Z", "#fff3d6", 2.8) +
      `<ellipse cx="66" cy="15" rx="4" ry="3" fill="${pal.skin}" stroke="${INK}" stroke-width="1.8"/>` +
      `<path d="M46 14 C49 10 53 9 56 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`
    );
  }
  if (level === 3 || level === 5) {
    // cap (like the NFT), brim pointing right
    return (
      shape("M40 26 C40 4 82 2 84 24 C70 20 54 20 40 26 Z", "#4d5b67", 3) +
      shape("M78 22 C92 18 106 21 105 28 C98 30 88 29 79 27 Z", "#323c45", 2.8) +
      ln("M61 5 C60 12 60 18 61 22", 2, "#323c45") +
      `<circle cx="61" cy="4.5" r="2.6" fill="#323c45" stroke="${INK}" stroke-width="2"/>` +
      `<rect x="38" y="20" width="5" height="5" rx="1.5" fill="#e5484d" stroke="${INK}" stroke-width="1.8"/>`
    );
  }
  if (level === 4) {
    // a little flame floating above the head
    return (
      `<g class="g-flame" style="transform-box:view-box;transform-origin:60px 14px">` +
      shape("M60 -10 C67 -2 72 4 70 11 C68 17 52 17 50 11 C48 5 53 1 55 -3 C56 2 58 3 59 3 C59 -1 58 -5 60 -10 Z", "#ff6a3d", 2.6) +
      `<path d="M60 0 C64 5 66 8 64.5 11.5 C63 14 57 14 55.5 11.5 C54.5 8.5 57 6 58 4 C58.5 6.5 59.5 7 60 7 Z" fill="#ffd24d"/>` +
      `</g>`
    );
  }
  if (level >= 6) {
    // crown with sparkles
    const sp = (x: number, y: number, s: number) =>
      `<path d="M${x} ${y - s} Q${x + s * 0.18} ${y - s * 0.18} ${x + s} ${y} Q${x + s * 0.18} ${y + s * 0.18} ${x} ${y + s} Q${x - s * 0.18} ${y + s * 0.18} ${x - s} ${y} Q${x - s * 0.18} ${y - s * 0.18} ${x} ${y - s}Z" fill="#fff"/>`;
    return (
      `<g>` +
      shape("M40 24 L36 2 L48 12 L60 -6 L72 12 L84 2 L80 24 Z", "#ffc43d", 3) +
      shape("M40 24 L80 24 L80 30 L40 30 Z", "#f59f1c", 2.6) +
      `<circle cx="36" cy="0" r="3.4" fill="#ffc43d" stroke="${INK}" stroke-width="2.2"/><circle cx="60" cy="-8" r="3.8" fill="#ffc43d" stroke="${INK}" stroke-width="2.2"/><circle cx="84" cy="0" r="3.4" fill="#ffc43d" stroke="${INK}" stroke-width="2.2"/>` +
      `<circle cx="60" cy="17" r="3" fill="#e5484d" stroke="${INK}" stroke-width="1.8"/>` +
      `<path d="M66 8 L70 14" stroke="#fff6cf" stroke-width="2.4" stroke-linecap="round"/>` +
      `<g class="g-spark">${sp(94, -2, 6)}${sp(88, 10, 3.5)}${sp(30, -6, 3.5)}</g>` +
      `</g>`
    );
  }
  return "";
}

// ── the gecko (levels 2-6) ─────────────────────────────────────────────
function gecko(o: Required<Omit<GeckoOpts, "skin" | "flip" | "animated">> & { pal: Pal; flip?: boolean }) {
  const { uid, look, pal, level, bob } = o;
  const [la, ra] = o.legs;
  const [aa, ab] = o.arms;
  const fit = outfitFor(level);
  const sleeve = fit.sleeve ?? pal.skin;
  const HEAD = "M24 56 C20 32 36 22 60 22 C84 22 100 32 96 56 C94 76 80 86 60 86 C40 86 26 76 24 56 Z";
  const TORSO = "M41 84 C37 97 37 110 40 120 L80 120 C83 110 83 97 79 84 Z";
  const TAIL = "M43 112 C24 120 8 112 9 94 C9 85 15 81 20 85 C23 88 19 91 20 96 C21 106 31 107 43 101 Z";

  const leg = (x: number, a: number) =>
    `<g transform="rotate(${a} ${x} 116)"><g class="g-leg" style="transform-box:view-box;transform-origin:${x}px 116px">` +
    limb(`M${x} 114 L${x} 128`, pal.skin, 9) +
    shape(`M${x - 9} 132 C${x - 9} 125 ${x + 9} 125 ${x + 9} 132 C${x + 9} 136 ${x - 9} 136 ${x - 9} 132 Z`, pal.skin, 2.8) +
    ln(`M${x - 3} 130 L${x - 3} 133 M${x + 3} 130 L${x + 3} 133`, 1.6, INK) +
    `</g></g>`;
  const arm = (side: -1 | 1, a: number) => {
    const sx = 60 + side * 19, sy = 90;
    const hx = sx + side * 6, hy = 108;
    return (
      `<g transform="rotate(${-side * a} ${sx} ${sy})"><g class="g-arm" style="transform-box:view-box;transform-origin:${sx}px ${sy}px">` +
      limb(`M${sx} ${sy} Q${sx + side * 7} ${sy + 8} ${hx} ${hy}`, sleeve, 7.5) +
      `<circle cx="${hx}" cy="${hy + 2}" r="4.8" fill="${pal.skin}" stroke="${INK}" stroke-width="2.6"/>` +
      `</g></g>`
    );
  };

  return (
    `<defs>${halftone(`ht${uid}`, pal.shade)}<clipPath id="hc${uid}"><path d="${HEAD}"/></clipPath>` +
    `<clipPath id="lidA${uid}"><circle cx="36" cy="32" r="14"/></clipPath><clipPath id="lidB${uid}"><circle cx="84" cy="32" r="14"/></clipPath></defs>` +
    // tail + legs sit behind the body
    shape(TAIL, pal.skin, 3) +
    `<path d="M14 86 C11 90 11 96 13 100 C11 92 15 88 18 87Z" fill="${pal.shade}"/>` +
    `<circle cx="22" cy="104" r="2.2" fill="${pal.spot}"/><circle cx="30" cy="109" r="1.6" fill="${pal.spot}"/>` +
    leg(50, la) + leg(70, ra) +
    `<g class="g-body" transform="translate(0 ${bob})">` +
    shape(TORSO, pal.skin, 3) +
    `<ellipse cx="60" cy="106" rx="12" ry="11" fill="${pal.belly}"/>` +
    torsoClothes(fit.body, uid, o.flip) +
    arm(-1, aa) + arm(1, ab) +
    // head: outline pass, then fill pass, so head + eye bulges read as one shape
    `<g>` +
    `<path d="${HEAD}" fill="none" stroke="${INK}" stroke-width="6.4" stroke-linejoin="round"/>` +
    `<circle cx="36" cy="32" r="17" fill="none" stroke="${INK}" stroke-width="6.4"/>` +
    `<circle cx="84" cy="32" r="17" fill="none" stroke="${INK}" stroke-width="6.4"/>` +
    `<path d="${HEAD}" fill="${pal.skin}"/>` +
    `<circle cx="36" cy="32" r="17" fill="${pal.skin}"/><circle cx="84" cy="32" r="17" fill="${pal.skin}"/>` +
    `<g clip-path="url(#hc${uid})"><path d="M96 46 C92 74 78 84 52 90 L110 90 L110 40Z" fill="url(#ht${uid})"/></g>` +
    // spots
    `<circle cx="31" cy="60" r="3.6" fill="${pal.spot}" stroke="${INK}" stroke-width="1.3" stroke-opacity=".55"/>` +
    `<circle cx="38" cy="69" r="2.2" fill="${pal.spot}" stroke="${INK}" stroke-width="1.2" stroke-opacity=".55"/>` +
    `<circle cx="88" cy="63" r="3" fill="${pal.spot}" stroke="${INK}" stroke-width="1.3" stroke-opacity=".55"/>` +
    `<circle cx="61" cy="34" r="2" fill="${pal.spot}" stroke="${INK}" stroke-width="1.1" stroke-opacity=".55"/>` +
    `<circle cx="66" cy="29" r="1.3" fill="${pal.spot}"/>` +
    // face
    `<path d="M52 56 C54 54 57 54 58 56" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>` +
    `<path d="M62 56 C63 54 66 54 68 56" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>` +
    (level >= 6
      ? // bubblegum
        `<path d="M54 68 Q60 66 66 68" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>` +
        `<g class="g-gum" style="transform-box:view-box;transform-origin:66px 68px"><circle cx="74" cy="68" r="9" fill="#ff8fb3" stroke="${INK}" stroke-width="2.6"/><path d="M69 63 Q71 61 74 61" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round"/></g>`
      : `<path d="M51 70 Q60 66 69 70" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`) +
    eye(36, 32, 13, look, pal, o.closed, `lidA${uid}`) +
    eye(84, 32, 13, look, pal, o.closed, `lidB${uid}`) +
    `</g>` +
    hat(level, pal, uid) +
    `</g>`
  );
}

let auto = 0;

/** SVG markup for a gecko. viewBox is 120 × 160 (feet at y≈137). */
export function geckoSvg(opts: GeckoOpts = {}): string {
  const level = Math.max(1, Math.min(6, opts.level ?? 3));
  const pal = SKINS[opts.skin ?? "green"];
  const uid = opts.uid ?? `g${++auto}`;
  const base = {
    uid,
    look: opts.look ?? 0.25,
    closed: !!opts.closed,
    legs: opts.legs ?? ([0, 0] as [number, number]),
  };
  const inner =
    level === 1
      ? egg({ ...base, pal })
      : gecko({ ...base, pal, level, bob: opts.bob ?? 0, arms: opts.arms ?? [0, 0], flip: !!opts.flip });
  const body = opts.flip ? `<g transform="translate(120 0) scale(-1 1)">${inner}</g>` : inner;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -20 120 160" class="gecko-svg${opts.animated ? " is-animated" : ""}">${body}</svg>`;
}

/** Sprite frames for the game: one image per pose, per player look. */
export type GeckoPose = "idle" | "blink" | "walk0" | "walk1" | "walk2" | "walk3" | "jump" | "fall" | "anchor";

export function poseOpts(pose: GeckoPose): Partial<GeckoOpts> {
  switch (pose) {
    case "blink": return { closed: true };
    case "walk0": return { legs: [22, -16], arms: [-18, 20], bob: -1.5 };
    case "walk1": return { legs: [6, -4], arms: [-6, 6], bob: 0 };
    case "walk2": return { legs: [-16, 22], arms: [20, -18], bob: -1.5 };
    case "walk3": return { legs: [-4, 6], arms: [6, -6], bob: 0 };
    case "jump": return { legs: [28, -28], arms: [70, 70], bob: -2 };
    case "fall": return { legs: [14, -14], arms: [110, 110], bob: 1 };
    case "anchor": return { legs: [38, -38], arms: [-30, -30], bob: 4 };
    default: return {};
  }
}
