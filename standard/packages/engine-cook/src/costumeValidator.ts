/**
 * The costume validator and the island padding: the gate between an image model's painting and the cooked world. A
 * costume is a texture painted over a paintable template (paintTemplate.ts). An image model's output is not
 * pixel-exact: its white ground is off-white with a little noise and a cast but flat, its edges are anti-aliased over 1
 * to 3 px, its pieces come out a few pixels larger or smaller, and its brushwork has strong edges. The rules accept that
 * and refuse artwork that misses the template. `measureCostume` gives what every rule measured; `validateCostume` turns
 * the measures into named problems, each starting with its rule's name:
 *
 * - `size`: not the template's size (nothing else is checked then).
 * - `unpainted`: an island with more than `UNPAINTED_SHARE_MAX` of its pixels still at its flat template colour or
 *   transparent.
 * - `marks`: an island whose lettering and arrow (the template's own marks, `CostumeTemplate.marks`) are still there,
 *   judged by their shape. A pixel is dark when it is at least `MARK_CONTRAST` below the median luminance of the island's
 *   non-mark pixels around the label (`markOff`: inside the label's bounds grown by `MARK_PAD`). The marks are left
 *   when more than `MARK_SHARE_MAX` of the mark pixels are dark and that share exceeds the dark share of the pixels
 *   beside them by more than `MARK_EXCESS`. Lettering left in is dark on the marks and light beside them; a tartan, a
 *   grid or a stripe is as dark beside the marks as on them, and a piece as dark as the ink has nothing darker.
 * - `guide`: more than `GUIDE_SHARE_MAX` of all pixels the guide magenta.
 * - `off-layout`: the ground (the pixels more than `BLEED_MARGIN` from every island) is not the template's white
 *   ground: fewer than `GROUND_SHARE_MIN` of those pixels within `GROUND_TOLERANCE` of `TEMPLATE_GROUND`; or more than
 *   `ISLANDS_LIKE_GROUND_MAX` of the islands are painted in the ground's own colour (median within
 *   `ISLAND_GROUND_TOLERANCE` of the ground's median); or an island's paint reaches past the bleed margin along more
 *   than `RING_PAINT_SHARE_MAX` of its ring; or more than `GAP_EDGE_SHARE_MAX` of the strong edges lie past it.
 * - `short`: an island where unpainted ground reaches in from its edge more than `HEAL_DEPTH` px along more than
 *   `SHORT_SHARE_MAX` of its outline. Unpainted ground is told from pale paint by being both the artwork's own ground
 *   colour (within `GROUND_MATCH` of the measured ground's median on every channel) and flat (every channel's range over
 *   the 3 x 3 neighbourhood at most `FLAT_RANGE`). Cream, linen, a white on an off-white ground, or any pale paint with
 *   weave, brushwork or shading is paint. A piece painted flat in the ground's very colour cannot be told from
 *   unpainted ground and is refused as such, by name.
 *
 * `padIslands` gives the texture the cook encodes: island pixels as painted, except unpainted ground that reaches in
 * from the edge up to `HEAL_DEPTH` px (paint that fell a little short), and every other pixel the colour of the nearest
 * painted island pixel, so texture filtering at a seam and in the smaller mips never samples the ground.
 */
import { GUIDE_COLOUR, islandColour, islandDistance, islandsImage, TEMPLATE_GROUND, type PaintAsset } from './paintTemplate.ts';
import type { RawImage } from './texture.ts';

/** Pixels paint may bleed over an island's edge: an image model's misalignment at 1024 px, up to about 6 px, and 2 more. */
export const BLEED_MARGIN = 8;
/** The ring around an island the off-layout rule looks at, beyond the bleed margin. */
export const RING_WIDTH = 8;
/** A small share of an island may keep the template colour (a stray patch); a piece left flat is far above it. */
export const UNPAINTED_SHARE_MAX = 0.1;
/** Within this on every channel a pixel is still the template's island colour (PNG round trips and dithering stay inside it). */
export const UNPAINTED_TOLERANCE = 12;
/** About 1,000 pixels at 1024 px: a few stray pixels pass, a seam guide (tens of thousands of pixels) does not. */
export const GUIDE_SHARE_MAX = 0.001;
/** Within this on every channel a pixel counts as the guide magenta. */
export const GUIDE_TOLERANCE = 60;
/**
 * The ground: within this (largest channel difference) of the template's white. An image model's ground (245 to 255 with
 * noise and a faint warm or grey cast, the blue channel down to about 235) is well inside it; a tan, grey or dark
 * background is not.
 */
