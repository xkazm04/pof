/* The picture. One timeline, T = 0..360, six chapters. pose(T) describes everything on the table at that instant,
   so scrolling back plays it backwards. The table is one long place: the crate and its plan, the canvas of modules,
   the test boards, the game, the harbour, home. A cable runs from each to the next.
   Lifted from the Crate prototype's scenes.js (window.Crate). The only structural change: the module-level state
   (S, the camera keys, the cable cache, the phone fits) is created per page instance by createScenes(), so a remount
   (React StrictMode, client navigation) starts clean instead of re-processing the keys twice. */
import { M, TINT } from './engine';
import type { Cable, CrateState, Frame, Room, Sprite, SpriteOpts } from './types';

export const cl = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v), lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const P = (t: number, a: number, b: number): number => cl((t - a) / (b - a));
export const io = (t: number): number => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const out = (t: number) => 1 - Math.pow(1 - t, 3);
const back = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.5 * Math.pow(t - 1, 3) + 1.5 * Math.pow(t - 1, 2));
const fall = (t: number) => (t < .72 ? Math.pow(t / .72, 2.3) : 1 - Math.sin((t - .72) / .28 * Math.PI) * .075);
const bump = (t: number, a: number, b: number) => Math.sin(P(t, a, b) * Math.PI);
const PI = Math.PI;
export const END = 360;
export const BASE: Record<string, number> = { plan: 0, canvas: 17, arena: 36, game: 56, home: 78 };

export type PickKind = 'hero' | 'art' | 'aud';
export interface Hit { x: number; y: number; z: number; r: number; kind: PickKind | 'mod' | 'hop'; i: number }
/** A pinned label's anchor: world x, y, z, and whether it sits over the thing (no balloon offset). */
export type Pin = [number, number, number, number | undefined];

export interface CrateS {
  T: number; target: number; intro: number; introOn: boolean; time: number;
  sel: Record<PickKind, number>; sw: Record<PickKind, number[]>; picked: Partial<Record<PickKind, boolean>>;
  hov: Record<string, number>; hovId: string | null; hop: number; tap: number; hx: number; hxT: number | null;
  mx: number; my: number; px: number; py: number; calm: boolean; small: boolean; tall: boolean;
  /** How much of the ambient motion plays (the fidelity tier): 1 all of it, 0 none. Scroll-driven motion is not ambient. */
  ambient: number;
  pins: Record<string, Pin>; hits: Hit[]; ppx: number;
  adv: Record<string, number>; capH: Record<string, number>; ratio: Record<string, number>;
  shipAsp?: number; full?: boolean; beat?: number; touch?: boolean;
}

export interface Need { t: number; names?: string[]; art?: [string, number][] }
export const STAGE0 = 159.5, STAGE = 7, stageT = (i: number): number => STAGE0 + STAGE * i;
export const NEEDS: Need[] = [
  { t: 144, names: ['LORE', 'CONCEPT', '2D ART', '3D MODEL', 'ANIMATION', 'VOICE'] },
  { t: 205, names: ['IDEA', 'RARITY', 'VALUE', 'MATERIAL', 'ICON', 'TEST'], art: [['page', .8], ['star', .8], ['chest', 1.05], ['gear', .85], ['sword', 1.6], ['seal', .95]] },
  { t: 215, names: ['IDEA', 'STEPS', 'PEOPLE', 'REWARD', 'JOURNAL', 'TEST'], art: [['page', .8], ['map', 1.15], ['owl', 1.35], ['chest', 1.05], ['book', 1], ['seal', .95]] },
  { t: 225, names: ['IDEA', 'BRANCHES', 'OUTCOMES', 'SKILL CHECK', 'VOICE', 'CAMERA'], art: [['page', .8], ['post', 1.3], ['fox', 1.4], ['die', .8], ['mic', 1.45], ['lighthouse', 1.35]] },
  { t: 999 },
];

/* ---------- camera: T, place, eye, look-at, lens, shift ---------- */
type KeyRow = [number, string, ...number[]];
const O3 = [0, 13.9, 11.0, 0, 0, -.15, 36, .335, .0], O3T = [0, 19.4, 13.0, 0, 0, -.55, 44, 0, .41];
const KEYS_SRC: Record<'wide' | 'tall', KeyRow[]> = {
  wide: [
    [0, 'plan', 0, 1.05, 7.5, 0, .74, 0, 33, 0, .07], [5, 'plan', 0, 1.15, 7.2, 0, .74, 0, 33, 0, .07],
    [13, 'plan', -1.7, 2.5, 6.5, 0, 1.12, 0, 36, .31, -.03], [20, 'plan', -1.2, 2.3, 6.4, 0, 1.12, 0, 36, .31, -.03],
    [25, 'plan', -.7, 1.75, 6.5, .15, 1.0, .7, 36, .29, -.01], [46, 'plan', .25, 1.65, 6.3, .15, 1.0, .7, 36, .29, -.01],
    [57, 'plan', 0, 7.3, 5.2, 0, 0, .02, 38, -.32, .03], [65, 'plan', 0, 6.9, 4.9, 0, 0, 0, 38, -.32, .03],
    [71, 'plan', -.1, 2.55, 2.35, 0, .42, -1.45, 37, -.31, .02], [79, 'plan', .1, 2.35, 2.15, 0, .42, -1.45, 37, -.31, .02],
    [85, 'plan', 0, 4.0, 2.4, 0, 0, .02, 37, -.3, .02], [93, 'plan', 0, 3.8, 2.5, 0, .05, .04, 37, -.3, .02],
    [99.5, 'plan', -1.75, 2.3, 4.0, -1.6, .46, 0, 36, -.31, .02], [107.5, 'plan', -1.5, 2.2, 3.85, -1.6, .46, 0, 36, -.31, .02],
    [114, 'plan', 1.4, 2.3, 4.0, 1.6, .52, 0, 36, -.31, .02], [121.5, 'plan', 1.75, 2.2, 3.85, 1.6, .52, 0, 36, -.31, .02],
    [128, 'plan', 2.6, 2.3, 4.0, 2.75, .52, 0, 36, -.31, .02], [135.5, 'plan', 2.95, 2.25, 3.85, 2.75, .52, 0, 36, -.31, .02],
    [141.5, 'canvas', -9.6, 2.5, 4.5, -8.9, .35, .2, 38, 0, .0],
    [148, 'canvas', ...O3], [154, 'canvas', ...O3],
  ],
  tall: [
    [0, 'plan', 0, 2.5, 8.9, 0, 1.95, 0, 42, 0, .15], [4, 'plan', 0, 2.5, 8.8, 0, 1.95, 0, 42, 0, .15],
    [13, 'plan', -1.5, 3.2, 8.9, 0, 1.2, 0, 42, 0, .40], [20, 'plan', -1.0, 2.9, 8.7, 0, 1.2, 0, 42, 0, .40],
    [25, 'plan', -.5, 2.3, 8.0, .15, 1.05, .9, 42, 0, .40], [46, 'plan', .2, 2.2, 7.8, .15, 1.05, .9, 42, 0, .40],
    [57, 'plan', 0, 15.2, 10.4, 0, 0, 0, 44, 0, .41], [65, 'plan', 0, 14.6, 10.0, 0, 0, 0, 44, 0, .41],
    [71, 'plan', 0, 3.9, 4.3, 0, .42, -1.45, 44, 0, .41], [79, 'plan', 0, 3.7, 4.1, 0, .42, -1.45, 44, 0, .41],
    [85, 'plan', 0, 6.2, 3.7, 0, 0, .05, 44, 0, .41], [93, 'plan', 0, 6.0, 3.8, 0, 0, .05, 44, 0, .41],
    [99.5, 'plan', -1.7, 3.5, 5.5, -1.6, .46, 0, 44, 0, .41], [107.5, 'plan', -1.5, 3.4, 5.3, -1.6, .46, 0, 44, 0, .41],
    [114, 'plan', 1.5, 3.5, 5.5, 1.6, .5, 0, 44, 0, .41], [121.5, 'plan', 1.7, 3.4, 5.3, 1.6, .5, 0, 44, 0, .41],
    [128, 'plan', 2.65, 3.4, 5.3, 2.75, .5, 0, 44, 0, .41], [135.5, 'plan', 2.85, 3.3, 5.1, 2.75, .5, 0, 44, 0, .41],
    [141.5, 'canvas', -9, 7, 8, -9, .1, 0, 44, 0, .3],
    [148, 'canvas', ...O3T], [154, 'canvas', ...O3T],
  ],
};

/* ---------- drawings that lie on the plan, and stand up as the game ---------- */
export interface Part { img: string; room: string; flat: number[]; up: number[]; rise: number[]; ink: number[] }
export const PARTS: Part[] = [
  { img: 'castle', room: 'lore', flat: [0, -1.12, .8], up: [.35, -2.9, 4.5], rise: [271, 277], ink: [67, 72, 76] },
  { img: 'lighthouse', room: 'vision', flat: [-2.7, .44, 1.1], up: [-2.75, -1.5, 2.75], rise: [272, 277.5], ink: [60, 62, 66] },
  { img: 'speakers', room: 'sound', flat: [1.6, .40, .95], up: [3.35, -.2, 2.25], rise: [273, 278.5], ink: [110, 115, 119] },
  { img: 'tree', room: 'art', flat: [-1.6, .40, .9], up: [-1.95, .1, 1.6], rise: [274, 279], ink: [96, 101, 105] },
  { img: 'dragon', room: 'systems', flat: [2.7, .36, .46], up: [2.35, -.85, 1.75], rise: [274.6, 279.8], ink: [124, 129, 133] },
  { img: 'window', room: 'ship', flat: [0, 1.72, .78], up: [.3, 1.45, 2.3], rise: [277.5, 283], ink: [268, 272, 276] },
];
export const HEROES = ['skater', 'witch', 'knight'];
const BITS = ['page', 'plane', 'die', 'key', 'note', 'star', 'gear', 'coin', 'flag', 'pad', 'seal', 'raven'];

/* grounds: from, to, when, where the wipe starts */
const WIPES: [number, number, number, number, string, number][] = [[0, 1, 47.5, 57, 'plan', .75], [1, 2, 138.5, 148, 'canvas', 0], [2, 3, 233.5, 242, 'arena', 0], [3, 4, 270, 279.5, 'game', 1], [4, 5, 324, 333, 'home', 1], [5, 6, 346.5, 353, 'home', .75]];

