/**
 * The body's fixed topology: one quad cage of rings round the torso and the limbs, joined by designed patches, the
 * same for every body. `body.ts` places its vertices from a body's measurements and skeleton; nothing here depends on
 * them, so every body has the same vertices, quads, labels and groups, and weights and costume patterns stay valid
 * when the proportions change (round 12, section 3).
 *
 * The parts, in the order their vertices are made:
 * - The torso: 24 columns round the trunk (column j at 15 j degrees from the front toward the figure's left, column 6
 *   the left side, 12 the back, 18 the right side), rings from the hips to the top of the neck. Two rings carry the
 *   shoulder girdle: `t7` runs over the sternal notch, along the clavicles, over the acromions and along the scapular
 *   spines, and `t7b` is the trapezius between it and the neck base `t8`.
 * - The arm holes: on `t6` the columns 5-7 (left) and 17-19 (right) are absent, so rings `t5`-`t7` leave a hole of 4 x 2
 *   quads on each side whose 12 edge vertices (the shoulder patch: armpit below, acromion above) are the arm's first
 *   ring, `arm.<s>:hole`.
 * - The crotch: three midline vertices (front, bottom, back) split the bottom ring `t0` into two 16-gons, each leg's
 *   first ring `leg.<s>:hip`; the pelvis and crotch patch.
 * - The arms: 12 vertices round the bone, `d0`-`d2` the shoulder's bend rings over the deltoid (tilted: the armpit side
 *   lies further down the arm), `m1`-`m2` the upper arm, `e1`-`e3` the elbow's bend rings, `f1`-`f3` the forearm, `w` the wrist opening.
 * - The legs: 16 round the bone, `u1`-`u3` the thigh, `k1`-`k3` the knee's bend rings, `c1`-`c3` the calf, `a1` and the
 *   ankle opening `a2`.
 * - The placeholders, simple closures Task 7 (head, hands) and Task 8 (boots) replace: a head of four rings and a 6 x 6
 *   grid cap on the neck opening, a mitten of three rings and a 3 x 3 cap on each wrist, a foot of five rings bent
 *   forward and a 4 x 4 cap on each ankle. They share the opening rings' vertices, so the whole cage is closed and the
 *   skin group alone opens exactly at the neck, the wrists and the ankles.
 *
 * Ring vertex order: the torso and the neck by column; a limb ring by its angle round the bone from the lateral side
 * (for an arm in the rest pose, the top) toward the front; a right-side ring is its left twin mirrored in x, index for
 * index, so `mirror` pairs every vertex with its twin. Quads are wound outward: the winding is propagated from one quad
 * known to face out, so the whole cage is consistently oriented by construction.
 */
import type { JointName } from '@pof-std/engine-motion';

export const TORSO_SIDES = 24;
export const ARM_SIDES = 12;
export const LEG_SIDES = 16;

/** Region labels, one per vertex; weights.ts gives each its allowed joints. */
export const LABELS = [
  'pelvis', 'abdomen', 'chest', 'neck',
  'shoulder.l', 'upperarm.l', 'elbow.l', 'forearm.l',
  'shoulder.r', 'upperarm.r', 'elbow.r', 'forearm.r',
  'thigh.l', 'knee.l', 'shin.l',
  'thigh.r', 'knee.r', 'shin.r',
  'placeholder-head', 'placeholder-hand.l', 'placeholder-hand.r', 'placeholder-foot.l', 'placeholder-foot.r',
] as const;
export type Label = (typeof LABELS)[number];
const L = (name: Label): number => LABELS.indexOf(name);

/** The triangle groups, in the order the mesh lists them: the skin, then each placeholder. */
export const GROUP_NAMES = ['skin', 'placeholder-head', 'placeholder-hand.l', 'placeholder-hand.r', 'placeholder-foot.l', 'placeholder-foot.r'] as const;
export type GroupName = (typeof GROUP_NAMES)[number];
const G = (name: GroupName): number => GROUP_NAMES.indexOf(name);

/** A cage vertex: the ring (or cap) that places it and its index there, and its region. */
export interface CageVertex {
  readonly ring: string;
  readonly index: number;
  readonly label: number;
}