export const GROUND_TOLERANCE = 40;
/** At least this share of the pixels past the bleed margin must be ground: a few stray marks pass, paint that ignores the layout does not. */
export const GROUND_SHARE_MIN = 0.9;
/** An island whose median colour is within this of the ground's median is painted in the ground's own colour. */
export const ISLAND_GROUND_TOLERANCE = 16;
/**
 * More than this share of the islands in the ground's colour: the artwork cannot be told from its ground (a pale wash
 * over the whole canvas). A costume may well have a white collar or a cream sack; half its pieces white is not a costume.
 */
export const ISLANDS_LIKE_GROUND_MAX = 0.5;
/** A ring painted along more than this share of an island's outline: the paint was laid off the island, not bled. */
export const RING_PAINT_SHARE_MAX = 0.25;
/** A luminance step (0..255, across two pixels) above this is a strong edge: drawn detail, not noise or texture. */
export const EDGE_STRENGTH = 60;
/** More than this share of the strong edges past the bleed margin: the drawing lies between the islands. */
export const GAP_EDGE_SHARE_MAX = 0.15;
/** Fewer strong edges than this in all: too little drawing to judge by edges (the ground rules still judge it). */
export const EDGE_MIN = 200;
/**
 * A pixel is dark when its luminance is at least this below the median of the pixels beside the label: the template's
 * ink (25) on any piece lighter than about 65 (a brown apron is about 90, grey trousers about 100). On a piece about as
 * dark as the ink (the boots, about 45) lettering cannot be seen and is not judged; ink an image model blurred to about 50
 * is still dark on every piece lighter than about 90.
 */
export const MARK_CONTRAST = 40;
/** More than this share of the mark pixels dark: the lettering or arrow may still be legible. */
export const MARK_SHARE_MAX = 0.35;
/**
 * And the marks darker than the pixels beside them by more than this share: the darkness follows the marks' shape.
 * Lettering left on a clean piece measures about 0.9; left on a piece under a 2 px grid every 8 px (44 % dark), about
 * 0.55; a grid, tartan, stripe or emblem with no lettering measures about 0, since it is as dark beside the marks as on
 * them. Limit: on a piece whose pattern is dark over more than half the label's area, the median is dark and lettering
 * left there is not judged.
 */
export const MARK_EXCESS = 0.3;
/** The label's bounds grown by this: the pixels beside the marks, at the marks' own scale (the gaps between strokes and letters). */
const MARK_PAD = 3;
/**
 * Ground-coloured pixels reaching in from an island's edge up to this deep are paint that fell short (an image model's
 * pieces come out up to about 6 px smaller, anti-aliased by 1 more): the padding fills them from the island. A flat
 * ground-coloured trim narrower than this along an edge is lost the same way.
 */
export const HEAL_DEPTH = 7;
/** Unpainted ground reaching deeper than `HEAL_DEPTH` along more than this share of an island's outline: the piece was not painted to its edge. */
export const SHORT_SHARE_MAX = 0.25;
/**
 * Unpainted ground matches the artwork's own measured ground within this on every channel. An image model's ground varies
 * by a few values around its median; cream, linen, a pale grey, or pure white on a ground with a cast of more than this
 * are paint.
 */
export const GROUND_MATCH = 10;
/**
 * And unpainted ground is flat: every channel's range over the 3 x 3 neighbourhood at most this. The ground's noise (a few
 * values) is inside it; the weave, brushwork or shading of pale paint is not.
 */
export const FLAT_RANGE = 12;
/** An island more than this share in unpainted ground (flat, the ground's colour) is called indistinguishable from unpainted. */
const GROUND_PIECE_SHARE = 0.9;

export interface CostumeTemplate {
  size: number;
  /** Per pixel its island's index, or -1. */
  labels: Int32Array;
  /** Per pixel outside the islands the chessboard distance to the nearest island pixel, and that island (0 and its own inside). */
  distance: Uint16Array;
  nearest: Int32Array;
  /** Per island pixel the chessboard distance to the nearest pixel outside its island (1 on its edge); 0 outside. */
  depth: Uint16Array;
  /** The template's lettering and arrows (1), and the island pixels beside them: in the label's bounds grown by `MARK_PAD`, not marks (1). */
  marks: Uint8Array;
  markOff: Uint8Array;
  islands: { name: string; part: string; colour: [number, number, number]; pixels: number; marks: number }[];
}