/* monotone cubic through the keys: no stops, no overshoot */
function curve(keys: number[][], T: number): number[] {
  let i = 0; while (i < keys.length - 2 && T > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = cl((T - a[0]) / h), r: number[] = [];
  const slope = (j: number, c: number) => (j < 0 || j > keys.length - 2 ? 0 : (keys[j + 1][c] - keys[j][c]) / (keys[j + 1][0] - keys[j][0]));
  const tan = (j: number, c: number) => { const p = slope(j - 1, c), q = slope(j, c); return p * q <= 0 ? 0 : 2 * p * q / (p + q); };
  for (let c = 1; c < a.length; c++) {
    const m0 = tan(i, c) * h, m1 = tan(i + 1, c) * h, t2 = t * t, t3 = t2 * t;
    r.push((2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * m1);
  }
  return r;
}

interface Ship { in: number; x: number; y: number; z: number; h: number; hw: number; deck: number; r: number; k: number; up: number; cx: number; cy: number; cz: number; cr: number; hook: number; hy: number; fx: number; fy: number }

export type Scenes = ReturnType<typeof createScenes>;

export function createScenes() {
  const S: CrateS = { T: 0, target: 0, intro: .1, introOn: true, time: 0, sel: { hero: 0, art: 0, aud: 0 }, sw: { hero: [1, 0, 0], art: [1, 0, 0], aud: [1, 0] }, picked: {}, hov: {}, hovId: null, hop: 9, tap: 9, hx: 0, hxT: null,
    mx: 0, my: 0, px: 0, py: 0, calm: false, small: false, tall: false, ambient: 1, pins: {}, hits: [], ppx: 1, adv: {}, capH: {}, ratio: {} };

  /* ---------- the canvas: six modules, two rows of three; on a phone three rows of two ---------- */
  const modAt = (i: number): [number, number] => (S.tall ? [BASE.canvas + ((i % 2) - .5) * 3.75, (Math.floor(i / 2) - 1) * 3.2] : [BASE.canvas + ((i % 3) - 1) * 3.85, (Math.floor(i / 3) - .5) * 3.95]);

  const KEYS: Record<'wide' | 'tall', KeyRow[]> = { wide: KEYS_SRC.wide.slice(), tall: KEYS_SRC.tall.slice() };
  let CAM: Record<'wide' | 'tall', number[][]> = { wide: [], tall: [] };
  function buildKeys() {
    const was = S.tall, abs = (k: KeyRow): number[] => { const b = BASE[k[1]]; return [k[0], (k[2] ?? 0) + b, k[3] ?? 0, k[4] ?? 0, (k[5] ?? 0) + b, k[6] ?? 0, k[7] ?? 0, k[8] ?? 0, k[9] ?? 0, k[10] ?? 0]; };
    const next: Record<'wide' | 'tall', number[][]> = { wide: [], tall: [] };
    for (const form of ['wide', 'tall'] as const) {
      const t = S.tall = form === 'tall', k = KEYS[form].slice();
      for (let i = 0; i < 6; i++) { const [x, z] = modAt(i), mx = x - BASE.canvas; for (const [dt, s] of [[-1.5, -.45], [2.2, .35]]) k.push(t ? [stageT(i) + dt, 'canvas', mx + s * .6, 4.0, z + 8.2, mx, .70, z - .1, 44, 0, .41] : [stageT(i) + dt, 'canvas', mx + s, 2.5, z + 5.0, mx, .62, z - .1, 36, .28, .0]); }
      k.push([203, 'canvas', ...(t ? O3T : O3)], [233, 'canvas', ...(t ? O3T : O3)]);
      k.push(...(t ? [
        [243, 'arena', 0, 10.6, 13.2, 0, .5, -.9, 44, 0, .41], [250, 'arena', 0, 10.2, 12.8, 0, .5, -.9, 44, 0, .41], [255, 'arena', .3, 5.6, 7.6, .37, .4, 1.0, 44, 0, .41], [258, 'arena', .3, 5.5, 7.5, .37, .4, 1.0, 44, 0, .41], [263, 'arena', 0, 9.8, 13.0, 0, .5, -.9, 44, 0, .41],
        [270.5, 'game', .2, 10.0, 8.6, 0, 0, 0, 44, 0, .36], [277, 'game', 1.2, 4.2, 10.4, 0, 1.0, -.5, 44, 0, .24], [285, 'game', .2, 2.0, 10.6, 0, 1.35, -.3, 42, 0, .34], [297, 'game', -.3, 1.8, 10.0, 0, 1.35, -.3, 42, 0, .34],
        [305, 'game', 0, 2.0, 9.4, 0, .95, 0, 42, 0, .41], [321, 'game', 0, 1.8, 9.2, 0, .95, 0, 42, 0, .41], [328, 'game', 7, 2.0, 10, 7, 1.2, 0, 42, 0, .3],
        [336, 'home', -.4, 2.1, 9.4, 0, 1.4, 0, 42, 0, .41], [346, 'home', .2, 2.0, 9.2, 0, 1.4, 0, 42, 0, .41],
        [354, 'home', -1.0, 2.3, 9.2, 0, .9, 0, 42, 0, .30], [360, 'home', -.9, 2.2, 9.0, 0, .9, 0, 42, 0, .30],
      ] as KeyRow[] : [
        [243, 'arena', -1.0, 6.7, 10.2, 0, .5, 0, 36, -.295, .0], [250, 'arena', .2, 6.1, 9.7, 0, .5, 0, 36, -.295, .0], [255, 'arena', 1.1, 3.0, 5.4, 1.1, .55, .5, 36, -.27, .02], [258, 'arena', 1.2, 2.9, 5.3, 1.1, .55, .5, 36, -.27, .02], [263, 'arena', .4, 5.3, 9.9, 0, .6, 0, 36, -.295, .0],
        [270.5, 'game', .1, 6.5, 5.3, 0, 0, 0, 38, -.28, .03], [277, 'game', 1.5, 2.7, 7.4, 0, .9, -.5, 38, .04, 0], [285, 'game', .2, 1.45, 7.6, 0, 1.36, -.3, 37, .22, -.04], [297, 'game', -.35, 1.3, 7.1, 0, 1.36, -.3, 37, .22, -.04],
        [305, 'game', -.7, 1.7, 8.4, .1, 1.35, 0, 37, .27, -.02], [321, 'game', .3, 1.5, 8.1, .2, 1.4, 0, 37, .27, -.02], [328, 'game', 7, 1.5, 8.8, 7, 1.3, 0, 37, .1, 0],
        [336, 'home', -.7, 1.45, 6.9, 0, 1.42, 0, 35, .31, -.02], [346, 'home', .1, 1.4, 6.7, 0, 1.42, 0, 35, .31, -.02],
        [354, 'home', -1.1, 1.7, 7.2, 0, .86, 0, 33, .30, .02], [360, 'home', -1.0, 1.6, 7.0, 0, .86, 0, 33, .30, .02],
      ] as KeyRow[]));
      next[form] = k.sort((a, b) => a[0] - b[0]).map(abs);
    }
    CAM = next;
    S.tall = was;
  }

  /* on a phone the picture gets the space the words leave: each beat is re-fitted to the height measured above its caption */
  const NOMINAL: Record<string, number[]> = { title: [56, 660], end: [56, 480] }, FIT: Record<string, number[]> = {};
  let KNOTS: [number, string][] = [];
  function fitAt(T: number): number[] {
    let i = 0; while (i < KNOTS.length - 2 && T > KNOTS[i + 1][0]) i++;
    const a = FIT[KNOTS[i][1]], b = FIT[KNOTS[i + 1][1]], t = io(P(T, KNOTS[i][0], KNOTS[i + 1][0]));
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  }

  const CABLES: Record<string, Cable[]> = {};
  function cables(T: number): Cable[] {
    const key = S.tall ? 't' : 'w';
    if (!CABLES[key]) {
      const m = [0, 1, 2, 3, 4, 5].map(modAt), L = (i: number) => [m[i][0] - 1.65, m[i][1]], R = (i: number) => [m[i][0] + 1.65, m[i][1]], list: Cable[] = [], mk = (pts: number[][], w = .075) => list.push({ pts, w, y: .012 });
      mk([[3.1, .05], [4.6, .35], [6.2, -.5], [8.2, .4], [L(0)[0] - 1.4, m[0][1] + .5], L(0)]);
      for (let i = 0; i < 5; i++) {
        const a = R(i), b = L(i + 1);
        if (Math.abs(a[1] - b[1]) < .1) mk([a, [(a[0] + b[0]) / 2, a[1] + .14], b]);
        else { const zm = (a[1] + b[1]) / 2; mk([a, [a[0] + .45, a[1] + .5], [a[0] - .2, zm], [b[0] + .2, zm], [b[0] - .45, b[1] - .5], b]); }
      }
      const e = R(5), A = BASE.arena; mk([e, [e[0] + 2, e[1] + .5], [e[0] + 4.5, .2], [A - 5.6, .9], [A - 4.2, .35]]);
      mk([[A + 4.2, .3], [A + 7, .9], [A + 10, -.6], [BASE.game - 5.2, .4], [BASE.game - 3.15, 0]]);
      CABLES[key] = list;
    }
    const c = CABLES[key], set = (i: number, a: number, b: number, live: number) => { c[i].len = (c[i].total || 99) * io(P(T, a, b)); c[i].live = live; return c[i]; }, r: Cable[] = [];
    if (T > 137 && T < 150) r.push(set(0, 137.5, 146, 0));
    if (T >= 150 && T < 240) r.push(set(0, 137.5, 146, P(T, 150, 154)));
    if (T > 150 && T < 242) for (let i = 0; i < 5; i++) r.push(set(i + 1, stageT(i) + 3.4, stageT(i) + 5.6, P(T, stageT(i) + 5, stageT(i) + 6)));
    if (T > 230 && T < 266) r.push(set(6, 232.5, 240.5, 1));
    if (T > 260 && T < 279) r.push(set(7, 262.5, 270, 1));
    return r;
  }

  function pose(T: number, I: number, time: number, aspect: number): Frame {
    const sp: Sprite[] = [], live = S.calm ? 0 : S.ambient, tall = S.tall; let O = 0; S.pins = {}; S.hits = [];
    const add = (o: Sprite): Sprite => { o.x += O; sp.push(o); return o; };
    const pin = (id: string, x: number, y: number, z: number, over?: number) => { S.pins[id] = [x + O, y, z, over]; };
    /* camera */
    const k = curve(tall ? CAM.tall : CAM.wide, T), eye = [k[0], k[1], k[2]], at = [k[3], k[4], k[5]];
    const far = tall ? Math.max(1, .46 / aspect) : Math.max(1, Math.pow(1.74 / aspect, .9));
    for (let i = 0; i < 3; i++) eye[i] = at[i] + (eye[i] - at[i]) * far;
    let sy = k[8];
    if (tall) { const [f, d] = fitAt(T); sy += d; for (let i = 0; i < 3; i++) eye[i] = at[i] + (eye[i] - at[i]) * f; }
    eye[0] += S.px * .34; eye[1] += S.py * -.2;
    const hit = cl(1 - (I - .6) / .5) * (I > .6 ? 1 : 0), hit2 = T > 350.6 ? cl(1 - (T - 350.6) / 2.4) : 0, h2 = Math.max(hit, hit2);
    eye[1] += Math.sin(I * 70 + T * 9) * .07 * h2 * h2;
    const cam = { eye, at, fov: k[6] * PI / 180, sx: k[7], sy, roll: Math.sin(I * 55 + T * 7) * .008 * h2 };
    const pitch = Math.atan2(eye[1] - at[1], Math.hypot(eye[0] - at[0], eye[2] - at[2])) * 57.3, stand = 1 - .40 * cl((pitch - 24) / 40);
    const face = (x: number, z: number, q = .75) => Math.atan2(eye[0] - x - O, eye[2] - z) * q;
    const bot = (img: string, x: number, y: number, z: number, h: number, o?: SpriteOpts) => { const s: Sprite = Object.assign({ img, x, y, z, h, yaw: face(x, z), fold: stand }, o); s.h *= cl((s.fold ?? NaN) * 4); if ((s.fold ?? 0) > .004) add(s); };
    const flip = (t: number, a: string, b: string) => ({ img: t < .5 ? a : b, sx: Math.max(.03, Math.abs(Math.cos(t * PI))) });
    const puff = (i: number, x: number, y: number, z: number, h: number, life: number, o?: SpriteOpts) => { if (life > 0 && life < 1) add(Object.assign({ img: 'puff' + (i % 6 + 1), x, y, z, h: h * Math.sin(Math.pow(life, .55) * PI), yaw: face(x, z, 1), fold: stand, shadow: 0, edge: 0, bias: .4 }, o)); };
    const bob = (f: number, p: number, a: number) => Math.sin(time * f + p) * a * live;
    const win = (a: number, b: number, da = 2, db = 2) => back(P(T, a, a + da)) * (1 - io(P(T, b, b + db)));
    const wing = (f: number) => 'fly' + ([0, 1, 2, 3][Math.floor(f) & 3]);
    const hero = HEROES[S.sel.hero];

    /* ---------- the crate, wherever it stands ---------- */
    const g = T - 207; /* g: the local clock of "the game" */
    const crate: CrateState = { on: false }, rooms: Record<string, Room> = {};
    if (T < 150) {
      const dropP = P(I, .08, .6), y0 = 7.5 * (1 - dropP * dropP), ti = I - .6;
      let sq = ti > 0 ? 1 - .24 * Math.exp(-6.5 * ti) * Math.cos(19 * ti) : 1.07;
      const lift = tall ? 1.05 * (1 - fall(P(T, 6.4, 8.6))) : 0, rattle = bump(T, tall ? 8 : 6.2, 9.6), popT = P(T, 9.4, 12.5);
      sq *= 1 + .13 * Math.sin(popT * PI * 2.5) * (1 - popT) - .05 * rattle;
      const tilt = (1 - dropP) * .16 + Math.sin(T * 9.5) * .022 * rattle;
      const wallF = (a: number) => 1 - fall(P(T, a, a + 5.2)), fL = wallF(49.4), fR = wallF(50.4);
      const lid = (w: number, d: number) => { const pop = back(P(T, 9.4 + d, 12.4 + d)), v = 1 - 1.72 * pop + bob(2.1, d * 9, .012) * P(T, 12, 14); return T < 46 ? v : lerp(Math.max(v, -.86 * w), 0, P(T, 53, 57)); };
      Object.assign(crate, { on: true, y0, lift, fold: { front: wallF(47.5), back: wallF(48.4), left: fL, right: fR, lidL: lid(fL, 0), lidR: lid(fR, .35) }, shadow: cl(1 - y0 / 7),
        m: M.mul(M.mul(M.t(0, y0 + lift + Math.abs(Math.sin(T * 9.5)) * .05 * rattle, 0), M.rz(tilt)), M.s(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq))) });
    } else if (T > 258 && T < 333) {
      const cw = (a: number) => io(P(g, 93.4 + a * .2, 96.2 + a * .2)), hitS = P(g, 96.9, 98.6);
      const sq = 1 - .12 * Math.sin(hitS * PI * 2) * (1 - hitS);
      const s = shipAt(T, tall, time, live), up = s.up, c = lerp(1, s.k, up), m = M.mul(M.mul(M.t(BASE.game + s.cx, s.cy, s.cz), M.rz(s.cr)), M.s(c / Math.sqrt(sq), c * sq, c / Math.sqrt(sq)));
      Object.assign(crate, { on: true, fold: { front: cw(0), back: cw(.9), left: cw(1.9), right: cw(2.9), lidL: io(P(g, 95.4, 97)), lidR: io(P(g, 95.75, 97.35)) }, shadow: 1 - up, m });
    } else if (T > 346) {
      const d = P(T, 348, 350.6), ti = (T - 350.6) * .42, sq = ti > 0 ? 1 - .22 * Math.exp(-5 * ti) * Math.cos(15 * ti) : 1.06, y = 7 * (1 - d * d);
      Object.assign(crate, { on: true, fold: { front: 1, back: 1, left: 1, right: 1, lidL: 1, lidR: 1 }, shadow: cl(1 - y / 7), m: M.mul(M.mul(M.t(BASE.home, y, 0), M.rz((1 - d) * .14)), M.s(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq))) });
    }
    /* every area of the plan shows the state it is in */
    const late = T > 200, HOT: Record<string, number[]> = { lore: [66.5, 80.5], cast: [80, 94.5], art: [94, 108.5], sound: [108, 122.5], systems: [122, 137] }, any = P(T, 64, 68) * (1 - P(T, 136, 140));
    const room = (id: string, a: number, b: number, c: number, d: number) => { const w = HOT[id], on = w ? P(T, w[0], w[0] + 2.5) * (1 - P(T, w[1], w[1] + 2)) : 0, hv = S.hov[id] || 0; rooms[id] = { draw: P(T, d, d + 5), st: P(T, a, a + 4) + P(T, b, b + 4) + P(T, c, c + 4), hot: late ? 0 : on, wait: late ? 0 : any * (1 - on) * (1 - hv) }; };
    room('cast', 80, 86, 90, 53); PARTS.forEach((p, i) => room(p.room, p.ink[0], p.ink[1], p.ink[2], 53.5 + i * .5));
    if (late) rooms.ship.draw = 1;

    /* ================================================================ 1. START */
    if (T < 50) {
      const lift = crate.lift ?? 0;
      /* title letters, each one a board on the floor */
      if (T < 12) {
        const gap = tall ? 0 : 1.07, em = (w: string) => [...w].reduce((a, c) => a + S.adv[c] / S.capH[c], 0);
        const half = Math.tan(33 * PI / 360) * aspect * (7.5 * far - .25) * .955; /* the line always fills the screen, edge to edge */
        const cap = tall ? 1.04 : Math.min(1.3, (half - gap) / Math.max(em('WHAT'), em('DOES')));
        const word = (w: string, side: number) => {
          let width = 0; const adv = [...w].map((c) => S.adv[c] * cap / S.capH[c]); adv.forEach((a) => (width += a));
          let x = tall ? -width / 2 : side < 0 ? -gap - width : gap;
          [...w].forEach((c, i) => {
            const n = side < 0 ? i : i + 4, pop = back(P(I, .64 + n * .035, .98 + n * .035));
            const go = io(P(T, (tall ? 3.2 : 4.6) + (side < 0 ? i * .18 : (3 - i) * .18), tall ? 7.6 : 10.6)), cx = x + adv[i] / 2, away = tall ? (side < 0 ? -5 : 5) : side < 0 ? -5.4 : 5.4;
            add({ img: 'L' + c, x: cx + away * go, y: (tall && side < 0 ? 2.78 : 0) - .04, z: tall ? (side < 0 ? -.3 : .9) : .25 - Math.abs(i - 1.5) * .05,
              h: cap * S.ratio[c] * Math.max(.001, pop), sx: pop > 0 ? 1 / Math.max(.6, pop) : 1, roll: Math.sin(T * 4.5 + i * 1.3) * .075 * bump(T, 4.4, 10.8) + (i % 2 ? -.018 : .018), pivot: 0, deep: 5, shadow: tall && side < 0 ? 0 : 1, sy0: -.045 });
            x += adv[i];
          });
          return width;
        };
        const ww = word('WHAT', -1); word('DOES', 1);
        const run = P(T, 3.4, 4.8), goL = io(P(T, 4.6, 10.6)), stepL = Math.abs(Math.sin(T * 5)) * .05;
        if (T > 3.2 && !tall) {
          bot('push', gap + .12 + 5.4 * goL - (1 - out(run)) * .9, stepL, .42, .98, { bias: .3, sy0: -.045 });
          bot('haul', -gap - ww - .62 - 5.4 * goL - (1 - out(run)) * 1.6, stepL, .5, .92, { bias: .3, sy0: -.045 });
        }
      }
      /* dust that stays around the base, and the landing burst */
      const base = (1 - P(T, 6, 10));
      if (I > .6 && base > 0) {
        const b = back(P(I, .6, 1.0)) * base;
        [[-1.22, .95, .42, 0], [1.30, .9, .40, 4], [-.75, 1.25, .25, 5], [.72, 1.3, .24, 0], [1.75, .2, .5, 3]].forEach(([x, z, h, i], n) => add({ img: 'puff' + (i + 1), x: x * (1 + .05 * bob(.7, n, 1)), y: -.06, z, h: h * b * (1 + bob(1.3, n * 2, .03)), yaw: 0, shadow: 0, edge: 0, bias: .1 }));
        for (let i = 0; i < 10; i++) { const a = i / 10 * 2 * PI + .3, q = P(I, .6, 1.35 + (i % 3) * .12), r = 1.2 + 2.4 * out(q); puff(i, Math.cos(a) * r, .02 + q * .35, Math.sin(a) * r * .6 + .6, .95, q, {}); }
      }
      /* the agent: rides down with the crate, sits on the lid, hops off and reads */
      const land = P(I, .75, 1.15), seat = T < 7.2;
      {
        const hop = P(T, 7.2, 10), hy = 1.2 * (1 - hop) + 1.5 * Math.sin(hop * PI), x1 = tall ? -1.15 : -1.62, z1 = tall ? 1.55 : 1.25, turn = flip(P(T, 8.2, 9.8), 'sit', 'read'), leave = io(P(T, 20.6, 22.6));
        if (land > 0) bot(turn.img, lerp(tall ? .52 : .18, x1, io(hop)) - leave * .9, lift + (seat ? 1.2 : hy) + (1 - land * land) * 5 + bob(2.2, 0, .012), lerp(.1, z1, hop) + leave * .4, lerp(.86, .98, hop), { sx: turn.sx * (seat ? 1 + .12 * Math.exp(-6 * Math.max(0, I - 1.15)) * Math.sin(22 * Math.max(0, I - 1.15)) : 1), fold: 1 - leave, sy0: hop > .1 ? -.045 : 1.21, shadow: land * (1 - leave) * (hop > .1 && hop < .9 ? .4 : 1), bias: .2 });
        if (T > 10) pin('say0', x1 + .05, 1.12, z1);
      }
      if (T > 12 && T < 24) { const u = win(13, 20.5, 2.2, 2.5); bot('point', tall ? 1.2 : 1.5, 0, 1.15, .92, { fold: u, shadow: u, roll: bob(2.4, 1, .03), pivot: 0, sy0: -.045 }); }
      /* three sizes of Poof: each comes down to the front, turns round, and shows what it is like to use */
      const props: [string, number, number, number, number, string, number][] = [['books', -1.12, 1.18, .12, 1.18, 'mode1', 2.15], ['db', -.02, 1.56, -.3, 1.02, 'mode2', 1.95], ['station', 1.06, 1.18, .1, 1.1, 'mode3', 2.05]], sc = tall ? .9 : 1;
      props.forEach(([img, x, y, z, h, scene, sh], i) => {
        const t = 13.6 + i * 1.5; if (T < t) return;
        const a = 21 + i * 8.5, u = back(P(T, t, t + 3)), f = io(P(T, a, a + 2.6)), turn = flip(P(T, a + 1.4, a + 3.8), img, scene), gone = io(P(T, a + 8.3, a + 10.3)), isScene = turn.img === scene;
        if (gone >= 1) return;
        const wait = P(T, 20.5, 23) * (1 - f), hh = isScene ? sh : h * lerp(.35, 1, cl(u)) * lerp(1, 1.35, f) * (1 - .28 * wait);
        const bx = x * sc * u, by = lerp(.12, y, u) + .55 * Math.sin(cl(u) * PI) + wait * (tall ? .35 : .18);
        add({ img: turn.img, x: lerp(bx, tall ? .12 : .42, f), y: lerp(by, -.04, f) + .5 * Math.sin(f * PI) + bob(1.5, i * 2, .035) * (1 - f), z: lerp(z, 1.75, f) + gone * .3, h: hh * (tall && isScene ? .92 : 1), sx: turn.sx, yaw: face(lerp(bx, .4, f), z, .7) * (1 - f * .6), roll: (bob(1.1, i * 3, .03) + (1 - cl(u)) * .6) * (1 - f), fold: 1 - gone, shadow: f > .8 ? 1 - gone : 0, sy0: -.045, deep: 2, shade: wait * .10, bias: f * .6 });
        if (isScene) { pin('say' + (i + 1), tall ? -.75 : -.46, sh * (tall ? .95 : 1.02), 1.8); if (i < 2) pin('ans' + (i + 1), tall ? 1.2 : i ? 1.02 : 1.12, sh * (tall ? .80 : i ? 1.04 : .86), 1.8); }
        for (let n = 0; n < 7; n++) puff(n + i, .42 + (n - 3) * .42, .0, 2.0 - Math.abs(n - 3) * .12, .7, P(T, a + 2.3, a + 5.2 + (n % 3) * .5));
      });
      /* the pop */
      for (let i = 0; i < 9; i++) { const a = -PI * .95 + i / 8 * PI * .9, q = P(T, 9.5 + (i % 3) * .25, 15.5 + (i % 4) * .6), r = .4 + 1.75 * out(q); puff(i + 1, Math.cos(a) * r * 1.1, 1.0 - Math.sin(a) * r * .72, .2 + (i % 3) * .28, 1.15, q); }
      if (T > 9.6) BITS.forEach((b, i) => {
        const a = i * 2.4, tau = P(T, 9.8 + (i % 4) * .3, 24) * 1.75, vx = Math.cos(a) * (1.5 + (i % 3) * .55), vy = 2.9 + (i % 5) * .42, vz = .5 + Math.sin(a) * 1.3, gone = P(T, 20.5, 24), hov = 1 - Math.exp(-tau * 1.8);
        add({ img: b, x: vx * hov * 1.35, y: .9 + vy * hov * .72 - .18 * tau * tau + bob(1.2, i, .05), z: vz * hov, h: .36 * back(P(tau, 0, .3)) * (1 - gone), roll: tau * (i % 2 ? 2.2 : -2.2) + bob(.8, i, .15), yaw: face(vx, vz), shadow: 0 });
      });
    }

    /* ================================================================ 2. UNDERSTANDING THE GAME: the plan */
    if (T > 46 && T < 150) {
      /* walls come down */
      [[0, 2.15, 52.1], [0, -2.1, 53], [-3.2, .1, 54], [3.2, .1, 55]].forEach(([x, z, t], j) => { for (let i = 0; i < 5; i++) { const o = (i - 2) * .42; puff(i + j, x ? x * (1 + .1 * P(T, t, t + 4)) : o * 1.5, .02, x ? z + o : z * (1 + .1 * P(T, t, t + 4)), .62 + (i % 2) * .2, P(T, t, t + 3.4 + i * .3)); } });
      const seen = P(T, 53.5, 55.5);
      /* the drawing of each room: lying down, and standing up while its room has the floor */
      for (const p of PARTS) {
        const ink = P(T, p.ink[0] - .5, p.ink[0] + 3.5) + P(T, p.ink[1], p.ink[1] + 3.5) + P(T, p.ink[2], p.ink[2] + 3), hv = S.hov[p.room] || 0;
        let r = 0, u = p.flat; const f = p.flat; if (p.img === 'castle') { r = win(68.5, 80, 3, 2.5); u = [0, -1.98, 1.35]; } if (p.img === 'speakers') { r = win(110, 122.5, 3, 2.5); u = [1.6, -.62, 1.5]; }
        const beat = p.img === 'speakers' ? 1 + bob(5.6, 0, .02) * r : 1;
        add({ img: p.img, x: lerp(f[0], u[0], r), y: .004, z: lerp(f[1], u[1], r), h: lerp(f[2], u[2], cl(r)) * beat, fold: cl(Math.max(r, hv * .2), 0, 1.04) * lerp(1, stand, r), ink: ink, alpha: seen, pivot: 0, deep: r > .5 ? 2 : 1, edge: r > .03 || hv > .05 ? 1 : 0, shadow: cl(r + hv), bias: 0 });
      }
      if (T > 66 && T < 80) add({ img: 'mark', x: -2.56, y: .012, z: .3, h: .42, fold: 0, roll: .2, pivot: .5, alpha: P(T, 66.4, 66.8), bias: 1 });

      /* lore: what sleeps under the castle */
      if (T > 67 && T < 86) {
        const pick = io(P(T, 73.4, 76.5)), gone = io(P(T, 79.6, 82)), shake = bump(T, 75.8, 80) * Math.sin(T * 15) * .07;
        ([['egg', -.64, .62], ['ghost', 0, .74], ['giant', .64, .60]] as [string, number, number][]).forEach(([img, x, h], i) => {
          const u = back(P(T, 69 + i * .7, 71.2 + i * .7)), on = i === 0 ? pick : 0, off = i ? pick : 0;
          bot(img, lerp(x, i ? x * 1.18 + (i === 1 ? -.62 : .1) : 0, i ? off : on), (img === 'ghost' ? .1 + bob(1.6, 0, .03) : .004), lerp(-1.18, i ? -1.42 : -1.02, i ? off : on), h * lerp(1, i ? .78 : 1.5, i ? off : on), { fold: stand * u * (1 - gone) * (1 - off * .0), ink: i ? lerp(1.45, .85, off) : lerp(1.45, 3, on), roll: i ? 0 : shake, pivot: 0, deep: 2, shadow: u * (1 - gone) * (1 - off * .5) });
        });
        const hn = win(71.8, 76.2, 2, 2.2); if (hn > .01) add({ img: 'hand', x: lerp(.5, -.42, P(T, 71.8, 74)) + .16, y: .5 - .22 * bump(T, 73.2, 74.6), z: .55 + (1 - hn) * 2.8, h: 1.5, fold: .28, yaw: .05, shadow: .6, sy0: .012, bias: 3, edge: 0, over: 1 });
        const r = win(69.5, 79.6); bot('read', -1.2, 0, -.78, .5, { fold: stand * r, shadow: r, roll: bob(1.4, 2, .02), pivot: 0 });
        const d = win(76.6, 79.8); bot('cheer', 1.15, Math.abs(Math.sin(time * 3.1)) * .07 * live * d, -.86, .5, { fold: stand * d, shadow: d });
        /* what hatches circles the towers */
        const fl = P(T, 76.4, 84); if (fl > 0 && fl < 1) { const a = -1.2 + fl * 7.4; add({ img: wing(time * 7 * live + T * 1.4), x: Math.sin(a) * (1.1 + fl * .5), y: .55 + fl * 1.15, z: -1.55 + Math.cos(a) * .75, h: .55 * back(P(fl, 0, .16)) * (1 - P(fl, .86, 1)), sx: Math.cos(a) > 0 ? 1 : -1, shadow: .5, roll: -.08 }); }
      }

      /* cast: three drafts of the hero, the one you choose takes the room and walks on */
      const heroOn = P(T, 80.5, 82), Hs = S.sw.hero, HI = S.sel.hero;
      const ask = P(T, 81, 84.5), pick = Math.max(io(P(T, 87, 90.5)), S.picked.hero ? io(P(T, 81, 84)) : 0), riseH = back(P(T, 91, 93.4));
      if (T < 98 && heroOn > 0) HEROES.forEach((h, i) => {
        const w = io(Hs[i]), on = w * pick, off = (1 - w) * pick, gone = P(T, 93, 96);
        let x = lerp((i - 1) * .61, 0, on), z = lerp(.60, .70, on), H2 = lerp(.82, 1.13, on);
        x = lerp(x, (i < HI ? -.78 : .78), off); H2 = lerp(H2, .5, off); z = lerp(z, .66, off); if (off > .5 && i !== HI) x = (i === (HI === 0 ? 1 : 0) ? -1 : 1) * .76;
        let ink = ask * 1.05 + on * (P(T, 87, 90.5) + (S.picked.hero ? 1 - P(T, 87, 90.5) : 0)) + w * P(T, 90, 92.5) * 1.1; ink = Math.min(3, ink) * (1 - off * .42);
        const a = heroOn * (1 - (1 - w) * gone) * (1 - P(T, 95.5, 97.5)), r = riseH * w; if (a <= 0) return;
        const hopY = S.hop < 1 ? Math.sin(S.hop * PI) * .4 : 0;
        add({ img: h, x, y: .006 + (bump(T, 91, 93.4) * .35 + hopY) * w, z: lerp(z, .35, cl(r)), h: lerp(H2, 1.25, cl(r)), fold: cl(r, 0, 1.05) * stand, ink, alpha: a, edge: r > .03 ? 1 : 0, deep: r > .5 ? 2 : 1, shadow: cl(r) });
      });
      /* your hand: it follows your pointer over the drafts and taps the hero you choose */
      const hand = out(P(T, 83.6, 87)) * (1 - io(P(T, 90.4, 93)));
      if (hand > .001) { const tap = bump(T, 87, 88.6) + (S.tap < 1 ? Math.sin(S.tap * PI) : 0); add({ img: 'hand', x: S.hx * .88 + .12 + .16 * (1 - hand), y: .30 - .24 * cl(tap) + bob(1.3, 0, .015), z: 2.42 + (1 - hand) * 3.6 - .08 * cl(tap), h: 2.0, fold: .05, yaw: -S.hx * .22 - .05, roll: 0, shadow: .9, sy0: .012, bias: 3, edge: 0, over: 1 }); }

      /* art: one request, three generators */
      if (T > 94 && T < 114) {
        const got = P(T, 103.4, 106), gone = io(P(T, 108.6, 111.5)), order = [0, 1, 2].filter((i) => i !== S.sel.art);
        ['styleA', 'styleB', 'styleC'].forEach((img, i) => {
          const w = io(S.sw.art[i]), keep = Math.max(io(got), S.picked.art ? io(P(T, 98, 101)) : 0), on = w * keep, off = (1 - w) * keep, u = back(P(T, 95.4 + i * .5, 98 + i * .5)), side = order.indexOf(i) ? 1 : -1;
          const x = lerp(lerp(-1.6 + (i - 1) * (tall ? .68 : .82), -1.6, on), -1.6 + side * (tall ? .80 : 1.0), off), z = lerp(lerp(-.08, .26, on), -.38, off), h = (tall ? 1.04 : 1.2) * lerp(lerp(1, 1.16, on), .84, off);
          const ink = cl(P(T, 98.4 + i * .5, 103.2 - i * .6) * 2.6 + .25, 0, 2.6) * (1 - .52 * off) + .45 * on * 1;
          add({ img, x, y: .006, z, h, fold: stand * u * (1 - gone), yaw: (x + 1.6) * -.12, ink: Math.min(3, ink), deep: 3, edge: ink > 1.1 ? 1 : 0, shadow: ink > 1.1 ? u * (1 - gone) : 0 });
          if (T > 97.5 && T < 109.5) { pin('art' + i, x, h * stand + .02, z, 1); S.hits.push({ x: x + O, y: h * .5, z, r: .5, kind: 'art', i }); }
          if (on > .02) add({ img: 'kept', x: x + .24, y: h * .06, z: z + .05, h: .27, fold: stand * (1 - gone), roll: .16, pivot: .5, alpha: cl(on * 4 - 3) * (1 - gone), shadow: 0, edge: 0, bias: .4 });
        });
        const c = win(97, 108.6); bot('scope', -2.95 + .42 * P(T, 98, 104), 0, .80, .60, { fold: stand * c, shadow: c, roll: bob(1.6, 0, .03), pivot: 0 });
        const d = win(98, 108.6); bot('pen', -.22 - .30 * P(T, 98, 106), Math.abs(Math.sin(T * 3)) * .04, .84, .50, { fold: stand * d, shadow: d, sx: -1 });
      }

      /* sound: two orchestras, one tune */
      if (T > 108.5 && T < 128) {
        const keep = Math.max(io(P(T, 117.4, 120)), S.picked.aud ? io(P(T, 112, 115)) : 0), gone = io(P(T, 122.6, 125.4));
        ([['tape', .80, -.50], ['organ', .88, .52]] as [string, number, number][]).forEach(([img, h, dx], i) => {
          const w = io(S.sw.aud[i]), on = w * keep, off = (1 - w) * keep, u = back(P(T, 110 + i * .6, 112.4 + i * .6)) * (1 - gone), sd = i ? 1 : -1;
          const x = 1.6 + dx + sd * off * .22 - sd * on * .12, pulse = 1 + Math.max(0, bob(8.2, i * 1.7, .035)) * (1 - off);
          add({ img, x, y: .006, z: lerp(.02, .22, on) - off * .16, h: h * pulse * lerp(lerp(1, 1.2, on), .84, off), fold: stand * u, ink: Math.min(3, P(T, 111, 116) * 2.2 + .4 + on) * (1 - .5 * off), deep: 2, shadow: cl(u) });
          if (T > 111.5 && T < 123.2) { if (tall) pin('aud' + i, x, 0, .34); else pin('aud' + i, x + sd * (.68 + .1 * on), .62, .1); S.hits.push({ x: x + O, y: h * .5, z: .1, r: .48, kind: 'aud', i }); }
          for (let b = 0; b < 11; b++) {
            const q = cl(P(T, 112.5 + b * .18, 114.5 + b * .18)) * (1 - gone), e = Math.sin((b + .5) / 11 * PI), v = i ? Math.abs(Math.sin(b * 1.9 + time * 5.1 * live + T * .8) * Math.cos(b * .7 - time * 2.3 * live)) : Math.abs(Math.sin(b * .75 + time * 3.2 * live + T * .5)) * .9 + .1 * Math.abs(Math.sin(b * 5 + time * 9 * live));
            const bx = 1.6 + sd * (.10 + b * .085 * (1 + .12 * on)), hh = (.12 + (1.05 + .5 * on - .7 * off) * v * (.45 + .55 * e)) * q;
            add({ img: on > .5 ? 'barY' : i ? 'barR' : 'barW', x: bx, y: 0, z: -.34 - Math.abs(b - 5) * .01, h: hh, sx: .085 / Math.max(.02, hh * 48 / 256), fold: stand, edge: 0, shadow: 0, bias: -.1, ink: off > .5 ? 1.5 : 3 });
          }
        });
        if ((S.beat || 0) > 0) for (let n = 0; n < 5; n++) { const q = ((S.beat || 0) * 1.4 + n / 5) % 1; add({ img: 'ring', x: 1.6 + (S.sel.aud ? .95 : -.25) + q * .7, y: .55 + q * .2, z: .1, h: .15 + q * .7, alpha: 1 - q, shadow: 0, edge: 0 }); }
        const c = win(111.5, 122.6); bot('conduct', tall ? 1.6 : .58, 0, 1.0, .64, { fold: stand * c, shadow: c, roll: bob(4.1, 0, .05), pivot: 0 });
        for (let i = 0; i < 7; i++) { const q = ((time * .16 * live + i / 7 + T * .05) % 1); add({ img: i % 3 ? 'note' : 'star', x: 1.6 + Math.sin(i * 2.6 + q * 2) * (.5 + q * .9), y: .9 + q * 1.1, z: -.2 - q * .3, h: .22 * Math.sin(q * PI) * c, roll: Math.sin(q * 6 + i) * .4, shadow: 0 }); }
      }

      /* systems: gears that mesh, and how high a jump goes */
      if (T > 122 && T < 146) {
        const on = win(123.8, 137.6, 2.6, 2.8), turn = T * .35 + time * .35 * live;
        add({ img: 'engine', x: 2.75, y: .004, z: -.52, h: 1.32 * (1 + bob(7, 0, .006)), fold: stand * on, ink: Math.min(3, P(T, 124, 131) * 3.2), deep: 3, shadow: cl(on), roll: bob(13, 0, .006), pivot: 0 });
        ([['gearY', 2.06, .42, .74, 1, 0], ['gearW', 2.63, .60, .56, -1.333, .14], ['gearR', 3.20, .44, .74, 1, .1]] as [string, number, number, number, number, number][]).forEach(([img, x, z, h, d, p], i) => add({ img, board: 1, x, y: .035, z, h: h * back(P(T, 124.4 + i * .5, 126.4 + i * .5)) * (1 - io(P(T, 138, 140))), yaw: turn * d + p, deep: 2, ink: 3 }));
        const hops = [[126.6, 129, .40, 0], [129.2, 131.8, 1.0, 2], [132, 134.6, .70, 1]]; let hx = -1, hy = 0, rr = 0;
        hops.forEach(([a, b, k2, n], i) => {
          const u = P(T, a, b), done = i === 2 ? 1 : 1 - P(T, b, b + 1.4), v = cl(P(T, 125.4, 126.6)) * (1 - io(P(T, 137, 139)));
          add({ img: 'arc' + n, x: 2.75, y: .02, z: .82, h: 1.28, ink: i === 2 ? lerp(1.5, 3, u) : lerp(1.2, 2.6, u) * lerp(.55, 1, done), alpha: v * (i === 2 ? 1 : lerp(.5, 1, done)), edge: 0, shadow: 0, fold: 1 });
          if (T >= a) { const loop = i === 2 && T > b && live ? ((time * .55) % 1) : u, c = loop; hx = -.7 + 1.4 * c; hy = 4 * c * (1 - c) * 1.10 * k2; rr = -(c - .5) * .5; }
        });
        if (hx === -1) hx = -.7;
        const hv = win(124.6, 137); bot(hero, 2.75 + hx, .03 + hy, .86, .52, { fold: hv, roll: rr, shadow: hv, deep: 2, bias: .2 });
        const bx = win(125.6, 137.2); add({ img: 'die', x: 2.75, y: .02, z: .78, h: .34 * bx, roll: bump(T, 127.6, 129.4) * .5, shadow: 1 }); add({ img: 'flag', x: 3.52, y: .02, z: .74, h: .44 * win(132.6, 137), shadow: 1 });
        const m = win(125, 136); bot('wrench', 3.72 - .25 * P(T, 125, 131), 0, .86, .50, { fold: stand * m, shadow: m, roll: bob(6, 0, .05), pivot: 0 });
        const lv = win(124.8, 137.2); bot('lever', 1.86, 0, -.25, .52, { fold: stand * lv, shadow: lv });
      }

      /* tools on the table, and the crew at work on the whole plan */
      ([['ruler', -2.3, 2.35, 1.1, .1], ['pencil', 2.15, 1.75, .95, .5], ['compass', 2.35, -1.75, 1.25, -.2], ['inkpot', -2.3, -1.75, 1.1, .1], ['coffee', 2.55, 3.0, 1.25, -.4], ['eraser', -3.6, 1.35, .62, .3]] as [string, number, number, number, number][]).forEach(([img, x, z, h, r], i) => {
        const q = out(P(T, 52 + i * .5, 57.5 + i * .5)) * (1 - io(P(T, 136 + i * .25, 141 + i * .25))); if (q <= .001) return;
        const a = Math.atan2(z, x), d = (1 - q) * 6, k2 = tall ? .62 : 1; add({ img, x: x * k2 + Math.cos(a) * d, y: -.045, z: z * (tall ? 1.12 : 1) + Math.sin(a) * d, h: h * (tall ? .86 : 1), fold: 0, roll: r + (1 - q) * 2.4, pivot: .5 });
      });
      if (T > 56.5 && T < 72) {
        const inn = (a: number, b: number) => win(a, b), work = live ? Math.sin(time * 7) : 0;
        const u = inn(57.5, 67); bot('draw', -1.35 + work * .012, 0, .72, .58, { fold: stand * u, shadow: u, roll: work * .02, pivot: 0 });
        const v = inn(58.5, 68), rx = lerp(3.4, 1.35, P(T, 58, 68)); bot('pen', rx, Math.abs(Math.sin(T * 3)) * .05, .98, .52, { fold: stand * v, shadow: v, sx: -1, sy0: .006 });
        const s = inn(60, 68), sy2 = T < 65.6 ? .12 * P(T, 63, 65.6) : lerp(.12, 0, P(T, 65.9, 66.6)); bot('stamp', -3.02, sy2, .98, .6, { fold: stand * s, shadow: s, sy: 1 - .18 * bump(T, 66.3, 67.8), pivot: 0 });
        const r = inn(59, 67); bot('point', .72, 0, 1.62, .56, { fold: stand * r, shadow: r, roll: bob(2.6, 0, .03), pivot: 0 }); bot('scope', -.5, 0, -1.2, .5, { fold: stand * r, shadow: r, sx: -1 });
        puff(3, -2.72, .05, .75, .5, P(T, 66.2, 69)); puff(5, -2.3, .05, .7, .4, P(T, 66.3, 69));
      }
    }

    /* ================================================================ 3. DEVELOPMENT PROCESS: the canvas of modules */
    if (T > 136 && T < 243) {
      const cb = cables(T);
      /* a cat runs the cable over */
      if (T < 152 && cb[0] && cb[0].path) { const c = cb[0], q = cb[0].path, n = cl((c.len || 0) / (c.total || 1)) * (q.length - 1), i = Math.floor(n), p = q[i], r = q[Math.min(q.length - 1, i + 1)], f = n - i, v = win(137, 147.4, 1.4, 1.6); bot('plug', lerp(p[0], r[0], f) + .12, Math.abs(Math.sin(T * 5)) * .09, lerp(p[1], r[1], f) + .06, .86, { fold: stand * v, shadow: v, bias: .4 }); }
      if (T > 137 && T < 147) { const v = win(138, 144.5); bot(hero, 5.2 + 5 * io(P(T, 138.5, 146)), Math.abs(Math.sin(T * 3)) * .3, 1.2, .9, { fold: stand * v, shadow: v }); }
      O = BASE.canvas;
      let nk = 0; while (T >= NEEDS[nk + 1].t) nk++;
      const leave = (i: number) => io(P(T, 233.5 + i * .35, 237 + i * .35)), near = cl((stand - .74) / .24), big = lerp(1.30, 1, near), close = P(T, 155, 157.5) * (1 - P(T, 198, 200.5));
      for (let i = 0; i < 6; i++) {
        const [ax, mz] = modAt(i), mx = ax - O, land = P(T, 144 + i * .85, 146.6 + i * .85), st = stageT(i), cx = tall ? .80 : 1, act = nk === 0 ? P(T, st - 4, st - 2.4) * (1 - P(T, st + 4.2, st + 5.6)) : 0, done = P(T, st + 3.2, st + 3.6), L = leave(i);
        if (land <= 0 || L >= 1) continue;
        let ph = 0, ph0 = 0; if (nk) { ph0 = P(T, NEEDS[nk].t + i * .45, NEEDS[nk].t + i * .45 + 2.4); ph = io(ph0); }
        const tl = ph * PI > PI / 2 ? ph * PI - PI : ph * PI, shown = nk && ph < .5 ? nk - 1 : nk, fl = fall(land), warm = act > .5 || (nk && ph >= .5);
        add({ img: warm ? 'mod1' : 'mod0', board: 1, x: mx, y: .02 + (1 - fl) * 4.5 + Math.sin(ph0 * PI) * 1.25 + L * 5, z: mz, h: 2.45, yaw: (1 - fl) * .5 * (i % 2 ? 1 : -1), tilt: tl, deep: 3, shadow: cl(land * 1.2) * (1 - L), bias: -.5 });
        for (let n = 0; n < 4; n++) puff(n + i, mx + (n - 1.5) * 1.05, .0, mz + 1.25, .62, P(T, 146 + i * .85, 148.4 + i * .85 + n * .2));
        const sg = back(P(T, 146.2 + i * .85, 148 + i * .85)) * (1 - L) * (1 - close * (1 - act)) * (nk ? 1 - Math.sin(ph0 * PI) * .98 : 1);
        add({ img: 'sg' + shown + i, x: mx + (near > .5 ? .34 : 0), y: .03, z: mz + 1.12, h: lerp(tall ? .72 : .70, .46, near) * sg, fold: lerp(.5, .72, stand > .9 ? 1 : 0), deep: 2, shadow: 1, bias: .5 });
        if (T > 147 && T < 240) S.hits.push({ x: mx + O, y: .2, z: mz, r: 1.2, kind: 'mod', i });
        /* the red outline of what will be made here */
        const pop = back(P(T, st - 4.4, st - 1.8)), end0 = nk ? io(P(T, NEEDS[1].t - .8 + i * .45, NEEDS[1].t + .3 + i * .45)) : 0, ghost = P(T, 148 + i * .85, 151 + i * .85) * (1 - cl(pop * 1.5));
        const MAIN = ([['book', .95], ['dragon', 1.25], ['dragon', 1.25], ['dragonpoly', 1.55], ['fly1', 1.5], ['roar', 1.6]] as [string, number][])[i];
        if (ghost > .01 && nk === 0) add({ img: MAIN[0], x: mx, y: .045, z: mz + .62, h: MAIN[1] * .92, fold: 0, ink: .82, alpha: ghost * .9, bias: 2 });
        const r = pop * (1 - end0) * (1 - L) * (1 - close * (1 - act)), sw = bob(1.5, i, .016);
        if (r > .004 && nk < 2) {
          const dim = 0, sF = stand * r, S2: SpriteOpts = { fold: sF, shadow: cl(r), deep: 2, pivot: 0 }, cat = win(st - 3.6, st + 4.6) * (nk ? 0 : 1);
          if (i === 0) { bot('book', mx, .03, mz - .05, 1.05 * big, S2); const e = back(P(T, st - 2.2, st - .2)); bot('egg', mx + .02, .55 * big + bob(1.6, 0, .03), mz + .05, big * cl(e) * r, { ...S2, fold: stand, shadow: 0, roll: Math.sin(T * 9) * .05 * bump(T, st - 1, st + 3) }); bot('castle', mx, .0, mz - .72, 1.0 * r, { fold: sF, shadow: 0, haze: .42, tint: TINT.paper, ink: 2.2 }); if (cat > .01) bot('read', mx - 1.28 * cx, 0, mz + .55, .72, { fold: stand * cat, shadow: cat }); }
          if (i === 1) { bot('dragon', mx, .03, mz - .1, 1.36 * big, { ...S2, ink: lerp(.6, 1.85, P(T, st - 2.6, st + 2.6)), roll: sw }); if (cat > .01) { bot('draw', mx - 1.30 * cx + .24 * P(T, st - 2, st + 3) + Math.sin(T * 8) * .02, 0, mz + .86, .92, { fold: stand * cat, shadow: cat }); for (let n = 0; n < 3; n++) add({ img: 'page', x: mx + .75 + n * .32, y: .04, z: mz + .62 - n * .22, h: .42 * cat, fold: 0, roll: n * .7 - .4, pivot: .5 }); } }
          if (i === 2) { bot('dragon', mx, .03, mz - .1, 1.36 * big, { ...S2, ink: lerp(1.6, 3, P(T, st - 2.2, st + 1.8)), roll: sw }); if (cat > .01) { bot('tree', mx + 1.22, 0, mz + .28, .98, { fold: stand * cat, shadow: cat }); bot('pen', mx - 1.0 - .35 * P(T, st - 2, st + 3), Math.abs(Math.sin(T * 3)) * .05, mz + .86, .66, { fold: stand * cat, shadow: cat, sx: -1 }); } }
          if (i === 3) { const spin = Math.sin(T * .55 + time * .5 * live) * .62; bot('dragonpoly', mx, .03, mz - .1, 1.62 * big, { ...S2, yaw: face(mx, mz) + spin, deep: 11, ink: lerp(1.4, 3, P(T, st - 2.6, st + .8)) }); if (cat > .01) bot('sculpt', mx - 1.12 * cx, 0, mz + .62, 1.0, { fold: stand * cat, shadow: cat, roll: bob(5, 0, .05) }); for (let n = 0; n < 5; n++) puff(n, mx - .5 + Math.sin(n * 2.3) * .5, .3 + (n % 3) * .3, mz + .3, .3, ((T * .5 + n * .2 + time * .4 * live) % 1) * (act > .5 ? 1 : 0)); }
          if (i === 4) { const ft = time * 6.5 * live + T * 1.6; for (let n = 3; n >= 0; n--) { const tr = P(T, st - 2.5, st + 1.5) * (1 - P(T, st + 3.6, st + 5)) * n; if (n && tr < .02) continue; add({ img: wing(ft - n), x: mx + tr * .40, y: .50 + tr * .17 + bob(2.2, -n * .5, .07), z: mz - .05 - n * .14, h: 1.7 * big * cl(r), fold: 1, haze: dim, tint: TINT.paper, ink: n ? [3, 2.6, 1.9, 1.2][n] : 3, alpha: n ? .95 - n * .12 : 1, deep: n ? 1 : 2, edge: n ? 0 : 1, shadow: n ? 0 : cl(r), bias: -n * .1 }); } if (cat > .01) bot('flip', mx - 1.22 * cx, 0, mz + .68, .82, { fold: stand * cat, shadow: cat, roll: bob(3, 0, .03) }); }
          if (i === 5) { const ro = 1 + Math.max(0, bob(7, 0, .03)) * act; bot('roar', mx - .42, .03, mz - .05, 1.72 * big * ro, { ...S2, roll: bob(2, 0, .03) + bump(T, st - 1.6, st + .6) * .10 }); bot('mic', mx + 1.02, .03, mz + .18, 1.35 * big, { ...S2, roll: bump(T, st - .6, st + 3) * .07 * Math.sin(T * 12) }); for (let n = 0; n < 4; n++) { const q = ((time * .8 * live + T * .3 + n * .25) % 1); add({ img: 'ring', x: mx + .26 + q * .5, y: .92 - q * .28, z: mz + .1, h: (.2 + q * .75) * act, alpha: 1 - q, shadow: 0, edge: 0 }); } if (cat > .01) bot('conduct', mx - 1.36 * cx, 0, mz + .72, .80, { fold: stand * cat, shadow: cat, roll: bob(5, 0, .05) }); }
          /* every stage ends in a check */
          const sc2 = win(st + 1.5, st + 4.6, 1.3, 1.4) * (nk ? 0 : 1); if (sc2 > .01) bot('stamp', mx + 1.22, .34 * P(T, st + 2.2, st + 2.9) * (1 - P(T, st + 3, st + 3.25)), mz - .62, .98, { fold: stand * sc2, shadow: sc2, sy: 1 - .2 * bump(T, st + 3.2, st + 4.1), bias: .6 });
        }
        if (done > .5 && nk === 0) add({ img: 'mark', x: mx + .98, y: .05, z: mz - .78, h: .62, haze: close * (1 - act) * .5, tint: TINT.paper, fold: 0, roll: .22, pivot: .5, bias: 3 });
        puff(i, mx + 1.4, .05, mz - .5, .5, P(T, st + 3.2, st + 5)); puff(i + 2, mx + .8, .05, mz - .4, .4, P(T, st + 3.3, st + 5.4));
        for (let n = 1; n <= 3; n++) if (T > NEEDS[n].t && T < NEEDS[n + 1].t + 6) {
          const [img, h] = (NEEDS[n].art || [])[i], q = back(P(T, NEEDS[n].t + 1.5 + i * .45, NEEDS[n].t + 3.4 + i * .45)) * (1 - io(P(T, NEEDS[n + 1].t - .9 + i * .45, NEEDS[n + 1].t + .3 + i * .45))) * (1 - L);
          if (q > .004) bot(img, mx, .03 + bob(1.7, i, .02), mz - .1, h * (tall ? 1.22 : 1.5), { fold: stand * q, shadow: cl(q), deep: 2, roll: bob(1.2, i * 2, .025), pivot: 0 });
        }
      }
      /* the finished boss takes off and circles the canvas, then leads the way to the tests */
      if (T > 197 && T < 244) {
        const u = P(T, 198, 203), a = T * .20 + 1.2 + time * .22 * live, go = io(P(T, 233, 242)), [sx0, sz0] = modAt(4), R = tall ? 2.6 : 5.4;
        const x = lerp(lerp(sx0 - O, Math.cos(a) * R, io(u)), BASE.arena - O, go), z = lerp(lerp(sz0, (tall ? -4.6 : -3.5) + Math.sin(a) * 1.5, io(u)), -3.2, go);
        add({ img: wing(time * 7 * live + T * 1.6), x, y: lerp(.5, 2.9, io(u)) * (1 - go) + go * .6 + bob(2, 0, .12), z, h: lerp(1.6, 1.9, u) * back(P(T, 197, 198.5)), sx: go > .02 ? -1 : Math.sin(a) > 0 ? 1 : -1, shadow: .8, deep: 2, bias: 2 });
      }
      /* a runner on the cable, and your hero waiting beside the canvas */
      const ov = Math.max(win(149, 154.5), win(202, 233));
      if (ov > .01) {
        const c = cb[3], q = c && c.path; if (q) { const n = ((time * .10 * live + T * .05) % 1) * (q.length - 1), k2 = Math.floor(n), p = q[k2], r = q[Math.min(q.length - 1, k2 + 1)], f = n - k2; add({ img: 'plug', x: lerp(p[0], r[0], f) - O, y: Math.abs(Math.sin(time * 8)) * .08 * live, z: lerp(p[1], r[1], f) + .04, h: 1.0 * ov, fold: stand, yaw: 0, sx: r[0] < p[0] ? -1 : 1, deep: 2, bias: .5 }); }
        bot(hero, tall ? 2.9 : 1.92, Math.abs(Math.sin(time * 2.6)) * .12 * live, tall ? 5.0 : 4.5, tall ? 1.3 : 1.5, { fold: stand * ov, shadow: ov, sx: -1 });
      }
      { const [nx, nz] = modAt(0); pin('need', nx - O + (tall ? .9 : .1), tall ? 1.6 : 1.9, nz - 1.0); }
      O = 0;
    }

    /* ================================================================ 4. TESTS: fifty small boards */
    if (T > 233 && T < 270) {
      O = BASE.arena;
      const cols = tall ? 5 : 10, rowsN = tall ? 10 : 5, gap = tall ? .72 : .76, BUG: [number, number] = tall ? [3, 6] : [6, 3], bye = io(P(T, 265, 269));
      const at2 = (c: number, r: number) => [(c - (cols - 1) / 2) * gap, (r - (rowsN - 1) / 2) * gap + (tall ? .6 : .55)];
      for (let c = 0; c < cols; c++) for (let r = 0; r < rowsN; r++) {
        const n = c * rowsN + r, [x, z] = at2(c, r), jit = (Math.sin(n * 12.9898) * 43758.5453 % 1 + 1) % 1, bug = c === BUG[0] && r === BUG[1];
        const t0 = 235 + c * (tall ? .5 : .28) + r * (tall ? .12 : .2), land = fall(P(T, t0, t0 + 2.2)); if (land <= 0) continue;
        const f0 = bug ? 250.6 : 245.4 + c * (tall ? .7 : .42) + jit * 1.3, f1 = P(T, f0, f0 + 1.5), f2 = bug ? P(T, 257.2, 258.8) : 0, ph = io(f2 > 0 ? f2 : f1) * PI, show = f2 > 0 ? (ph > PI / 2 ? 'tPass' : 'tFail') : ph > PI / 2 ? (bug ? 'tFail' : 'tPass') : ['tFight', 'tStory', 'tCoins'][n % 3];
        const lift = (1 - land) * 3 + Math.sin((f2 > 0 ? f2 : f1) * PI) * .42 + bye * (2 + jit * 3);
        add({ img: show, board: 1, x, y: .03 + lift, z, h: .70 * (1 - bye), tilt: ph > PI / 2 ? ph - PI : ph, deep: 2, shadow: 1 - bye, bias: -.3 });
        const toy = cl(back(P(T, t0 + 2, t0 + 3.4))) * (1 - bump(T, f0 - .2, f0 + 1.7)) * (1 - bye) * (bug ? 1 - P(T, 250, 251) + P(T, 259, 260) : 1), pass = f1 >= 1, hopS = Math.abs(Math.sin(time * (pass ? 4.2 : 7) + n * 1.7)) * (pass ? .12 : .05) * live;
        if (toy > .02) add({ img: n % 5 === 2 ? hero : 'toy', x: x + Math.sin(time * 2.2 + n) * .06 * live * (pass ? 0 : 1), y: .06 + hopS, z: z + .12, h: (n % 5 === 2 ? .50 : .40) * toy, yaw: face(x, z), fold: stand, sx: n % 2 ? 1 : -1, shadow: .7, bias: .1 });
      }
      /* the boss everyone practises against */
      const b = back(P(T, 239.5, 243)) * (1 - bye); if (b > 0) add({ img: 'dragon', x: tall ? 0 : .2, y: 0, z: tall ? -4.3 : -2.35, h: (tall ? 2.1 : 2.7), fold: b, roll: bob(1.5, 1, .014), pivot: 0, shadow: cl(b), deep: 3 });
      const lv = win(240, 264, 2.2, 2), pull = P(T, 243.4, 244.8); bot('lever2', tall ? -1.9 : -2.9, 0, tall ? 4.9 : 3.0, tall ? 1.15 : 1.25, { fold: stand * lv, shadow: lv, roll: .10 * (1 - pull) - .06 * pull + bump(T, 244.4, 245.6) * .05, pivot: 0 });
      const wt = win(241, 264, 2.2, 2); bot('watch', tall ? 1.9 : 3.0, Math.abs(bob(2.4, 0, .03)), tall ? 4.9 : 3.0, tall ? 1.0 : 1.1, { fold: stand * wt, shadow: wt, sx: -1 });
      /* one board goes wrong, and the bug is caught */
      const [bx, bz] = at2(...BUG), esc = P(T, 251.4, 252.8);
      if (T > 251 && T < 255.2) { const sh = Math.sin(T * 13) * .06; bot('bug', bx + (tall ? -.1 : -.2) * esc, .06 + Math.sin(esc * PI) * .5, bz + .06, 1.0 * back(esc), { fold: stand, roll: sh, pivot: 0, deep: 2, bias: .4 }); }
      const net = win(252.6, 258.4, 1.6, 2); if (net > .01) { const sw = io(P(T, 253.4, 254.9)); bot('net', bx + lerp(1.7, .72, P(T, 252.6, 254.4)), Math.sin(P(T, 253, 255) * PI) * .7, bz + .30, 1.15, { fold: stand * net, shadow: net, roll: lerp(-.35, .28, sw) * (1 - P(T, 255.4, 257)), pivot: 0, sx: 1, bias: .5 }); }
      const jar = back(P(T, 255, 256.4)) * (1 - bye); if (jar > 0) bot('jar', bx - lerp(.2, tall ? .7 : .95, io(P(T, 256.6, 258.4))), .05 + bump(T, 255, 256.4) * .3, bz + .34, .86 * jar, { fold: stand, roll: bob(9, 0, .025) * (1 - P(T, 260, 262)), pivot: 0, deep: 2, bias: .5 });
      for (let i = 0; i < 6; i++) puff(i, bx + Math.cos(i * 1.05) * .5, .1 + (i % 2) * .2, bz + .3 + Math.sin(i * 1.05) * .2, .62, P(T, 254.5 + (i % 3) * .15, 257));
      const ch = win(259, 264); [[-.9, 3.1], [.9, 3.2]].forEach(([x, z], i) => bot(i ? 'cheer' : 'point', x * (tall ? .8 : 1), Math.abs(Math.sin(time * 3 + i)) * .14 * live * ch, z * (tall ? 1.9 : 1), .95, { fold: stand * ch, shadow: ch }));
      for (let i = 0; i < 12; i++) { const q = P(T, 258.5 + (i % 4) * .3, 266); if (q > 0 && q < 1) add({ img: ['star', 'flag', 'coin'][i % 3], x: Math.sin(i * 2.1) * (tall ? 2 : 4) * (.4 + q * .6), y: .3 + Math.sin(q * PI) * (2 + (i % 3) * .5), z: -.4 + Math.cos(i * 1.7) * 1.6, h: .3, roll: q * 7 * (i % 2 ? 1 : -1), shadow: .5 }); }
      O = 0;
    }

    /* ================================================================ 5. SHIPPING: the plan stands up as the game */
    if (T > 262 && T < 304) {
      O = BASE.game;
      const down = io(P(g, 90.5, 94.2)), leap = P(g, 75.8, 81), lp = io(leap) * (1 - down);
      for (const p of PARTS) {
        const u0 = P(T, p.rise[0], p.rise[1]), u = back(u0), r = u * (1 - down), q = cl(r, 0, 1.2), up = p.up, win2 = p.img === 'window';
        const ink = win2 ? P(T, 267.5, 271.5) + P(T, 272, 276) + P(T, 276, 279.5) : 3, a = 1 - P(g, 94.4, 95.2);
        const sway = p.img === 'tree' ? bob(1.1, 0, .012) : p.img === 'dragon' ? bob(1.5, 1, .018) : p.img === 'speakers' ? bob(5.6, 0, .008) : 0, beat = p.img === 'speakers' ? 1 + bob(5.6, 0, .012) * q : 1;
        add({ img: p.img, x: lerp(p.flat[0], up[0] * (tall ? .62 : 1), q), y: .004, z: lerp(p.flat[1], up[1], q), h: lerp(p.flat[2], up[2] * (tall ? .84 : 1) * (tall && win2 ? .9 : 1), q) * beat, fold: cl(r, 0, 1.06), ink, alpha: a, roll: sway * q, pivot: 0, deep: q > .5 ? 2 : 1, edge: q > .03 ? 1 : 0,
          haze: p.img === 'castle' ? .30 * q : p.img === 'lighthouse' ? .08 * q : 0, tint: TINT.yellow, shadow: win2 ? .6 * q : cl(q), bias: 0 });
      }
      /* the hero you chose comes out of the window */
      { const r = cl(back(P(g, 67.4, 71.6))) * (1 - down), hopY = S.hop < 1 ? Math.sin(S.hop * PI) * .75 : 0, a = 1 - P(g, 94.4, 95.2), xx = lerp(0, tall ? .1 : .45, lp), hh = lerp(lerp(1.13, tall ? 1.04 : 1.35, r), tall ? 1.75 : 2.05, tall ? lp * lp : lp);
        add({ img: hero, x: xx, y: .006 + ((tall ? .04 : .16) * Math.sin(leap * PI) + .42 * bump(leap, .5, 1)) * (1 - down) + lp * (tall ? .18 : .12) + (bob(2.1, 0, .05) + .05) * lp + hopY * lp, z: lerp(lerp(.7, .45, r), 2.55, lp), h: hh, fold: cl(r, 0, 1.05), alpha: a, yaw: face(xx, 2, .5) * r, roll: (Math.sin(leap * PI * 2) * .14 + bob(1.3, .5, .022) * lp + (S.hop < 1 ? Math.sin(S.hop * PI * 2) * .16 : 0)) * (1 - down), edge: r > .03 ? 1 : 0, deep: r > .5 ? 2 : 1, shadow: r * (1 - .35 * lp), bias: lp * .2 });
        if (T > 287 && T < 297.5) S.hits.push({ x: xx + O, y: 1.1, z: 2.55, r: .7, kind: 'hop', i: 0 }); }
      const inn = (a: number, b: number) => back(P(g, a, a + 2)) * (1 - io(P(g, b, b + 2.4))), pull = live ? Math.sin(time * 5) * .03 : 0, pw = tall ? .6 : 1;
      const h1 = inn(61.5, 74), h2b = inn(62.5, 74.5), h3 = inn(64, 74);
      bot('haul', -2.3 * pw - .5 * P(g, 63, 70), 0, -.35, .92, { fold: stand * h1, shadow: h1, roll: pull - .05, pivot: 0 }); bot('haul', -4.2 * pw - .5 * P(g, 64, 71), 0, -.6, .86, { fold: stand * h2b, shadow: h2b, roll: -pull - .05, pivot: 0 }); bot('push', .55 + .5 * P(g, 66, 72), 0, -.5, .8, { fold: stand * h3, shadow: h3, roll: pull, pivot: 0 });
      const fly = P(g, 61, 75.5); if (fly > 0 && fly < 1) bot('fly', lerp(5.2, -5.6, fly) * pw, 2.1 + Math.sin(fly * PI) * .9, lerp(1.6, -1.2, fly), .8, { fold: 1, shadow: .3, roll: -.1 });
      const c = back(P(g, 66.5, 72.5)) * (1 - down), c2 = back(P(g, 68, 74)) * (1 - down);
      if (g > 66) { add({ img: 'clouds', x: .3, y: -.05 - 2.6 * (1 - c), z: -6.5, h: 2.7, shadow: 0, haze: .34, tint: TINT.yellow, bias: -3 }); add({ img: 'clouds', x: -.4 + bob(.3, 0, .08), y: -.05 - 1.5 * (1 - c2), z: -1.75, h: 1.12, sx: -1, shadow: 0 }); }
      const fg = back(P(g, 72, 77)) * (1 - io(P(g, 90.5, 93))); if (fg > 0) { add({ img: 'rocks', x: tall ? -1.6 : -2.95, y: -.08 - .9 * (1 - fg), z: 3.3, h: .72, shadow: 0, bias: .2 }); add({ img: 'rocks', x: tall ? 1.9 : 3.0, y: -.08 - .9 * (1 - fg), z: 3.2, h: .64, sx: -1, shadow: 0, bias: .2 }); }
      for (let i = 0; i < 6; i++) puff(i, (i - 2.5) * .8 * pw, .0, 1.9, .75, P(g, 73.4, 77 + i * .3));
      const j = Math.abs(Math.sin(time * 3.1)) * .16 * live, j2 = Math.abs(Math.sin(time * 2.7 + 1)) * .14 * live, g1 = back(P(g, 78, 80.5)) * (1 - io(P(g, 90.5, 92.5))), g2 = back(P(g, 79, 81.5)) * (1 - io(P(g, 91, 93)));
      bot('cheer', tall ? -1.15 : -1.55, j * g1, 2.5, .8, { fold: g1, shadow: g1, sy0: 0 }); bot('pen', tall ? 1.55 : 2.75, j2 * g2, 2.15, .72, { fold: g2, shadow: g2, sy0: 0, sx: -1 });
      const st = P(g, 76.5, 79), top = 2.3 * (tall ? .756 : 1); if (st > 0 && g < 92) bot('sit', (tall ? .75 : 1.2), top - .09 + (1 - st * st) * 4 + P(g, 90.5, 92) * 5, 1.5, .74, { shadow: 0, sx: 1 + .1 * Math.sin(P(g, 79, 80.5) * PI * 2), bias: .3 });
      BITS.forEach((b, i) => { const q = back(P(g, 71 + i * .4, 75 + i * .4)) * (1 - down); if (q <= 0) return; const a = i / 12 * 2 * PI + time * .07 * live, R = 3.5 + (i % 3) * .6; add({ img: b, x: Math.cos(a) * R * (tall ? .5 : 1), y: 2.05 + (i % 4) * .42 + bob(.9, i, .1), z: -.9 + Math.sin(a) * 1.5, h: .34 * q, roll: bob(.6, i * 2, .35), shadow: 0, yaw: 0 }); });
      O = 0;
    }
    /* the crate closes over the game, and the harbour comes in */
    if (T > 299 && T < 335) {
      O = BASE.game;
      for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * PI, q = P(g, 93.6 + (i % 4) * .35, 98.2 + (i % 3) * .5), r = 2.5 - 1.2 * q; puff(i, Math.cos(a) * r, .05 + q * .2, Math.sin(a) * r * .75, 1.15, q); }
      const s = shipAt(T, tall, time, live), rise = out(P(T, 301.5, 306)), k2 = tall ? .62 : 1, sy1 = (1 - rise) * -1.2;
      for (let n = -2; n < 5; n++) {
        add({ img: 'waveB', x: n * 6.6 + Math.sin(time * .5 * live + n) * .12 - .8, y: -.10 + sy1 + bob(1.1, n * 1.3, .04), z: -2.1, h: .46, shadow: 0, edge: 0, haze: .28, over: 1, tint: TINT.yellow, bias: -1 });
        add({ img: 'waveA', x: n * (tall ? 3.3 : 5.2) + Math.sin(time * .7 * live + n * 2 + 1) * .16, y: -.36 + sy1 + bob(1.4, n, .06), z: .95, h: tall ? .62 : .98, shadow: 0, over: 1, bias: .2 });
        add({ img: 'waveB', x: n * 7.4 + 1.9 + Math.sin(time * .9 * live + n * 1.4) * .2, y: -.22 + sy1 * 1.3 + bob(1.7, n * .9, .05), z: 2.3, h: .52, sx: -1, shadow: 0, over: 1, bias: .4 });
      }
      if (s.in > 0) {
        add({ img: 'ship', x: s.x, y: s.y, z: s.z, h: s.h, roll: s.r, pivot: 0, shadow: 0, over: 1, deep: 3 });
        for (let i = 0; i < 6; i++) { const q = ((time * .22 * live + i / 6 + T * .04) % 1); add({ img: 'puff' + (i % 6 + 1), x: s.x + s.fx - q * 1.5, y: s.y + s.fy + q * 1.1, z: s.z - .1, h: (.22 + q * .7) * k2 * s.in * Math.sin(Math.pow(q, .6) * PI), shadow: 0, edge: 0, over: 1 }); }
        const v = back(P(T, 314.6, 317)); if (v > 0) { add({ img: hero, x: s.x + s.hw * .50, y: s.y + s.deck - .02, z: s.z + .12, h: 1.0 * k2 * v, roll: s.r, pivot: 0, shadow: 0, over: 1, deep: 2, bias: .2 }); add({ img: 'sit', x: s.cx, y: s.cy + 1.2 * s.k + (1 - v) * 3, z: s.cz + .05, h: .78 * k2, shadow: 0, roll: s.r, over: 1, bias: .4 }); }
      }
      if (s.hook > .01) add({ img: 'hook', x: s.cx, y: s.hy, z: s.cz + .02, h: tall ? 2.2 : 2.9, shadow: 0, over: 1, bias: .3, roll: s.cr * .6 });
      const gl = P(T, 304, 330); add({ img: 'gull', x: lerp(-5, 6, gl) * k2 + bob(.6, 0, .3), y: 2.5 + bob(1.1, 0, .18), z: -.6, h: .52 * rise, shadow: 0, sx: -1 }); add({ img: 'buoy', x: -1.75 * k2, y: -.12 + sy1 + bob(1.6, 1, .07), z: 1.9, h: .5, roll: bob(1.2, 0, .12), shadow: 0, over: 1, bias: .6 }); add({ img: 'bottle', x: 2.7 * k2, y: -.1 + sy1 + bob(1.5, 3, .07), z: 1.8, h: .42, roll: bob(1.1, 2, .16), shadow: 0, over: 1, bias: .6 });
      O = 0;
    }

    /* ================================================================ 6. PRICING: home, at night */
    if (T > 326 && T < 354 && S.adv.e) {
      O = BASE.home;
      const bye = io(P(T, 346.6, 349.4)), cap = tall ? 1.0 : 1.46, word = 'FRee', W2 = [...word].reduce((a, c) => a + S.adv[c] * cap / S.capH[c], 0), yL = tall ? 1.72 : 1.5; let x = -W2 / 2 + (tall ? 0 : .06);
      [...word].forEach((c, i) => {
        const a = S.adv[c] * cap / S.capH[c], d = P(T, 331.4 + i * .8, 334.2 + i * .8), f = fall(d), sw = Math.sin(T * 2.2 + i) * .05 * (1 - P(T, 336, 341)) + bob(1.1, i * .8, .018), y = yL + (1 - f) * 4 + bye * 4.5 + (i % 2 ? .06 : -.02);
        if (d > 0) { add({ img: 'L' + c, x: x + a / 2, y, z: -.55, h: cap * S.ratio[c], roll: sw, pivot: 1.6, deep: 5, shadow: 0 }); for (const s of [-.28, .28]) add({ img: 'rope', x: x + a / 2 + s * a * .7, y: y + cap * .96, z: -.56, h: 3.2, sx: .5, shadow: 0, edge: 0 }); }
        x += a;
      });
      const dk = win(329.6, 346.4, 3, 2.4), pl = win(336.4, 346, 2, 2), jr = win(339.4, 345.8, 2, 2), hs = win(328.6, 346.8, 3, 2.4);
      add({ img: 'house', x: tall ? 1.35 : 2.3, y: -.04, z: -2.2, h: 1.35, fold: hs, shadow: hs });
      add({ img: 'desk', x: tall ? 0 : .1, y: -.04, z: .25, h: (tall ? 1.62 : 1.86) * (1 + bob(1.3, 0, .004)), fold: dk, shadow: dk, deep: 3, sy0: -.04 });
      bot('lock', tall ? -.98 : -1.62, -.04 + (1 - P(T, 336.4, 338)) * 1.2, 1.1, tall ? .9 : 1.1, { fold: pl, shadow: pl, deep: 3, roll: bump(T, 338, 340) * .12 * Math.sin(T * 6), pivot: 0, sy0: -.04 });
      const jx = tall ? .98 : 1.62; bot('tokens', jx, -.04, 1.15, tall ? .95 : 1.14, { fold: jr, shadow: jr, deep: 3, sy0: -.04, sx: 1 + .04 * bump(T, 341.5, 343) });
      if (T > 340 && T < 347) for (let i = 0; i < 6; i++) { const q = P(T, 340.4 + i * .5, 342.4 + i * .5); if (q > 0 && q < 1) add({ img: 'coin', x: jx + lerp(.95, 0, q), y: lerp(.35, .95, q) + Math.sin(q * PI) * .75, z: 1.2, h: .26, roll: q * 6, shadow: .4, over: 1 }); }
      const hd = win(339.6, 344.6, 1.8, 2); if (hd > .01 && !tall) add({ img: 'palm', x: jx + 1.05, y: -2.2 + 1.75 * hd, z: 1.5, h: 1.6, roll: .25, pivot: 0, shadow: 0, over: 1, bias: .5 });
      const hr = win(334, 346.2); bot(hero, tall ? -1.15 : -.98, -.04, tall ? -.1 : .35, tall ? .95 : 1.0, { fold: hr, shadow: hr, sy0: -.04 });
      O = 0;
    }

    /* ================================================================ the crate again, ready to hand over */
    if (T > 346) {
      O = BASE.home;
      for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * PI + .2, q = P(T, 350.5, 353.4 + (i % 3) * .5), r = 1.2 + 2.2 * out(q); puff(i, Math.cos(a) * r, .02 + q * .3, Math.sin(a) * r * .62 + .5, 1.05, q); }
      const s = P(T, 353, 355), gg = P(T, 354, 356);
      if (s > 0) bot('sit', .1, 1.2 + (1 - s * s) * 4, .1, .92, { sy0: 1.21, shadow: s });
      bot('cheer', tall ? -1.35 : -1.42, Math.abs(Math.sin(time * 3)) * .12 * live, 1.0, .8, { fold: back(gg), shadow: gg, sy0: -.045 });
      const hh = back(P(T, 355, 357)); bot(hero, tall ? 1.25 : 1.72, 0, tall ? .7 : .55, tall ? 1.05 : 1.25, { fold: hh, shadow: hh, sy0: -.045, deep: 2 });
      const wave = io(P(T, 355.4, 358.6)); if (!tall) add({ img: 'palm', x: .92, y: -2.6 + 1.62 * wave, z: 2.4, h: 1.55, yaw: -.1, roll: -.12 + bob(2.4, 0, .07), pivot: 0, shadow: 0, over: 1, bias: .5 });
      [[-1.25, .95, .36, 0], [1.2, 1.05, .32, 4]].forEach(([x, z, h, i]) => add({ img: 'puff' + (i + 1), x, y: -.06, z, h: h * P(T, 351, 353), shadow: 0, edge: 0 }));
      O = 0;
    }

    /* ground */
    let w: (typeof WIPES)[number] | null = null; for (const q of WIPES) if (T >= q[2]) w = q; const wp = w ? P(T, w[2], w[3]) : 0;
    const bg = { uA: 0, uB: 0, uW: 0, c: [0, .75, 0], o: T < 139 ? 0 : T < 234 ? BASE.canvas : T < 268 ? BASE.arena : T < 326 ? BASE.game : BASE.home, uT: time * live, uBurst: P(I, .55, .8), uGrid: P(T, 52, 58), uRay: 1 };
    if (w) { bg.c = [BASE[w[4]], w[5], 0]; if (w[4] === 'plan' && T < 139) bg.c[0] = 0; bg.uA = wp >= 1 ? w[1] : w[0]; bg.uB = w[1]; bg.uW = wp >= 1 ? 0 : wp; if (wp > 0 && w[4] === 'arena') bg.c[0] = BASE.arena; }
    return { cam, px: S.ppx, sprites: sp, rooms, crate, cables: cables(T), bg };
  }

  /* where the ship, the crate and the hook are */
  function shipAt(T: number, tall: boolean, time: number, live: number): Ship {
    const h = tall ? 1.55 : 2.95, asp = S.shipAsp || 2.01, k = tall ? .40 : .64, inn = out(P(T, 303, 310)), go = P(T, 320, 331), goE = go * go * 13, r = Math.sin(time * 1.1) * .018 * live, b = Math.sin(time * 1.4) * .05 * live;
    const x = lerp(tall ? -6 : -10, tall ? 0 : .25, inn) + goE, y = (tall ? -.12 : -.30) + b, z = -.75, deck = h * .262, hw = h * asp / 2;
    const l1 = io(P(T, 310.6, 313)), mv = io(P(T, 312.4, 314.4)), l2 = io(P(T, 314, 316)), up = l1, top = tall ? 2.1 : 3.0, dx = x + h * .13;
    const cy = l2 > 0 ? lerp(top, y + deck, l2) : lerp(0, top, l1), cx = lerp(0, dx, mv), cz = lerp(0, z + .02, mv), hook = P(T, 307.5, 308.5) * (1 - P(T, 318.5, 319.5));
    const ck = lerp(1, k, up), hTop = cy + 1.2 * ck - .12, hy = lerp(lerp(5.4, hTop, io(P(T, 307.5, 310.4))), 5.6, io(P(T, 316.2, 319)));
    return { in: inn, x, y, z, h, hw, deck, r: r * (1 + go), k, up, cx, cy, cz: cz, cr: Math.sin(T * 2.3) * .05 * Math.sin(l1 * PI * .5) * (1 - l2) + (l2 >= 1 ? r : 0), hook, hy, fx: -hw * .80, fy: h * .80 };
  }

  return { S, pose, buildKeys, NOMINAL, FIT, setKnots: (k: [number, string][]) => { KNOTS = k; } };
}