/** A grid cap closing a ring of 4m vertices: `grid` holds (m+1)^2 vertex ids, row by row; its border is the ring. */
export interface Cap {
  readonly name: string;
  readonly ring: string;
  readonly m: number;
  readonly grid: Int32Array;
}

export interface BodyTopology {
  readonly vertices: readonly CageVertex[];
  /** Four vertex ids per quad, wound outward. */
  readonly quads: Uint32Array;
  readonly quadLabels: Uint8Array;
  /** Per quad, its index in `GROUP_NAMES`. */
  readonly quadGroups: Uint8Array;
  /** Every named ring's vertex ids in ring order (-1 where a torso ring has a hole). */
  readonly rings: ReadonlyMap<string, readonly number[]>;
  /** The rings that place their own vertices (the others, the holes and the hips, are made of torso vertices). */
  readonly ownedRings: readonly string[];
  readonly caps: readonly Cap[];
  /** Each vertex's mirror twin in x (a midline vertex is its own). */
  readonly mirror: Int32Array;
  /** The skin's declared openings, each closed in this cage by a placeholder. */
  readonly openings: readonly { readonly name: string; readonly ring: string }[];
  /** The extra rings where the skin bends, by the joint that bends it, with the limb's rings in order. */
  readonly bendRings: readonly { readonly joint: JointName; readonly limb: string; readonly rings: readonly string[] }[];
  readonly limbRings: ReadonlyMap<string, readonly string[]>;
}

export const TORSO_RINGS = ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7', 't7b', 't8', 'n1', 'n2'] as const;
export const ARM_RINGS = ['d0', 'd1', 'd2', 'm1', 'm2', 'e1', 'e2', 'e3', 'f1', 'f2', 'f3', 'w'] as const;
export const LEG_RINGS = ['u1', 'u2', 'u3', 'k1', 'k2', 'k3', 'c1', 'c2', 'c3', 'a1', 'a2'] as const;
export const HEAD_RINGS = ['h1', 'h2', 'h3', 'h4'] as const;
export const HAND_RINGS = ['p1', 'p2', 'p3'] as const;
export const FOOT_RINGS = ['f1', 'f2', 'f3', 'f4', 'f5'] as const;
/** The torso columns each arm hole removes from ring `t6`. */
export const HOLE_COLUMNS = { l: [5, 6, 7], r: [17, 18, 19] } as const;

const TORSO_LABEL: Record<(typeof TORSO_RINGS)[number], Label> = {
  t0: 'pelvis', t1: 'pelvis', t2: 'abdomen', t3: 'abdomen', t4: 'chest', t5: 'chest', t6: 'chest', t7: 'chest', t7b: 'chest', t8: 'neck', n1: 'neck', n2: 'neck',
};
/** The label of the quads between a torso ring and the next. */
const TORSO_BAND_LABEL: Label[] = ['pelvis', 'abdomen', 'abdomen', 'chest', 'chest', 'chest', 'chest', 'chest', 'neck', 'neck', 'neck'];
const armLabel = (ring: string, s: 'l' | 'r'): Label =>
  (ring.startsWith('d') ? `shoulder.${s}` : ring.startsWith('m') ? `upperarm.${s}` : ring.startsWith('e') ? `elbow.${s}` : `forearm.${s}`) as Label;
const legLabel = (ring: string, s: 'l' | 'r'): Label => (ring.startsWith('u') ? `thigh.${s}` : ring.startsWith('k') ? `knee.${s}` : `shin.${s}`) as Label;

/** The hole's 12 torso vertices in arm-ring order (top, front, armpit, back), as [ring, column] for the left side. */
const HOLE_LEFT: readonly [string, number][] = [
  ['t7', 6], ['t7', 5], ['t7', 4], ['t6', 4], ['t5', 4], ['t5', 5], ['t5', 6], ['t5', 7], ['t5', 8], ['t6', 8], ['t7', 8], ['t7', 7],
];
const mirrorColumn = (j: number): number => (TORSO_SIDES - j) % TORSO_SIDES;