export interface CostumeVerdict {
  ok: boolean;
  problems: string[];
}

/** What every rule measured on one artwork (shares 0..1). */
export interface CostumeMeasures {
  /** The ground's median colour, past the bleed margin. */
  ground: [number, number, number];
  /** Of the pixels past the bleed margin, the share within `GROUND_TOLERANCE` of the template's white. */
  groundShare: number;
  /** Islands whose median colour is within `ISLAND_GROUND_TOLERANCE` of the ground's. */
  islandsLikeGround: number;
  guideShare: number;
  edges: number;
  gapEdgeShare: number;
  islands: {
    name: string;
    part: string;
    /** At the template colour or transparent. */
    unpainted: number;
    /** Dark shares on the mark pixels and beside them. */
    marksOn: number;
    marksOff: number;
    /** The ring past the bleed margin painted. */
    ring: number;
    /** The band just past `HEAL_DEPTH` reached by unpainted ground from the edge. */
    short: number;
    /** The whole island in unpainted ground (flat, the ground's colour). */
    groundPiece: number;
  }[];
}

/** Chessboard distance from each island pixel to the nearest pixel not of its island. */
function innerDepth(labels: Int32Array, S: number): Uint16Array {
  const depth = new Uint16Array(S * S);
  const queue = new Int32Array(S * S);
  let head = 0, tail = 0;
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] < 0) continue;
    const x = i % S, y = (i - x) / S;
    let edge = false;
    for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1 && !edge; dx++) {
      const nx = x + dx, ny = y + dy;
      edge = nx < 0 || ny < 0 || nx >= S || ny >= S || labels[ny * S + nx] !== labels[i];
    }
    if (edge) { depth[i] = 1; queue[tail++] = i; }
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % S, y = (i - x) / S;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
      const j = ny * S + nx;
      if (labels[j] !== labels[i] || depth[j] !== 0) continue;
      depth[j] = depth[i] + 1;
      queue[tail++] = j;
    }
  }
  return depth;
}

export function costumeTemplate(asset: PaintAsset): CostumeTemplate {
  const S = asset.size;
  const { labels, marks } = islandsImage(asset);
  const { distance, nearest } = islandDistance(labels, S);
  const depth = innerDepth(labels, S);
  const n = asset.islands.length;
  // Each island's label bounds (marks), grown by MARK_PAD; its non-mark pixels there are the pixels beside the marks.
  const box = asset.islands.map(() => [S, S, -1, -1]);
  const pixels = new Array<number>(n).fill(0), markCount = new Array<number>(n).fill(0);
  for (let i = 0; i < labels.length; i++) {
    const k = labels[i];
    if (k < 0) continue;
    pixels[k]++;
    if (!marks[i]) continue;
    markCount[k]++;
    const x = i % S, y = (i - x) / S;
    const b = box[k];
    b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
  }
  const markOff = new Uint8Array(S * S);
  box.forEach((b, k) => {
    if (b[2] < 0) return;
    for (let y = Math.max(0, b[1] - MARK_PAD); y <= Math.min(S - 1, b[3] + MARK_PAD); y++) {
      for (let x = Math.max(0, b[0] - MARK_PAD); x <= Math.min(S - 1, b[2] + MARK_PAD); x++) {
        const i = y * S + x;
        if (labels[i] === k && !marks[i]) markOff[i] = 1;
      }
    }
  });
  return {
    size: S, labels, distance, nearest, depth, marks, markOff,
    islands: asset.islands.map((i, k) => ({ name: i.name, part: i.part, colour: islandColour(k), pixels: pixels[k], marks: markCount[k] })),
  };
}

const pct = (v: number): string => `${(v * 100).toFixed(1)} %`;
const lum = (px: Uint8Array, o: number): number => 0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2];
const far = (px: Uint8Array, o: number, c: readonly number[], tol: number): boolean =>
  Math.abs(px[o] - c[0]) > tol || Math.abs(px[o + 1] - c[1]) > tol || Math.abs(px[o + 2] - c[2]) > tol;
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = Float64Array.from(values).sort();
  return s[Math.floor(s.length / 2)];
}

