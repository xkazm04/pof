/**
 * The costume validator and the island padding (phase 3, Task 11 ruling 9). A costume is a painted texture laid out on
 * a paintable template (paintTemplate.ts); artwork from an image model will not align to the pixel, so the rules
 * accept paint that bleeds up to `BLEED_MARGIN` pixels over an island's edge and judge everything beyond it.
 *
 * `validateCostume` answers pass, or a list of named problems (each starts with its rule's name):
 * - `size`: the artwork is not the template's size (nothing else is checked then);
 * - `unpainted`: an island with more than `UNPAINTED_SHARE_MAX` of its pixels still at the template's flat island
 *   colour (within `UNPAINTED_TOLERANCE` on every channel) or transparent (alpha below 128);
 * - `guide`: more than `GUIDE_SHARE_MAX` of all pixels within `GUIDE_TOLERANCE` of the guide colour;
 * - `off-layout`: an island whose paint reaches beyond the bleed margin along more than `RING_PAINT_SHARE_MAX` of its
 *   outline (its ring: the pixels nearest it, `BLEED_MARGIN` to `BLEED_MARGIN + RING_WIDTH` away, painted where they
 *   differ from the ground by more than `GROUND_TOLERANCE`; the ground is the per-channel median of the pixels beyond
 *   the bleed margin), or the whole artwork when more than `GAP_EDGE_SHARE_MAX` of its strong edges (a luminance step
 *   above `EDGE_STRENGTH` across two pixels) lie beyond the bleed margin.
 *
 * `padIslands` gives the texture the cook encodes: island pixels as painted, every other pixel the colour of the
 * nearest island pixel, so texture filtering at a seam and in the smaller mips never samples the ground.
 */
import { islandColour, islandDistance, islandLabels, GUIDE_COLOUR, type PaintAsset } from './paintTemplate.ts';
import type { RawImage } from './texture.ts';

/** Pixels paint may bleed over an island's edge: what an image model's misalignment at 1024 px comes to. */
export const BLEED_MARGIN = 8;
/** The ring around an island the off-layout rule looks at, beyond the bleed margin. */
export const RING_WIDTH = 8;
/** A small share of an island may keep the template colour (lettering a painter worked around, a stray patch). */
export const UNPAINTED_SHARE_MAX = 0.1;
/** Within this on every channel a pixel is still the template's island colour (PNG round trips and dithering stay inside it). */
export const UNPAINTED_TOLERANCE = 12;
/** About 1,000 pixels at 1024 px: a few stray pixels pass, a seam guide (tens of thousands of pixels) does not. */
export const GUIDE_SHARE_MAX = 0.001;
/** Within this on every channel a pixel counts as the guide magenta. */
export const GUIDE_TOLERANCE = 60;
/** A ring painted along more than this share of an island's outline: the paint was laid off the island, not bled. */
export const RING_PAINT_SHARE_MAX = 0.25;
/** A ring pixel this far (largest channel difference) from the ground is painted. */
export const GROUND_TOLERANCE = 40;
/** A luminance step (0..255, across two pixels) above this is a strong edge: drawn detail, not noise or texture. */
export const EDGE_STRENGTH = 60;
/** More than this share of the strong edges beyond the bleed margin: the drawing lies between the islands. */
export const GAP_EDGE_SHARE_MAX = 0.15;
/** Fewer strong edges than this in all: too little drawing to judge where it lies. */
export const EDGE_MIN = 200;

export interface CostumeTemplate {
  size: number;
  /** Per pixel its island's index, or -1. */
  labels: Int32Array;
  /** Per pixel the chessboard distance to the nearest island pixel (0 inside), and that island. */
  distance: Uint16Array;
  nearest: Int32Array;
  islands: { name: string; part: string; colour: [number, number, number]; pixels: number }[];
}

export interface CostumeVerdict {
  ok: boolean;
  problems: string[];
}

export function costumeTemplate(asset: PaintAsset): CostumeTemplate {
  const { labels } = islandLabels(asset);
  const { distance, nearest } = islandDistance(labels, asset.size);
  const pixels = asset.islands.map(() => 0);
  for (const l of labels) if (l >= 0) pixels[l]++;
  return { size: asset.size, labels, distance, nearest, islands: asset.islands.map((i, k) => ({ name: i.name, part: i.part, colour: islandColour(k), pixels: pixels[k] })) };
}

const pct = (v: number): string => `${(v * 100).toFixed(1)} %`;