function build(): BodyTopology {
  const vertices: CageVertex[] = [];
  const quads: number[] = [];
  const quadLabels: number[] = [];
  const quadGroups: number[] = [];
  const rings = new Map<string, number[]>();
  const owned: string[] = [];
  const caps: Cap[] = [];

  const vertex = (ring: string, index: number, label: number): number => {
    vertices.push({ ring, index, label });
    return vertices.length - 1;
  };
  const ownRing = (name: string, n: number, label: (k: number) => number, absent: readonly number[] = []): number[] => {
    const ids = Array.from({ length: n }, (_, k) => (absent.includes(k) ? -1 : vertex(name, k, label(k))));
    rings.set(name, ids);
    owned.push(name);
    return ids;
  };
  const quad = (a: number, b: number, c: number, d: number, label: number, group: number): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    quads.push(a, b, c, d);
    quadLabels.push(label);
    quadGroups.push(group);
  };
  /** Quads between two closed rings of equal length; a quad touching an absent vertex is left out (a hole). */
  const band = (a: readonly number[], b: readonly number[], label: number, group: number): void => {
    if (a.length !== b.length) throw new Error(`topology: band of ${a.length} and ${b.length}`);
    for (let k = 0; k < a.length; k++) quad(a[k], a[(k + 1) % a.length], b[(k + 1) % a.length], b[k], label, group);
  };
  /** Closes a ring of 4m vertices with an m x m grid; `offset` turns the grid's corners round the ring. */
  const cap = (name: string, ringName: string, m: number, offset: number, label: number, group: number): void => {
    const ring = rings.get(ringName)!;
    if (ring.length !== 4 * m) throw new Error(`topology: cap ${name} needs ${4 * m} ring vertices`);
    const n = m + 1;
    const grid = new Int32Array(n * n).fill(-1);
    // The border walk: along row 0, up column m, back along row m, down column 0.
    const walk: [number, number][] = [];
    for (let i = 0; i < m; i++) walk.push([0, i]);
    for (let i = 0; i < m; i++) walk.push([i, m]);
    for (let i = m; i > 0; i--) walk.push([m, i]);
    for (let i = m; i > 0; i--) walk.push([i, 0]);
    for (let k = 0; k < 4 * m; k++) {
      const [r, c] = walk[(k + offset) % (4 * m)];
      grid[r * n + c] = ring[k];
    }
    for (let r = 1; r < m; r++) for (let c = 1; c < m; c++) grid[r * n + c] = vertex(name, r * n + c, label);
    for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) quad(grid[r * n + c], grid[r * n + c + 1], grid[(r + 1) * n + c + 1], grid[(r + 1) * n + c], label, group);
    caps.push({ name, ring: ringName, m, grid });
  };

  const skin = G('skin');
  // The torso, ring by ring; the hole vertices are labelled as the shoulder patch.
  const holeLabel = (ring: string, j: number): number => {
    for (const s of ['l', 'r'] as const) {
      if (HOLE_LEFT.some(([r, c]) => r === ring && (s === 'l' ? c : mirrorColumn(c)) === j)) return L(`shoulder.${s}`);
    }
    return -1;
  };
  const torso = TORSO_RINGS.map((name) =>
    ownRing(`torso:${name}`, TORSO_SIDES, (j) => {
      const h = holeLabel(name, j);
      return h >= 0 ? h : L(TORSO_LABEL[name]);
    }, name === 't6' ? [...HOLE_COLUMNS.l, ...HOLE_COLUMNS.r] : []),
  );
  for (let i = 0; i + 1 < torso.length; i++) band(torso[i], torso[i + 1], L(TORSO_BAND_LABEL[i]), skin);

  // The crotch: front, bottom, back on the midline.
  const crotch = ownRing('crotch', 3, () => L('pelvis'));
  const t0 = torso[0];
  const hip = {
    l: [t0[0], ...t0.slice(1, 12), t0[12], crotch[2], crotch[1], crotch[0]],
    r: [t0[0], ...Array.from({ length: 11 }, (_, k) => t0[23 - k]), t0[12], crotch[2], crotch[1], crotch[0]],
  };
  const torsoRing = (name: string): number[] => rings.get(`torso:${name}`)!;
  const hole = {
    l: HOLE_LEFT.map(([r, c]) => torsoRing(r)[c]),
    r: HOLE_LEFT.map(([r, c]) => torsoRing(r)[mirrorColumn(c)]),
  };

  const limbRings = new Map<string, string[]>();
  for (const s of ['l', 'r'] as const) {
    // The arm, from the hole.
    rings.set(`arm.${s}:hole`, hole[s]);
    let prev = hole[s];
    for (const r of ARM_RINGS) {
      const ids = ownRing(`arm.${s}:${r}`, ARM_SIDES, () => L(armLabel(r, s)));
      band(prev, ids, L(armLabel(r, s)), skin);
      prev = ids;
    }
    limbRings.set(`arm.${s}`, ['hole', ...ARM_RINGS].map((r) => `arm.${s}:${r}`));
    // The leg, from the hip 16-gon.
    rings.set(`leg.${s}:hip`, hip[s]);
    prev = hip[s];
    for (const r of LEG_RINGS) {
      const ids = ownRing(`leg.${s}:${r}`, LEG_SIDES, () => L(legLabel(r, s)));
      band(prev, ids, L(legLabel(r, s)), skin);
      prev = ids;
    }
    limbRings.set(`leg.${s}`, LEG_RINGS.map((r) => `leg.${s}:${r}`));
  }

  // The placeholders, after every skin quad (so a fine vertex on an opening takes the skin's label).
  const head = G('placeholder-head');
  let prev = torsoRing('n2');
  for (const r of HEAD_RINGS) {
    const ids = ownRing(`head:${r}`, TORSO_SIDES, () => L('placeholder-head'));
    band(prev, ids, L('placeholder-head'), head);
    prev = ids;
  }
  cap('head:cap', 'head:h4', 6, 3, L('placeholder-head'), head);
  for (const s of ['l', 'r'] as const) {
    const lab = L(`placeholder-hand.${s}`);
    const grp = G(`placeholder-hand.${s}`);
    prev = rings.get(`arm.${s}:w`)!;
    for (const r of HAND_RINGS) {
      const ids = ownRing(`hand.${s}:${r}`, ARM_SIDES, () => lab);
      band(prev, ids, lab, grp);
      prev = ids;
    }
    cap(`hand.${s}:cap`, `hand.${s}:p3`, 3, 1, lab, grp);
  }
  for (const s of ['l', 'r'] as const) {
    const lab = L(`placeholder-foot.${s}`);
    const grp = G(`placeholder-foot.${s}`);
    prev = rings.get(`leg.${s}:a2`)!;
    for (const r of FOOT_RINGS) {
      const ids = ownRing(`foot.${s}:${r}`, LEG_SIDES, () => lab);
      band(prev, ids, lab, grp);
      prev = ids;
    }
    cap(`foot.${s}:cap`, `foot.${s}:f5`, 4, 2, lab, grp);
  }

  const q = Uint32Array.from(quads);
  orient(q, vertices.length);
  const mirror = mirrorMap(vertices, rings, caps);
  // Group the quads: the skin first, then each placeholder, keeping their order inside a group.
  const order = Array.from({ length: quadLabels.length }, (_, i) => i).sort((a, b) => quadGroups[a] - quadGroups[b] || a - b);
  const sortedQuads = new Uint32Array(q.length);
  order.forEach((from, to) => sortedQuads.set(q.subarray(from * 4, from * 4 + 4), to * 4));

  return {
    vertices: Object.freeze(vertices),
    quads: sortedQuads,
    quadLabels: Uint8Array.from(order, (i) => quadLabels[i]),
    quadGroups: Uint8Array.from(order, (i) => quadGroups[i]),
    rings,
    ownedRings: Object.freeze(owned),
    caps: Object.freeze(caps),
    mirror,
    openings: Object.freeze([
      { name: 'neck', ring: 'torso:n2' },
      { name: 'wrist.l', ring: 'arm.l:w' },
      { name: 'wrist.r', ring: 'arm.r:w' },
      { name: 'ankle.l', ring: 'leg.l:a2' },
      { name: 'ankle.r', ring: 'leg.r:a2' },
    ]),
    bendRings: Object.freeze([
      { joint: 'upperarm.l', limb: 'arm.l', rings: ['arm.l:hole', 'arm.l:d0', 'arm.l:d1'] },
      { joint: 'upperarm.r', limb: 'arm.r', rings: ['arm.r:hole', 'arm.r:d0', 'arm.r:d1'] },
      { joint: 'forearm.l', limb: 'arm.l', rings: ['arm.l:e1', 'arm.l:e2', 'arm.l:e3'] },
      { joint: 'forearm.r', limb: 'arm.r', rings: ['arm.r:e1', 'arm.r:e2', 'arm.r:e3'] },
      { joint: 'shin.l', limb: 'leg.l', rings: ['leg.l:k1', 'leg.l:k2', 'leg.l:k3'] },
      { joint: 'shin.r', limb: 'leg.r', rings: ['leg.r:k1', 'leg.r:k2', 'leg.r:k3'] },
    ] as const),
    limbRings,
  };
}