/** The ground's colour: the per-channel median of the pixels past the bleed margin (the template's white when there are none). */
function groundOf(art: RawImage, t: CostumeTemplate): [number, number, number] {
  const ch: number[][] = [[], [], []];
  for (let i = 0; i < t.distance.length; i++) {
    if (t.labels[i] >= 0 || t.distance[i] <= BLEED_MARGIN) continue;
    for (let c = 0; c < 3; c++) ch[c].push(art.rgba[i * 4 + c]);
  }
  return ch[0].length === 0 ? [...TEMPLATE_GROUND] : [median(ch[0]), median(ch[1]), median(ch[2])];
}

/** Whether pixel i is unpainted ground: the artwork's own ground colour (within `GROUND_MATCH`) and flat (3 x 3 range within `FLAT_RANGE`). */
function bareGround(art: RawImage, S: number, ground: readonly number[], i: number): boolean {
  const px = art.rgba;
  if (far(px, i * 4, ground, GROUND_MATCH)) return false;
  const x = i % S, y = (i - x) / S;
  for (let c = 0; c < 3; c++) {
    let lo = 255, hi = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = Math.min(S - 1, Math.max(0, x + dx)), ny = Math.min(S - 1, Math.max(0, y + dy));
      const v = px[(ny * S + nx) * 4 + c];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (hi - lo > FLAT_RANGE) return false;
  }
  return true;
}

/** Unpainted ground reached from an island's edge through unpainted ground of the same island, at most `limit` deep. */
function shortfall(art: RawImage, t: CostumeTemplate, ground: readonly number[], limit: number): Uint8Array {
  const S = t.size;
  const reached = new Uint8Array(S * S);
  const queue = new Int32Array(S * S);
  let head = 0, tail = 0;
  for (let i = 0; i < t.labels.length; i++) {
    if (t.labels[i] >= 0 && t.depth[i] === 1 && bareGround(art, S, ground, i)) { reached[i] = 1; queue[tail++] = i; }
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % S, y = (i - x) / S;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
      const j = ny * S + nx;
      if (reached[j] || t.labels[j] !== t.labels[i] || t.depth[j] > limit || !bareGround(art, S, ground, j)) continue;
      reached[j] = 1;
      queue[tail++] = j;
    }
  }
  // One pixel more: the last ground pixel beside the paint is never flat (its neighbourhood holds the paint), but it is
  // the ground's colour; without it a 1 px line of ground would stay between the healed band and the paint.
  for (let q = 0; q < tail; q++) {
    const i = queue[q];
    const x = i % S, y = (i - x) / S;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
      const j = ny * S + nx;
      if (reached[j] || t.labels[j] !== t.labels[i] || t.depth[j] > limit || far(art.rgba, j * 4, ground, GROUND_MATCH)) continue;
      reached[j] = 2;
    }
  }
  return reached;
}

