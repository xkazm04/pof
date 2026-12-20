/**
 * Synthetic costume artwork for the validator's tests (Task 11 fix round 1), built from the placeholder painted onto the
 * mannequin's islands with the distortions an image model's output shows, or the mistakes it makes.
 */
import type { CostumeTemplate, RawImage } from '@pof-std/engine-cook';

const S = 1024;
const copy = (img: RawImage): RawImage => ({ width: img.width, height: img.height, rgba: img.rgba.slice() });
const rng = (seed: number): (() => number) => {
  let s = seed >>> 0;
  return () => (s = (s * 1103515245 + 12345) >>> 0) / 4294967296;
};
const isGround = (rgba: Uint8Array, o: number): boolean => rgba[o] === 255 && rgba[o + 1] === 255 && rgba[o + 2] === 255;

/** A 3 x 3 box blur: anti-aliased edges, about a pixel each way. */
export function blur(img: RawImage): RawImage {
  const out = copy(img);
  for (let y = 1; y < S - 1; y++) {
    for (let x = 1; x < S - 1; x++) {
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += img.rgba[((y + dy) * S + x + dx) * 4 + c];
        out.rgba[(y * S + x) * 4 + c] = Math.round(s / 9);
      }
    }
  }
  return out;
}

/**
 * What an image model plausibly returns for a good job: even islands grown by `by` px into the gap, odd islands shrunk by
 * `by` px (their edge band left as ground), brushwork strokes with strong edges inside every island, the ground 245..255
 * with a warm cast and noise, and every edge anti-aliased.
 */
export function modelLike(base: RawImage, t: CostumeTemplate, by = 4): RawImage {
  const img = copy(base);
  const r = rng(7);
  // Each island's interior colour: its deepest pixel's.
  const deepest = new Int32Array(t.islands.length).fill(-1);
  for (let i = 0; i < S * S; i++) {
    const k = t.labels[i];
    if (k >= 0 && (deepest[k] < 0 || t.depth[i] > t.depth[deepest[k]])) deepest[k] = i;
  }
  for (let i = 0; i < S * S; i++) {
    const k = t.labels[i];
    if (k < 0 && t.distance[i] <= by && t.nearest[i] % 2 === 0) img.rgba.set(base.rgba.subarray(deepest[t.nearest[i]] * 4, deepest[t.nearest[i]] * 4 + 4), i * 4);
    if (k >= 0 && k % 2 === 1 && t.depth[i] <= by) img.rgba.set([255, 255, 255, 255], i * 4);
  }
  // Brushwork: short dark and light strokes inside the islands, away from their edges.
  for (let n = 0; n < 4000; n++) {
    const x = 4 + Math.floor(r() * (S - 12)), y = 4 + Math.floor(r() * (S - 8));
    const i = y * S + x;
    if (t.labels[i] < 0 || t.depth[i] < 8) continue;
    const d = r() < 0.5 ? 0.55 : 1.25;
    for (let k = 0; k < 6; k++) {
      const o = (i + k) * 4;
      if (t.labels[i + k] !== t.labels[i]) break;
      for (let c = 0; c < 3; c++) img.rgba[o + c] = Math.min(255, Math.round(img.rgba[o + c] * d));
    }
  }
  for (let i = 0; i < S * S; i++) {
    const o = i * 4;
    if (!isGround(img.rgba, o)) continue;
    const v = 245 + Math.floor(r() * 11);
    img.rgba.set([v, v - 2, v - 7, 255], o);
  }
  return blur(img);
}

/** The artwork moved by (dx, dy) px, ground where nothing moved in. */
export function shifted(img: RawImage, dx: number, dy: number): RawImage {
  const out = copy(img);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const sx = x - dx, sy = y - dy;
      const o = (y * S + x) * 4;
      if (sx < 0 || sy < 0 || sx >= S || sy >= S) out.rgba.set([250, 248, 243, 255], o);
      else out.rgba.set(img.rgba.subarray((sy * S + sx) * 4, (sy * S + sx) * 4 + 4), o);
    }
  }
  return out;
}

/** The artwork turned half a turn: every piece in another place. */
export function rotated(img: RawImage): RawImage {
  const out = copy(img);
  for (let i = 0; i < S * S; i++) out.rgba.set(img.rgba.subarray((S * S - 1 - i) * 4, (S * S - i) * 4), i * 4);
  return out;
}

/** Each piece's paint spread `by` px into the gaps, so neighbouring pieces run together. */
export function merged(img: RawImage, t: CostumeTemplate, by: number): RawImage {
  const out = copy(img);
  for (let i = 0; i < S * S; i++) {
    if (t.labels[i] >= 0 || t.distance[i] > by) continue;
    // The colour of the nearest island's first painted row: walk toward it along the distance field.
    let j = i;
    while (t.labels[j] < 0) {
      const x = j % S, y = (j - x) / S;
      let best = j;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const q = (y + dy) * S + x + dx;
        if (q >= 0 && q < S * S && t.distance[q] < t.distance[best]) best = q;
      }
      if (best === j) break;
      j = best;
    }
    out.rgba.set(img.rgba.subarray(j * 4, j * 4 + 4), i * 4);
  }
  return out;
}

/** The whole canvas painted with no regard for the layout: one colour, a smooth wash, or a detailed weave. */
export function fullCanvas(kind: 'uniform' | 'wash' | 'detailed'): RawImage {
  const rgba = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const c = kind === 'uniform' ? [158, 128, 96]
        : kind === 'wash' ? [150 + Math.round(40 * Math.sin(x / 300)), 120 + Math.round(30 * Math.cos(y / 250)), 90 + Math.round(20 * Math.sin((x + y) / 400))]
          : (x >> 3) % 2 === (y >> 3) % 2 ? [190, 160, 120] : [90, 70, 50];
      rgba.set([...c, 255], (y * S + x) * 4);
    }
  }
  return { width: S, height: S, rgba };
}

/** The template's lettering and arrows left on the artwork in the template's ink. */
export function lettered(img: RawImage, t: CostumeTemplate): RawImage {
  const out = copy(img);
  for (let i = 0; i < S * S; i++) if (t.marks[i]) out.rgba.set([25, 25, 25, 255], i * 4);
  return out;
}

/**
 * Weave and shading on the given islands: a 2 px checker of +-`amp` and a top-to-bottom darkening of up to 12, as pale
 * cloth painted by an image model shows (never flat, unlike the ground it leaves).
 */
export function woven(img: RawImage, t: CostumeTemplate, islands: ReadonlySet<number>, amp = 8): RawImage {
  const out = copy(img);
  for (let i = 0; i < S * S; i++) {
    const k = t.labels[i];
    if (k < 0 || !islands.has(k)) continue;
    const x = i % S, y = (i - x) / S;
    const d = (((x >> 1) + (y >> 1)) % 2 === 0 ? amp : -amp) - 12 * ((y % 256) / 256);
    for (let c = 0; c < 3; c++) out.rgba[i * 4 + c] = Math.max(0, Math.min(255, Math.round(img.rgba[i * 4 + c] + d)));
  }
  return out;
}
