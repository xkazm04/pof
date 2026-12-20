/**
 * The costume validator and the island padding (phase 3, Task 11 ruling 9 and fix round 1): the gate between an image
 * model's painting and the cooked world. A costume is a texture painted over a paintable template (paintTemplate.ts);
 * an image model's output is not pixel-exact: its white ground is off-white with noise and a cast, its edges are
 * anti-aliased over 1 to 3 px, its pieces come out a few pixels larger or smaller, and its brushwork has strong edges.
 * The rules accept that and refuse artwork that misses the template. Each problem starts with its rule's name:
 *
 * - `size`: not the template's size (nothing else is checked then).
 * - `unpainted`: an island with more than `UNPAINTED_SHARE_MAX` of its pixels still at its flat template colour or
 *   transparent.
 * - `marks`: an island whose lettering and arrow (the template's own marks, `CostumeTemplate.marks`) are still there:
 *   more than `MARK_SHARE_MAX` of those very pixels at least `MARK_CONTRAST` darker than the mean of the island's
 *   non-mark pixels within `MARK_RING` of each. Judged by the marks' own shape against their immediate surroundings,
 *   so a dark stripe that happens to cross where a label was, a dark emblem under it, or a piece painted as dark as the
 *   ink, is not refused.
 * - `guide`: more than `GUIDE_SHARE_MAX` of all pixels the guide magenta.
 * - `off-layout`: the ground (the pixels more than `BLEED_MARGIN` from every island) is not the template's white
 *   ground: fewer than `GROUND_SHARE_MIN` of those pixels within `GROUND_TOLERANCE` of `TEMPLATE_GROUND`; or more than
 *   `ISLANDS_LIKE_GROUND_MAX` of the islands are painted in the ground's own colour (median within
 *   `ISLAND_GROUND_TOLERANCE` of the ground's median); or an island's paint reaches past the bleed margin along more
 *   than `RING_PAINT_SHARE_MAX` of its ring; or more than `GAP_EDGE_SHARE_MAX` of the strong edges lie past it.
 * - `short`: an island whose paint stops more than `HEAL_DEPTH` px inside its edge along more than `SHORT_SHARE_MAX` of
 *   its outline (ground-coloured pixels reached from the edge, `HEAL_DEPTH` + 1 to + 2 px deep).
 *
 * `padIslands` gives the texture the cook encodes: island pixels as painted, except ground-coloured pixels that reach in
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
 * A mark pixel is left when it is at least this much darker (luminance) than its immediate surroundings: the
 * template's ink (25) on any piece lighter than about 65 (a brown apron is about 90, grey trousers about 100). On a
 * piece about as dark as the ink (the boots, about 45) lettering cannot be seen and is not judged; ink an image model
 * blurred to about 50 is still caught on every piece lighter than about 90.
 */
export const MARK_CONTRAST = 40;
/**
 * More than this share of an island's mark pixels left: the lettering or arrow is still legible. A stripe or a dark
 * detail that crosses where a label was covers a part of its strokes, not a third of them.
 */
export const MARK_SHARE_MAX = 0.35;
/** A mark pixel's surroundings: the island's non-mark pixels within this (chessboard). */
const MARK_RING = 2;
/**
 * Ground-coloured pixels reaching in from an island's edge up to this deep are paint that fell short (an image model's
 * pieces come out up to about 6 px smaller, anti-aliased by 1 more): the padding fills them from the island. A white
 * trim narrower than this along an edge is lost the same way.
 */
export const HEAL_DEPTH = 7;
/** Ground reaching deeper than `HEAL_DEPTH` along more than this share of an island's outline: the piece was not painted to its edge. */
export const SHORT_SHARE_MAX = 0.25;

export interface CostumeTemplate {
  size: number;
  /** Per pixel its island's index, or -1. */
  labels: Int32Array;
  /** Per pixel outside the islands the chessboard distance to the nearest island pixel, and that island (0 and its own inside). */
  distance: Uint16Array;
  nearest: Int32Array;
  /** Per island pixel the chessboard distance to the nearest pixel outside its island (1 on its edge); 0 outside. */
  depth: Uint16Array;
  /** The template's lettering and arrows (1). */
  marks: Uint8Array;
  islands: { name: string; part: string; colour: [number, number, number]; pixels: number; marks: number }[];
}