/**
 * Winds every quad consistently with the first, which is the torso's front quad between `t0` and `t1` at column 0:
 * (t0[0], t0[1], t1[1], t1[0]) runs counter-clockwise seen from the front, so it faces out, and every quad that shares
 * an edge with an outward quad must run that edge the other way. Throws on a cage that is not a closed, orientable
 * surface (an edge not shared by exactly two quads).
 */
function orient(q: Uint32Array, vertexCount: number): void {
  const n = q.length / 4;
  const edgeQuads = new Map<number, number[]>();
  const key = (a: number, b: number): number => Math.min(a, b) * vertexCount + Math.max(a, b);
  for (let f = 0; f < n; f++) {
    for (let k = 0; k < 4; k++) {
      const e = key(q[f * 4 + k], q[f * 4 + ((k + 1) % 4)]);
      edgeQuads.set(e, [...(edgeQuads.get(e) ?? []), f]);
    }
  }
  for (const [e, fs] of edgeQuads) if (fs.length !== 2) throw new Error(`topology: edge ${Math.floor(e / vertexCount)}-${e % vertexCount} is used by ${fs.length} quads`);
  const runs = (f: number, a: number, b: number): boolean => {
    for (let k = 0; k < 4; k++) if (q[f * 4 + k] === a && q[f * 4 + ((k + 1) % 4)] === b) return true;
    return false;
  };
  const done = new Uint8Array(n);
  done[0] = 1;
  const queue = [0];
  while (queue.length > 0) {
    const f = queue.shift()!;
    for (let k = 0; k < 4; k++) {
      const a = q[f * 4 + k];
      const b = q[f * 4 + ((k + 1) % 4)];
      const g = edgeQuads.get(key(a, b))!.find((x) => x !== f)!;
      if (done[g]) {
        if (runs(g, a, b)) throw new Error(`topology: quads ${f} and ${g} cannot be wound alike`);
        continue;
      }
      if (runs(g, a, b)) {
        const [x, y, z, w] = q.subarray(g * 4, g * 4 + 4);
        q.set([x, w, z, y], g * 4);
      }
      done[g] = 1;
      queue.push(g);
    }
  }
  if (!done.every((d) => d === 1)) throw new Error('topology: the cage is not one connected surface');
}