/** What every rule measures on the artwork (it must be the template's size). */
export function measureCostume(art: RawImage, t: CostumeTemplate): CostumeMeasures {
  const S = t.size;
  if (art.width !== S || art.height !== S) throw new Error(`measureCostume: the artwork is ${art.width} x ${art.height}, the template ${S} x ${S}`);
  const px = art.rgba;
  const n = t.islands.length;
  const count = (): number[] => new Array<number>(n).fill(0);
  const ground = groundOf(art, t);

  /* -- unpainted, and the islands' median colours */
  const flat = count();
  const chans = t.islands.map(() => [[], [], []] as number[][]);
  for (let i = 0; i < t.labels.length; i++) {
    const k = t.labels[i];
    if (k < 0) continue;
    const o = i * 4;
    if (px[o + 3] < 128 || !far(px, o, t.islands[k].colour, UNPAINTED_TOLERANCE)) flat[k]++;
    if (t.depth[i] > 2) for (let c = 0; c < 3; c++) chans[k][c].push(px[o + c]);
  }
  const islandsLikeGround = chans.filter((m) => m[0].length > 0 && m.every((ch, c) => Math.abs(median(ch) - ground[c]) <= ISLAND_GROUND_TOLERANCE)).length;

  /* -- marks: dark on the marks against dark beside them */
  const offLum: number[][] = t.islands.map(() => []);
  for (let i = 0; i < t.markOff.length; i++) if (t.markOff[i]) offLum[t.labels[i]].push(lum(px, i * 4));
  const ref = offLum.map(median);
  const darkOn = count(), darkOff = count();
  for (let i = 0; i < t.labels.length; i++) {
    const k = t.labels[i];
    if (k < 0 || !(t.marks[i] || t.markOff[i])) continue;
    if (lum(px, i * 4) > ref[k] - MARK_CONTRAST) continue;
    if (t.marks[i]) darkOn[k]++;
    else darkOff[k]++;
  }

  /* -- guide */
  let guide = 0;
  for (let o = 0; o < px.length; o += 4) if (!far(px, o, GUIDE_COLOUR, GUIDE_TOLERANCE)) guide++;

  /* -- the ground and the rings */
  let beyond = 0, white = 0;
  const ring = count(), ringPainted = count();
  for (let i = 0; i < t.distance.length; i++) {
    const d = t.distance[i];
    if (t.labels[i] >= 0 || d <= BLEED_MARGIN) continue;
    beyond++;
    if (!far(px, i * 4, TEMPLATE_GROUND, GROUND_TOLERANCE)) white++;
    if (d > BLEED_MARGIN + RING_WIDTH) continue;
    ring[t.nearest[i]]++;
    if (far(px, i * 4, ground, GROUND_TOLERANCE)) ringPainted[t.nearest[i]]++;
  }

  /* -- strong edges */
  let edges = 0, gapEdges = 0;
  for (let y = 1; y < S - 1; y++) {
    for (let x = 1; x < S - 1; x++) {
      const i = y * S + x;
      const g = Math.max(Math.abs(lum(px, (i + 1) * 4) - lum(px, (i - 1) * 4)), Math.abs(lum(px, (i + S) * 4) - lum(px, (i - S) * 4)));
      if (g <= EDGE_STRENGTH) continue;
      edges++;
      if (t.labels[i] < 0 && t.distance[i] > BLEED_MARGIN) gapEdges++;
    }
  }

  /* -- short, and pieces wholly in unpainted ground */
  const reached = shortfall(art, t, ground, HEAL_DEPTH + 2);
  const band = count(), bandShort = count(), bare = count();
  for (let i = 0; i < t.labels.length; i++) {
    const k = t.labels[i];
    if (k < 0) continue;
    if (bareGround(art, S, ground, i)) bare[k]++;
    if (t.depth[i] <= HEAL_DEPTH || t.depth[i] > HEAL_DEPTH + 2) continue;
    band[k]++;
    if (reached[i]) bandShort[k]++;
  }

  const share = (a: number, b: number): number => (b === 0 ? 0 : a / b);
  return {
    ground,
    groundShare: beyond === 0 ? 1 : white / beyond,
    islandsLikeGround,
    guideShare: guide / (S * S),
    edges,
    gapEdgeShare: share(gapEdges, edges),
    islands: t.islands.map((isl, k) => {
      const off = isl.marks === 0 ? 0 : offLum[k].length;
      return {
        name: isl.name, part: isl.part,
        unpainted: share(flat[k], isl.pixels),
        marksOn: share(darkOn[k], isl.marks), marksOff: share(darkOff[k], off),
        ring: share(ringPainted[k], ring[k]),
        short: share(bandShort[k], band[k]),
        groundPiece: share(bare[k], isl.pixels),
      };
    }),
  };
}

