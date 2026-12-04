/**
 * The six specimen items, drawn in the NFT style (ink outlines, flat colour,
 * halftone shade). viewBox 0 0 100 100. Returned as SVG markup.
 */
const INK = "#141414";
const sh = (d: string, fill: string, sw = 3.2) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;
const ht = (id: string, c: string) => `<pattern id="${id}" width="4.4" height="4.4" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="2.2" cy="2.2" r="1.15" fill="${c}"/></pattern>`;
const shine = (d: string) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" opacity=".95"/>`;
const spark = (x: number, y: number, s: number, c = "#fff") =>
  `<path d="M${x} ${y - s} Q${x + s * 0.2} ${y - s * 0.2} ${x + s} ${y} Q${x + s * 0.2} ${y + s * 0.2} ${x} ${y + s} Q${x - s * 0.2} ${y + s * 0.2} ${x - s} ${y} Q${x - s * 0.2} ${y - s * 0.2} ${x} ${y - s}Z" fill="${c}" stroke="${INK}" stroke-width="1.6"/>`;

const ART: Record<string, (u: string) => string> = {
  genesis_egg: (u) => {
    const E = "M50 10 C70 10 82 40 82 58 C82 78 68 90 50 90 C32 90 18 78 18 58 C18 40 30 10 50 10Z";
    return (
      `<defs>${ht(`h${u}`, "#e2c385")}<clipPath id="c${u}"><path d="${E}"/></clipPath></defs>` +
      `<path d="${E}" fill="#fff3d6"/>` +
      `<g clip-path="url(#c${u})"><path d="M82 40 C80 72 68 86 40 94 L90 94 L90 40Z" fill="url(#h${u})"/>` +
      `<ellipse cx="36" cy="60" rx="7" ry="5.5" fill="#7ed957" stroke="${INK}" stroke-width="2.4"/>` +
      `<ellipse cx="62" cy="44" rx="5.5" ry="4.5" fill="#7ed957" stroke="${INK}" stroke-width="2.4"/>` +
      `<ellipse cx="58" cy="74" rx="4.5" ry="3.6" fill="#7ed957" stroke="${INK}" stroke-width="2.2"/>` +
      `<ellipse cx="44" cy="30" rx="3" ry="2.6" fill="#7ed957" stroke="${INK}" stroke-width="2"/></g>` +
      `<path d="${E}" fill="none" stroke="${INK}" stroke-width="3.4"/>` +
      shine("M30 34 C33 26 38 21 43 20")
    );
  },
  vitality_extract: (u) => {
    const F = "M40 12 L60 12 L60 36 C74 41 82 52 82 64 C82 80 68 90 50 90 C32 90 18 80 18 64 C18 52 26 41 40 36 Z";
    return (
      `<defs>${ht(`h${u}`, "#2f9b3a")}<clipPath id="c${u}"><path d="${F}"/></clipPath></defs>` +
      `<path d="${F}" fill="#e9fbff"/>` +
      `<g clip-path="url(#c${u})">` +
      `<path d="M10 58 C24 52 36 62 50 56 C64 50 76 60 90 54 L90 100 L10 100Z" fill="#7ed957" stroke="${INK}" stroke-width="3"/>` +
      `<path d="M82 62 C80 80 66 90 44 94 L90 94Z" fill="url(#h${u})"/>` +
      `<circle cx="38" cy="72" r="4" fill="#c8f29a" stroke="${INK}" stroke-width="2"/><circle cx="56" cy="80" r="2.6" fill="#c8f29a" stroke="${INK}" stroke-width="1.8"/><circle cx="62" cy="66" r="3" fill="#c8f29a" stroke="${INK}" stroke-width="1.8"/>` +
      `</g>` +
      `<path d="${F}" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/>` +
      sh("M37 6 L63 6 C65 6 66 8 66 10 L66 14 C66 16 65 17 63 17 L37 17 C35 17 34 16 34 14 L34 10 C34 8 35 6 37 6Z", "#b5793b", 3) +
      shine("M28 56 C30 50 34 46 38 44") +
      `<circle cx="70" cy="30" r="3.4" fill="#c8f29a" stroke="${INK}" stroke-width="2"/><circle cx="76" cy="20" r="2.2" fill="#c8f29a" stroke="${INK}" stroke-width="1.8"/>`
    );
  },
  dna_capsule: (u) => {
    return (
      `<defs>${ht(`h${u}`, "#c9d3dc")}</defs>` +
      `<g transform="rotate(-35 50 50)">` +
      sh("M50 30 L28 30 C17 30 10 39 10 50 C10 61 17 70 28 70 L50 70 Z", "#7ed957", 3.4) +
      sh("M50 30 L72 30 C83 30 90 39 90 50 C90 61 83 70 72 70 L50 70 Z", "#ffffff", 3.4) +
      `<path d="M52 58 L72 58 C80 58 86 54 88 48 C88 60 82 68 72 68 L52 68Z" fill="url(#h${u})"/>` +
      `<path d="M18 40 C22 35 26 34 34 34" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/>` +
      // DNA helix inside the clear half
      `<path d="M58 40 C64 60 72 40 80 58" fill="none" stroke="#e5484d" stroke-width="3" stroke-linecap="round"/>` +
      `<path d="M58 58 C64 40 72 60 80 42" fill="none" stroke="#3fa9d6" stroke-width="3" stroke-linecap="round"/>` +
      `<path d="M61 49 L65 49 M69 49 L73 49 M77 49 L79 49" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>` +
      `</g>` +
      spark(84, 18, 7, "#ffe486")
    );
  },
  ancient_scale: (u) => {
    const S = "M50 8 C70 14 86 26 86 46 C86 68 68 84 50 94 C32 84 14 68 14 46 C14 26 30 14 50 8Z";
    return (
      `<defs>${ht(`h${u}`, "#1f7e74")}<clipPath id="c${u}"><path d="${S}"/></clipPath></defs>` +
      `<path d="${S}" fill="#3cc2b0"/>` +
      `<g clip-path="url(#c${u})"><path d="M86 40 C84 70 66 86 42 98 L96 98 L96 40Z" fill="url(#h${u})"/></g>` +
      `<path d="${S}" fill="none" stroke="${INK}" stroke-width="3.4"/>` +
      sh("M50 22 C62 26 72 34 72 46 C72 60 62 70 50 78 C38 70 28 60 28 46 C28 34 38 26 50 22Z", "#ffc43d", 3) +
      `<path d="M50 30 L50 70 M38 40 C44 46 46 56 46 64 M62 40 C56 46 54 56 54 64" fill="none" stroke="#c07d12" stroke-width="2.6" stroke-linecap="round"/>` +
      shine("M24 34 C28 26 34 21 40 19")
    );
  },
  mutation_core: (u) => {
    return (
      `<defs>${ht(`h${u}`, "#7d3fc4")}<clipPath id="c${u}"><circle cx="50" cy="48" r="26"/></clipPath></defs>` +
      sh("M30 84 L70 84 L64 74 L36 74 Z", "#8a96a3", 3) +
      sh("M24 90 L76 90 C78 90 78 84 76 84 L24 84 C22 84 22 90 24 90Z", "#5f6b77", 3) +
      `<circle cx="50" cy="48" r="26" fill="#b98cff"/>` +
      `<g clip-path="url(#c${u})"><path d="M76 40 C74 62 62 74 40 78 L80 78 L80 40Z" fill="url(#h${u})"/><circle cx="50" cy="48" r="11" fill="#ff8fb3"/></g>` +
      `<circle cx="50" cy="48" r="26" fill="none" stroke="${INK}" stroke-width="3.4"/>` +
      `<ellipse cx="50" cy="48" rx="40" ry="11" fill="none" stroke="${INK}" stroke-width="6.4" transform="rotate(-24 50 48)"/>` +
      `<ellipse cx="50" cy="48" rx="40" ry="11" fill="none" stroke="#ffc43d" stroke-width="3" transform="rotate(-24 50 48)"/>` +
      `<circle cx="50" cy="48" r="5" fill="#fff" stroke="${INK}" stroke-width="2.2"/>` +
      shine("M34 34 C37 29 41 26 46 25") +
      `<circle cx="86" cy="36" r="4" fill="#ff8fb3" stroke="${INK}" stroke-width="2"/>`
    );
  },
  evolution_catalyst: (u) => {
    const G = "M50 6 L62 30 L88 34 L69 52 L74 80 L50 67 L26 80 L31 52 L12 34 L38 30 Z";
    return (
      `<defs>${ht(`h${u}`, "#e08a12")}<clipPath id="c${u}"><path d="${G}"/></clipPath></defs>` +
      `<path d="${G}" fill="#ffd24d"/>` +
      `<g clip-path="url(#c${u})"><path d="M50 6 L50 67 L74 80 L69 52 L88 34 L62 30Z" fill="#ffb627"/><path d="M88 34 L69 52 L74 80 L50 67 L60 90 L96 90Z" fill="url(#h${u})"/>` +
      `<path d="M50 6 L50 67 M12 34 L50 46 L88 34 M26 80 L50 46 L74 80" fill="none" stroke="#c07d12" stroke-width="2.2"/></g>` +
      `<path d="${G}" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/>` +
      shine("M40 32 L46 20") +
      spark(84, 12, 7) + spark(16, 70, 5) + spark(88, 72, 4)
    );
  },
};

let n = 0;
export function itemSvg(key: string, uid = `i${++n}`) {
  const art = ART[key] ?? ART.genesis_egg;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" class="item-svg">${art(uid)}</svg>`;
}
export const ITEM_KEYS = Object.keys(ART);