/** Each vertex's twin: torso column j with column 24 - j, a right ring's index k with the left ring's, a cap cell with its twin cap's. */
function mirrorMap(vertices: readonly CageVertex[], rings: ReadonlyMap<string, readonly number[]>, caps: readonly Cap[]): Int32Array {
  const out = new Int32Array(vertices.length).fill(-1);
  const twinName = (name: string): string => name.replace(/\.l:/, '.R:').replace(/\.r:/, '.l:').replace('.R:', '.r:');
  vertices.forEach((v, i) => {
    if (v.ring.startsWith('torso:')) out[i] = rings.get(v.ring)![mirrorColumn(v.index)];
    else if (v.ring === 'crotch') out[i] = i;
    else if (caps.some((c) => c.name === v.ring)) out[i] = caps.find((c) => c.name === twinName(v.ring))!.grid[v.index];
    else out[i] = rings.get(twinName(v.ring))![v.index];
  });
  // The head cap's twin is itself: its grid column c pairs with m - c.
  const head = caps.find((c) => c.name === 'head:cap')!;
  const n = head.m + 1;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) out[head.grid[r * n + c]] = head.grid[r * n + (head.m - c)];
  return out;
}

/** The body's topology, built once. */
export const BODY_TOPOLOGY: BodyTopology = build();