export function validateCostume(art: RawImage, t: CostumeTemplate): CostumeVerdict {
  const S = t.size;
  if (art.width !== S || art.height !== S) return { ok: false, problems: [`size: the artwork is ${art.width} x ${art.height}, the template ${S} x ${S}`] };
  const m = measureCostume(art, t);
  const n = t.islands.length;
  const problems: string[] = [];
  const name = (i: CostumeMeasures['islands'][number]): string => `island ${i.name} (${i.part})`;
  for (const i of m.islands) {
    if (i.unpainted > UNPAINTED_SHARE_MAX) problems.push(`unpainted: ${name(i)} has ${pct(i.unpainted)} of its pixels at the template colour or transparent, more than ${pct(UNPAINTED_SHARE_MAX)}`);
  }
  for (const i of m.islands) {
    if (i.marksOn > MARK_SHARE_MAX && i.marksOn - i.marksOff > MARK_EXCESS) {
      problems.push(`marks: ${name(i)} still shows its lettering or arrow: ${pct(i.marksOn)} of their pixels are dark against ${pct(i.marksOff)} beside them (more than ${pct(MARK_SHARE_MAX)}, and more than ${pct(MARK_EXCESS)} above beside); paint over them`);
    }
  }
  if (m.guideShare > GUIDE_SHARE_MAX) problems.push(`guide: ${pct(m.guideShare)} of the pixels are the guide colour, more than ${pct(GUIDE_SHARE_MAX)}; paint over the seam guides`);
  if (m.groundShare < GROUND_SHARE_MIN) {
    problems.push(`off-layout: only ${pct(m.groundShare)} of the pixels more than ${BLEED_MARGIN} px from every island are the white ground, at least ${pct(GROUND_SHARE_MIN)} must be; the paint does not keep to the islands`);
  }
  if (m.islandsLikeGround / n > ISLANDS_LIKE_GROUND_MAX) {
    problems.push(`off-layout: ${m.islandsLikeGround} of ${n} islands are painted in the ground's own colour (${m.ground.join(', ')}), more than ${pct(ISLANDS_LIKE_GROUND_MAX)}; the artwork cannot be told from its ground`);
  }
  for (const i of m.islands) {
    if (i.ring > RING_PAINT_SHARE_MAX) problems.push(`off-layout: ${name(i)} has paint more than ${BLEED_MARGIN} px beyond its edge along ${pct(i.ring)} of its outline, more than ${pct(RING_PAINT_SHARE_MAX)}`);
  }
  if (m.edges >= EDGE_MIN && m.gapEdgeShare > GAP_EDGE_SHARE_MAX) {
    problems.push(`off-layout: ${pct(m.gapEdgeShare)} of the artwork's strong edges lie more than ${BLEED_MARGIN} px from every island, more than ${pct(GAP_EDGE_SHARE_MAX)}`);
  }
  for (const i of m.islands) {
    if (i.short <= SHORT_SHARE_MAX) continue;
    if (i.groundPiece > GROUND_PIECE_SHARE) problems.push(`short: ${name(i)} is painted flat in the ground's own colour (${m.ground.join(', ')}) over ${pct(i.groundPiece)} of it: it cannot be told from the unpainted ground; give it some tone, weave or shading, or a colour the ground is not`);
    else problems.push(`short: ${name(i)} has unpainted ground reaching more than ${HEAL_DEPTH} px inside its edge along ${pct(i.short)} of its outline, more than ${pct(SHORT_SHARE_MAX)}; paint it to its edge`);
  }
  return { ok: problems.length === 0, problems };
}

/**
 * The texture the cook encodes: the island pixels as painted, except unpainted ground reaching in from the edge up to
 * `HEAL_DEPTH` deep, and every other pixel the colour of the nearest painted island pixel, opaque.
 */
export function padIslands(art: RawImage, t: CostumeTemplate): RawImage {
  const S = t.size;
  if (art.width !== S || art.height !== S) throw new Error(`padIslands: the artwork is ${art.width} x ${art.height}, the template ${S} x ${S}`);
  const healed = shortfall(art, t, groundOf(art, t), HEAL_DEPTH);
  const out = new Uint8Array(art.rgba.length);
  // Breadth first from the painted island pixels: each pixel copies the pixel it was reached from, so it holds the nearest painted colour.
  const done = new Uint8Array(S * S);
  const queue = new Int32Array(S * S);
  let head = 0, tail = 0;
  for (let i = 0; i < t.labels.length; i++) {
    if (t.labels[i] < 0 || healed[i]) continue;
    out.set(art.rgba.subarray(i * 4, i * 4 + 4), i * 4);
    done[i] = 1;
    queue[tail++] = i;
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % S, y = (i - x) / S;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((dx === 0 && dy === 0) || nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
        const j = ny * S + nx;
        if (done[j]) continue;
        done[j] = 1;
        out.set(out.subarray(i * 4, i * 4 + 3), j * 4);
        out[j * 4 + 3] = 255;
        queue[tail++] = j;
      }
    }
  }
  return { width: S, height: S, rgba: out };
}