export function validateCostume(art: RawImage, t: CostumeTemplate): CostumeVerdict {
  const S = t.size;
  if (art.width !== S || art.height !== S) return { ok: false, problems: [`size: the artwork is ${art.width} x ${art.height}, the template ${S} x ${S}`] };
  const px = art.rgba;
  const problems: string[] = [];

  /* -- unpainted */
  const flat = t.islands.map(() => 0);
  for (let i = 0; i < t.labels.length; i++) {
    const k = t.labels[i];
    if (k < 0) continue;
    const c = t.islands[k].colour;
    const o = i * 4;
    if (px[o + 3] < 128 || (Math.abs(px[o] - c[0]) <= UNPAINTED_TOLERANCE && Math.abs(px[o + 1] - c[1]) <= UNPAINTED_TOLERANCE && Math.abs(px[o + 2] - c[2]) <= UNPAINTED_TOLERANCE)) flat[k]++;
  }
  t.islands.forEach((isl, k) => {
    const share = isl.pixels === 0 ? 0 : flat[k] / isl.pixels;
    if (share > UNPAINTED_SHARE_MAX) problems.push(`unpainted: island ${isl.name} (${isl.part}) has ${pct(share)} of its pixels at the template colour or transparent, more than ${pct(UNPAINTED_SHARE_MAX)}`);
  });

  /* -- guide */
  let guide = 0;
  for (let o = 0; o < px.length; o += 4) {
    if (Math.abs(px[o] - GUIDE_COLOUR[0]) <= GUIDE_TOLERANCE && Math.abs(px[o + 1] - GUIDE_COLOUR[1]) <= GUIDE_TOLERANCE && Math.abs(px[o + 2] - GUIDE_COLOUR[2]) <= GUIDE_TOLERANCE) guide++;
  }
  if (guide / (S * S) > GUIDE_SHARE_MAX) problems.push(`guide: ${guide} pixels (${pct(guide / (S * S))}) are the guide colour, more than ${pct(GUIDE_SHARE_MAX)}; paint over the seam guides`);

  /* -- off-layout: the rings */
  const beyond: number[][] = [[], [], []];
  for (let i = 0; i < t.distance.length; i++) {
    if (t.distance[i] <= BLEED_MARGIN) continue;
    for (let c = 0; c < 3; c++) beyond[c].push(px[i * 4 + c]);
  }
  const median = (a: number[]): number => {
    if (a.length === 0) return 255;
    const s = Float64Array.from(a).sort();
    return s[Math.floor(s.length / 2)];
  };
  const ground = beyond.map(median);
  const ring = t.islands.map(() => 0);
  const ringPainted = t.islands.map(() => 0);
  for (let i = 0; i < t.distance.length; i++) {
    const d = t.distance[i];
    if (d <= BLEED_MARGIN || d > BLEED_MARGIN + RING_WIDTH) continue;
    const k = t.nearest[i];
    ring[k]++;
    const o = i * 4;
    if (Math.max(Math.abs(px[o] - ground[0]), Math.abs(px[o + 1] - ground[1]), Math.abs(px[o + 2] - ground[2])) > GROUND_TOLERANCE) ringPainted[k]++;
  }
  t.islands.forEach((isl, k) => {
    const share = ring[k] === 0 ? 0 : ringPainted[k] / ring[k];
    if (share > RING_PAINT_SHARE_MAX) problems.push(`off-layout: island ${isl.name} (${isl.part}) has paint more than ${BLEED_MARGIN} px beyond its edge along ${pct(share)} of its outline, more than ${pct(RING_PAINT_SHARE_MAX)}`);
  });

  /* -- off-layout: strong edges between the islands */
  const lum = new Float32Array(S * S);
  for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2];
  let edges = 0, gapEdges = 0;
  for (let y = 1; y < S - 1; y++) {
    for (let x = 1; x < S - 1; x++) {
      const i = y * S + x;
      const g = Math.max(Math.abs(lum[i + 1] - lum[i - 1]), Math.abs(lum[i + S] - lum[i - S]));
      if (g <= EDGE_STRENGTH) continue;
      edges++;
      if (t.distance[i] > BLEED_MARGIN) gapEdges++;
    }
  }
  if (edges >= EDGE_MIN && gapEdges / edges > GAP_EDGE_SHARE_MAX) {
    problems.push(`off-layout: ${pct(gapEdges / edges)} of the artwork's strong edges lie more than ${BLEED_MARGIN} px from every island, more than ${pct(GAP_EDGE_SHARE_MAX)}`);
  }
  return { ok: problems.length === 0, problems };
}

/** The artwork with its islands as painted and every other pixel taken from the nearest island pixel, opaque. */
export function padIslands(art: RawImage, t: CostumeTemplate): RawImage {
  const S = t.size;
  if (art.width !== S || art.height !== S) throw new Error(`padIslands: the artwork is ${art.width} x ${art.height}, the template ${S} x ${S}`);
  const out = new Uint8Array(art.rgba.length);
  // Breadth first from the island pixels: each pixel copies the pixel it was reached from, so it holds the nearest island colour.
  const done = new Uint8Array(S * S);
  const queue = new Int32Array(S * S);
  let head = 0, tail = 0;
  for (let i = 0; i < t.labels.length; i++) {
    if (t.labels[i] < 0) continue;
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