export interface CostumeVerdict {
  ok: boolean;
  problems: string[];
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
  const pixels = asset.islands.map(() => 0), markCount = asset.islands.map(() => 0);
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] < 0) continue;
    pixels[labels[i]]++;
    if (marks[i]) markCount[labels[i]]++;
  }
  return {
    size: S, labels, distance, nearest, depth, marks,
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

/**
 * The ground-coloured island pixels reached from an island's edge through ground-coloured pixels of the same island,
 * at most `limit` deep: paint that fell short of the edge.
 */
function shortfall(art: RawImage, t: CostumeTemplate, ground: readonly number[], limit: number): Uint8Array {
  const S = t.size;
  const reached = new Uint8Array(S * S);
  const queue = new Int32Array(S * S);
  let head = 0, tail = 0;
  for (let i = 0; i < t.labels.length; i++) {
    if (t.labels[i] >= 0 && t.depth[i] === 1 && !far(art.rgba, i * 4, ground, GROUND_TOLERANCE)) { reached[i] = 1; queue[tail++] = i; }
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % S, y = (i - x) / S;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
      const j = ny * S + nx;
      if (reached[j] || t.labels[j] !== t.labels[i] || t.depth[j] > limit || far(art.rgba, j * 4, ground, GROUND_TOLERANCE)) continue;
      reached[j] = 1;
      queue[tail++] = j;
    }
  }
  return reached;
}

export function validateCostume(art: RawImage, t: CostumeTemplate): CostumeVerdict {
  const S = t.size;
  if (art.width !== S || art.height !== S) return { ok: false, problems: [`size: the artwork is ${art.width} x ${art.height}, the template ${S} x ${S}`] };
  const px = art.rgba;
  const problems: string[] = [];
  const n = t.islands.length;

  /* -- unpainted */
  const flat = new Array<number>(n).fill(0);
  for (let i = 0; i < t.labels.length; i++) {
    const k = t.labels[i];
    if (k < 0) continue;
    const o = i * 4;
    if (px[o + 3] < 128 || !far(px, o, t.islands[k].colour, UNPAINTED_TOLERANCE)) flat[k]++;
  }
  t.islands.forEach((isl, k) => {
    const share = isl.pixels === 0 ? 0 : flat[k] / isl.pixels;
    if (share > UNPAINTED_SHARE_MAX) problems.push(`unpainted: island ${isl.name} (${isl.part}) has ${pct(share)} of its pixels at the template colour or transparent, more than ${pct(UNPAINTED_SHARE_MAX)}`);
  });

  /* -- marks: the lettering and arrows, judged by their own pixels against their surroundings */
  const left = new Array<number>(n).fill(0);
  for (let i = 0; i < t.marks.length; i++) {
    if (!t.marks[i]) continue;
    const k = t.labels[i];
    const x = i % S, y = (i - x) / S;
    let sum = 0, count = 0;
    for (let dy = -MARK_RING; dy <= MARK_RING; dy++) for (let dx = -MARK_RING; dx <= MARK_RING; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
      const j = ny * S + nx;
      if (t.marks[j] || t.labels[j] !== k) continue;
      sum += lum(px, j * 4);
      count++;
    }
    if (count > 0 && lum(px, i * 4) <= sum / count - MARK_CONTRAST) left[k]++;
  }
  t.islands.forEach((isl, k) => {
    const share = isl.marks === 0 ? 0 : left[k] / isl.marks;
    if (share > MARK_SHARE_MAX) problems.push(`marks: island ${isl.name} (${isl.part}) still shows its lettering or arrow: ${pct(share)} of their pixels are ink-dark against their surroundings, more than ${pct(MARK_SHARE_MAX)}; paint over them`);
  });

  /* -- guide */
  let guide = 0;
  for (let o = 0; o < px.length; o += 4) if (!far(px, o, GUIDE_COLOUR, GUIDE_TOLERANCE)) guide++;
  if (guide / (S * S) > GUIDE_SHARE_MAX) problems.push(`guide: ${guide} pixels (${pct(guide / (S * S))}) are the guide colour, more than ${pct(GUIDE_SHARE_MAX)}; paint over the seam guides`);

  /* -- off-layout: the ground */
  const ground = groundOf(art, t);
  let beyond = 0, white = 0;
  for (let i = 0; i < t.distance.length; i++) {
    if (t.labels[i] >= 0 || t.distance[i] <= BLEED_MARGIN) continue;
    beyond++;
    if (!far(px, i * 4, TEMPLATE_GROUND, GROUND_TOLERANCE)) white++;
  }
  if (beyond > 0 && white / beyond < GROUND_SHARE_MIN) {
    problems.push(`off-layout: only ${pct(white / beyond)} of the pixels more than ${BLEED_MARGIN} px from every island are the white ground, at least ${pct(GROUND_SHARE_MIN)} must be; the paint does not keep to the islands`);
  }
  const islandMedian = t.islands.map(() => [[], [], []] as number[][]);
  for (let i = 0; i < t.labels.length; i++) {
    const k = t.labels[i];
    if (k < 0 || t.depth[i] <= 2) continue;
    for (let c = 0; c < 3; c++) islandMedian[k][c].push(px[i * 4 + c]);
  }
  const likeGround = islandMedian.filter((m) => m[0].length > 0 && m.every((ch, c) => Math.abs(median(ch) - ground[c]) <= ISLAND_GROUND_TOLERANCE)).length;
  if (likeGround / n > ISLANDS_LIKE_GROUND_MAX) {
    problems.push(`off-layout: ${likeGround} of ${n} islands are painted in the ground's own colour (${ground.join(', ')}), more than ${pct(ISLANDS_LIKE_GROUND_MAX)}; the artwork cannot be told from its ground`);
  }

  /* -- off-layout: the rings */
  const ring = new Array<number>(n).fill(0), ringPainted = new Array<number>(n).fill(0);
  for (let i = 0; i < t.distance.length; i++) {
    const d = t.distance[i];
    if (t.labels[i] >= 0 || d <= BLEED_MARGIN || d > BLEED_MARGIN + RING_WIDTH) continue;
    const k = t.nearest[i];
    ring[k]++;
    if (far(px, i * 4, ground, GROUND_TOLERANCE)) ringPainted[k]++;
  }
  t.islands.forEach((isl, k) => {
    const share = ring[k] === 0 ? 0 : ringPainted[k] / ring[k];
    if (share > RING_PAINT_SHARE_MAX) problems.push(`off-layout: island ${isl.name} (${isl.part}) has paint more than ${BLEED_MARGIN} px beyond its edge along ${pct(share)} of its outline, more than ${pct(RING_PAINT_SHARE_MAX)}`);
  });

  /* -- off-layout: strong edges between the islands */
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
  if (edges >= EDGE_MIN && gapEdges / edges > GAP_EDGE_SHARE_MAX) {
    problems.push(`off-layout: ${pct(gapEdges / edges)} of the artwork's strong edges lie more than ${BLEED_MARGIN} px from every island, more than ${pct(GAP_EDGE_SHARE_MAX)}`);
  }

  /* -- short: ground reaching in from the edge past what the padding heals */
  const reached = shortfall(art, t, ground, HEAL_DEPTH + 2);
  const band = new Array<number>(n).fill(0), bandShort = new Array<number>(n).fill(0);
  for (let i = 0; i < t.labels.length; i++) {
    const k = t.labels[i];
    if (k < 0 || t.depth[i] <= HEAL_DEPTH || t.depth[i] > HEAL_DEPTH + 2) continue;
    band[k]++;
    if (reached[i]) bandShort[k]++;
  }
  t.islands.forEach((isl, k) => {
    const share = band[k] === 0 ? 0 : bandShort[k] / band[k];
    if (share > SHORT_SHARE_MAX) problems.push(`short: island ${isl.name} (${isl.part}) has its paint stop more than ${HEAL_DEPTH} px inside its edge along ${pct(share)} of its outline, more than ${pct(SHORT_SHARE_MAX)}; paint it to its edge`);
  });
  return { ok: problems.length === 0, problems };
}

/**
 * The texture the cook encodes: the island pixels as painted, except ground-coloured pixels reaching in from the edge up
 * to `HEAL_DEPTH` deep, and every other pixel the colour of the nearest painted island pixel, opaque.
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
