/**
 * The picture review's fixed set (3D trial, phase 3): twenty views and three moving sequences, the same in both
 * looks, committed as `standard/trials/phase3/review-views.json` before any art tuning. This module reads and
 * checks that file, and resolves a view to a camera pose once the anchors are known: a view names an anchor, the world
 * generator resolves each anchor to a point on the ground and a facing (the cook writes it into `world.json` as a
 * teleport), and `resolveReviewView` applies the set's offsets and heights to it. Pure: the caller supplies the anchors
 * and the ground.
 *
 * Why the checks: the set is the yardstick the two looks are judged by, so its shape (how many views of each
 * kind, how many at a player's eye height) is fixed here and a change to the file that breaks it is refused.
 */
import type { CameraPose } from '@pof-std/engine-stream';
import { CAMERA } from './views.ts';

export const REVIEW_SET_FORMAT = 'pof.trial-review-set/1';

/** The kinds of view, with how many of each the set holds. Twenty in all. */
export const REVIEW_GROUP_COUNTS = {
  landscape: 4,
  town: 4,
  material: 3,
  river: 3,
  shadow: 2,
  transition: 2,
  character: 2,
} as const;
export type ReviewGroup = keyof typeof REVIEW_GROUP_COUNTS;
export const REVIEW_VIEW_COUNT = 20;
/** At least this many views stand at a player's eye height. */
export const REVIEW_PLAYER_VIEWS_MIN = 10;
export const REVIEW_SEQUENCE_COUNT = 3;

/** Which part of the world generator resolves an anchor. */
export const REVIEW_ANCHOR_SOURCES = ['town', 'terrain', 'rocks', 'river', 'figure'] as const;
export type ReviewAnchorSource = (typeof REVIEW_ANCHOR_SOURCES)[number];

export interface ReviewAnchor {
  source: ReviewAnchorSource;
  /** True when the pilot region must contain this anchor. */
  pilot: boolean;
  /** Where the anchor is, in words the generator's author resolves. */
  meaning: string;
  /** What the anchor faces: the forward axis of its offsets. */
  facing: string;
}

/** Metres above the ground at the point, or the player's eye height. */
export type ReviewHeight = 'player' | number;

/** A point: an anchor, an offset `[right, forward]` in its frame (default `[0, 0]`), and a height above the ground there. */
export interface ReviewTarget {
  anchor: string;
  offset?: [number, number];
  height: number;
}

export interface ReviewView {
  id: string;
  group: ReviewGroup;
  anchor: string;
  offset: [number, number];
  height: ReviewHeight;
  lookAt: ReviewTarget;
  /** The simulation tick (60 per second) the view is taken at; it fixes the water's time. */
  tick: number;
  /** What the view is there to show. */
  shows: string;
}

export interface ReviewRouteSequence {
  id: string;
  kind: 'route';
  route: string;
  fromMetres: number;
  seconds: number;
  /** Metres per second. */
  speed: number;
  shows: string;
}

export interface ReviewArcSequence {
  id: string;
  kind: 'arc';
  anchor: string;
  radius: number;
  fromDegrees: number;
  toDegrees: number;
  height: ReviewHeight;
  lookAt: ReviewTarget;
  seconds: number;
  shows: string;
}

export type ReviewSequence = ReviewRouteSequence | ReviewArcSequence;

export interface ReviewSet {
  format: typeof REVIEW_SET_FORMAT;
  playerHeight: number;
  anchors: Record<string, ReviewAnchor>;
  views: ReviewView[];
  sequences: ReviewSequence[];
  /** Phase 2 view ids kept as the before-and-after pictures. */
  before: string[];
}

export type ReviewSetResult = { ok: true; value: ReviewSet } | { ok: false; errors: string[] };

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isPair(v: unknown): v is [number, number] {
  return Array.isArray(v) && v.length === 2 && isFiniteNumber(v[0]) && isFiniteNumber(v[1]);
}

/**
 * Checks a parsed review set and returns it typed, or every problem found. It never throws on bad input.
 * `note` and `arcNote` are free text for a reader and are not kept.
 */
export function parseReviewSet(input: unknown): ReviewSetResult {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ['the review set is not an object'] };
  if (input.format !== REVIEW_SET_FORMAT) errors.push(`format is ${JSON.stringify(input.format)}, expected ${REVIEW_SET_FORMAT}`);
  if (!isFiniteNumber(input.playerHeight) || input.playerHeight <= 0) errors.push('playerHeight must be a positive number');

  const anchors: Record<string, ReviewAnchor> = {};
  if (!isRecord(input.anchors)) errors.push('anchors must be an object');
  else {
    for (const [id, a] of Object.entries(input.anchors)) {
      if (!ID.test(id)) errors.push(`anchor ${JSON.stringify(id)}: not a slug`);
      if (!isRecord(a)) { errors.push(`anchor ${id}: not an object`); continue; }
      const source = a.source;
      if (typeof source !== 'string' || !(REVIEW_ANCHOR_SOURCES as readonly string[]).includes(source)) {
        errors.push(`anchor ${id}: source must be one of ${REVIEW_ANCHOR_SOURCES.join(', ')}`);
        continue;
      }
      if (typeof a.pilot !== 'boolean') { errors.push(`anchor ${id}: pilot must be true or false`); continue; }
      if (typeof a.meaning !== 'string' || a.meaning === '') { errors.push(`anchor ${id}: meaning is missing`); continue; }
      if (typeof a.facing !== 'string' || a.facing === '') { errors.push(`anchor ${id}: facing is missing`); continue; }
      anchors[id] = { source: source as ReviewAnchorSource, pilot: a.pilot, meaning: a.meaning, facing: a.facing };
    }
  }
  const knownAnchor = (where: string, id: unknown): id is string => {
    if (typeof id === 'string' && Object.hasOwn(anchors, id)) return true;
    errors.push(`${where}: anchor ${JSON.stringify(id)} is not declared`);
    return false;
  };
  const height = (where: string, v: unknown): v is ReviewHeight => {
    if (v === 'player' || (isFiniteNumber(v) && v > 0)) return true;
    errors.push(`${where}: height must be "player" or a positive number`);
    return false;
  };
  const target = (where: string, v: unknown): ReviewTarget | undefined => {
    if (!isRecord(v)) { errors.push(`${where}: lookAt must be an object`); return undefined; }
    const okAnchor = knownAnchor(`${where} lookAt`, v.anchor);
    const okHeight = isFiniteNumber(v.height) && v.height >= 0;
    if (!okHeight) errors.push(`${where}: lookAt.height must be a number of at least 0`);
    const okOffset = v.offset === undefined || isPair(v.offset);
    if (!okOffset) errors.push(`${where}: lookAt.offset must be [right, forward]`);
    if (!okAnchor || !okHeight || !okOffset) return undefined;
    const t: ReviewTarget = { anchor: v.anchor as string, height: v.height as number };
    if (v.offset !== undefined) t.offset = v.offset as [number, number];
    return t;
  };

  const views: ReviewView[] = [];
  const ids = new Set<string>();
  const uniqueId = (where: string, id: unknown): id is string => {
    if (typeof id !== 'string' || !ID.test(id)) { errors.push(`${where}: id ${JSON.stringify(id)} is not a slug`); return false; }
    if (ids.has(id)) { errors.push(`${where}: id ${id} is used twice`); return false; }
    ids.add(id);
    return true;
  };
  if (!Array.isArray(input.views)) errors.push('views must be an array');
  else {
    input.views.forEach((v: unknown, i: number) => {
      const where = `view ${i}`;
      if (!isRecord(v)) { errors.push(`${where}: not an object`); return; }
      const okId = uniqueId(where, v.id);
      const name = okId ? `view ${v.id as string}` : where;
      const okGroup = typeof v.group === 'string' && Object.hasOwn(REVIEW_GROUP_COUNTS, v.group);
      if (!okGroup) errors.push(`${name}: group must be one of ${Object.keys(REVIEW_GROUP_COUNTS).join(', ')}`);
      const okAnchor = knownAnchor(name, v.anchor);
      const okOffset = isPair(v.offset);
      if (!okOffset) errors.push(`${name}: offset must be [right, forward]`);
      const okHeight = height(name, v.height);
      const look = target(name, v.lookAt);
      const okTick = Number.isInteger(v.tick) && (v.tick as number) >= 0;
      if (!okTick) errors.push(`${name}: tick must be an integer of at least 0`);
      const okShows = typeof v.shows === 'string' && v.shows !== '';
      if (!okShows) errors.push(`${name}: shows is missing`);
      if (okId && okGroup && okAnchor && okOffset && okHeight && look !== undefined && okTick && okShows) {
        views.push({
          id: v.id as string,
          group: v.group as ReviewGroup,
          anchor: v.anchor as string,
          offset: v.offset as [number, number],
          height: v.height as ReviewHeight,
          lookAt: look,
          tick: v.tick as number,
          shows: v.shows as string,
        });
      }
    });
  }

  const sequences: ReviewSequence[] = [];
  if (!Array.isArray(input.sequences)) errors.push('sequences must be an array');
  else {
    input.sequences.forEach((q: unknown, i: number) => {
      const where = `sequence ${i}`;
      if (!isRecord(q)) { errors.push(`${where}: not an object`); return; }
      const okId = uniqueId(where, q.id);
      const name = okId ? `sequence ${q.id as string}` : where;
      const okSeconds = isFiniteNumber(q.seconds) && q.seconds > 0;
      if (!okSeconds) errors.push(`${name}: seconds must be positive`);
      const okShows = typeof q.shows === 'string' && q.shows !== '';
      if (!okShows) errors.push(`${name}: shows is missing`);
      if (q.kind === 'route') {
        const okRoute = typeof q.route === 'string' && ID.test(q.route);
        if (!okRoute) errors.push(`${name}: route must be a route id`);
        const okFrom = isFiniteNumber(q.fromMetres) && q.fromMetres >= 0;
        if (!okFrom) errors.push(`${name}: fromMetres must be at least 0`);
        const okSpeed = isFiniteNumber(q.speed) && q.speed > 0;
        if (!okSpeed) errors.push(`${name}: speed must be positive`);
        if (okId && okSeconds && okShows && okRoute && okFrom && okSpeed) {
          sequences.push({ id: q.id as string, kind: 'route', route: q.route as string, fromMetres: q.fromMetres as number, seconds: q.seconds as number, speed: q.speed as number, shows: q.shows as string });
        }
      } else if (q.kind === 'arc') {
        const okAnchor = knownAnchor(name, q.anchor);
        const okRadius = isFiniteNumber(q.radius) && q.radius > 0;
        if (!okRadius) errors.push(`${name}: radius must be positive`);
        const okDegrees = isFiniteNumber(q.fromDegrees) && isFiniteNumber(q.toDegrees) && q.fromDegrees !== q.toDegrees;
        if (!okDegrees) errors.push(`${name}: fromDegrees and toDegrees must be two different numbers`);
        const okHeight = height(name, q.height);
        const look = target(name, q.lookAt);
        if (okId && okSeconds && okShows && okAnchor && okRadius && okDegrees && okHeight && look !== undefined) {
          sequences.push({
            id: q.id as string,
            kind: 'arc',
            anchor: q.anchor as string,
            radius: q.radius as number,
            fromDegrees: q.fromDegrees as number,
            toDegrees: q.toDegrees as number,
            height: q.height as ReviewHeight,
            lookAt: look,
            seconds: q.seconds as number,
            shows: q.shows as string,
          });
        }
      } else {
        errors.push(`${name}: kind must be "route" or "arc"`);
      }
    });
  }

  const before: string[] = [];
  if (!Array.isArray(input.before) || !input.before.every((b: unknown) => typeof b === 'string' && ID.test(b))) errors.push('before must be a list of view ids');
  else before.push(...(input.before as string[]));

  // The set's shape. Counted only over entries that were themselves sound, so one bad view is reported once.
  if (errors.length === 0) {
    if (views.length !== REVIEW_VIEW_COUNT) errors.push(`the set holds ${views.length} views, expected ${REVIEW_VIEW_COUNT}`);
    for (const [group, want] of Object.entries(REVIEW_GROUP_COUNTS)) {
      const have = views.filter((v) => v.group === group).length;
      if (have !== want) errors.push(`group ${group} holds ${have} views, expected ${want}`);
    }
    const player = views.filter((v) => v.height === 'player').length;
    if (player < REVIEW_PLAYER_VIEWS_MIN) errors.push(`${player} views stand at the player's height, fewer than ${REVIEW_PLAYER_VIEWS_MIN}`);
    if (sequences.length !== REVIEW_SEQUENCE_COUNT) errors.push(`the set holds ${sequences.length} sequences, expected ${REVIEW_SEQUENCE_COUNT}`);
    if (before.length !== 3) errors.push(`before holds ${before.length} view ids, expected the three phase 2 pictures`);
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: { format: REVIEW_SET_FORMAT, playerHeight: input.playerHeight as number, anchors, views, sequences, before } };
}

/** The anchors a view or sequence needs: its own and its target's. */
export function anchorsOf(entry: ReviewView | ReviewSequence): string[] {
  if ('kind' in entry && entry.kind === 'route') return [];
  const e = entry as ReviewView | ReviewArcSequence;
  return e.anchor === e.lookAt.anchor ? [e.anchor] : [e.anchor, e.lookAt.anchor];
}

/** The views that can be taken inside the pilot region: every anchor they need is a pilot anchor. */
export function pilotViews(set: ReviewSet): ReviewView[] {
  return set.views.filter((v) => anchorsOf(v).every((a) => set.anchors[a].pilot));
}

// ---------------------------------------------------------------------------------------------------------------
// Resolution: a view and an anchor map to a camera pose (the words of the set's `note` and `arcNote`).

/** A resolved anchor, as the cook writes it into `world.json` as a teleport: a point on the ground and a facing. */
export interface AnchorPose { x: number; y: number; z: number; yaw: number }

/** The height of the cooked ground at a world position. */
export type Ground = (x: number, z: number) => number;

/**
 * The point an offset `[right, forward]` in metres reaches from an anchor. Forward is the facing (yaw 0 looks toward
 * +z, positive yaw turns toward +x: the direction is (sin yaw, cos yaw)). Right is the right hand of someone at the
 * anchor looking along it: in the trial's right-handed, Y-up frame that is (-cos yaw, sin yaw), so facing +z the right
 * hand points to -x. It is the side the renderer draws on the right of the picture (`lookTo`'s side vector).
 */
export function anchorPoint(a: AnchorPose, offset: readonly [number, number]): { x: number; z: number } {
  const [right, forward] = offset;
  const s = Math.sin(a.yaw);
  const c = Math.cos(a.yaw);
  return { x: a.x - right * c + forward * s, z: a.z + right * s + forward * c };
}

function anchorOf(where: string, anchors: ReadonlyMap<string, AnchorPose>, id: string): AnchorPose {
  const a = anchors.get(id);
  if (a === undefined) throw new RangeError(`${where}: the world has no anchor '${id}'`);
  return a;
}

function groundAt(where: string, ground: Ground, p: { x: number; z: number }): number {
  const g = ground(p.x, p.z);
  if (!Number.isFinite(g)) throw new RangeError(`${where}: the ground at (${p.x}, ${p.z}) is not a number`);
  return g;
}

/** A camera at an anchor plus an offset, `height` above the ground there, looking at `lookAt`, with the reference lens. */
function poseAt(
  set: ReviewSet, where: string, anchors: ReadonlyMap<string, AnchorPose>, ground: Ground,
  eye: { anchor: string; offset: readonly [number, number]; height: ReviewHeight }, lookAt: ReviewTarget,
): CameraPose {
  const at = anchorPoint(anchorOf(where, anchors, eye.anchor), eye.offset);
  const to = anchorPoint(anchorOf(where, anchors, lookAt.anchor), lookAt.offset ?? [0, 0]);
  const height = eye.height === 'player' ? set.playerHeight : eye.height;
  if (!(height > 0)) throw new RangeError(`${where}: the camera would stand below the ground (height ${height})`);
  const y = groundAt(where, ground, at) + height;
  const ty = groundAt(where, ground, to) + lookAt.height;
  const dx = to.x - at.x;
  const dz = to.z - at.z;
  const flat = Math.hypot(dx, dz);
  if (flat < 1e-9 && Math.abs(ty - y) < 1e-9) throw new RangeError(`${where}: the camera stands at the point it looks at`);
  return { x: at.x, y, z: at.z, yaw: Math.atan2(dx, dz), pitch: Math.atan2(ty - y, flat), fovY: CAMERA.fovY, near: CAMERA.near, far: CAMERA.far };
}

/**
 * The camera pose of a view: it stands at its anchor moved by its offset, at the ground there plus its height
 * (`'player'` is the set's `playerHeight`), and looks at the target (the target anchor moved by the target's offset,
 * at the ground there plus the target's height). The lens is phase 2's reference camera (`CAMERA`). Throws naming the
 * view for an anchor `anchors` lacks (the world was cooked before that anchor's source was resolved), a camera that
 * would stand below the ground, a ground that is not a number, and a camera standing at the point it looks at.
 */
export function resolveReviewView(set: ReviewSet, view: ReviewView, anchors: ReadonlyMap<string, AnchorPose>, ground: Ground): CameraPose {
  return poseAt(set, `view ${view.id}`, anchors, ground, view, view.lookAt);
}

const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The poses of the views `ids` names (default every view, in the set's order), and the ones that cannot be resolved with why. */
export function resolveReviewViews(
  set: ReviewSet, anchors: ReadonlyMap<string, AnchorPose>, ground: Ground, ids?: readonly string[],
): { resolved: { id: string; pose: CameraPose }[]; failed: { id: string; reason: string }[] } {
  const resolved: { id: string; pose: CameraPose }[] = [];
  const failed: { id: string; reason: string }[] = [];
  for (const id of ids ?? set.views.map((v) => v.id)) {
    const view = set.views.find((v) => v.id === id);
    if (view === undefined) { failed.push({ id, reason: `the review set has no view '${id}'` }); continue; }
    try {
      resolved.push({ id, pose: resolveReviewView(set, view, anchors, ground) });
    } catch (e) {
      failed.push({ id, reason: reason(e) });
    }
  }
  return { resolved, failed };
}

/**
 * An arc sequence as `frames` poses at a constant angular speed, from `fromDegrees` to `toDegrees` inclusive. The camera
 * stays on the circle of `radius` around its anchor: at 0 degrees it stands in front of the anchor, on its facing, and
 * positive degrees go to the anchor's right, so the angle `a` is the offset `[radius sin a, radius cos a]`.
 */
export function resolveReviewArc(set: ReviewSet, seq: ReviewArcSequence, anchors: ReadonlyMap<string, AnchorPose>, ground: Ground, frames: number): CameraPose[] {
  const where = `sequence ${seq.id}`;
  if (!Number.isInteger(frames) || frames < 2) throw new RangeError(`${where}: frames must be an integer of at least 2, not ${frames}`);
  const out: CameraPose[] = [];
  for (let i = 0; i < frames; i++) {
    const a = ((seq.fromDegrees + ((seq.toDegrees - seq.fromDegrees) * i) / (frames - 1)) * Math.PI) / 180;
    out.push(poseAt(set, where, anchors, ground, { anchor: seq.anchor, offset: [seq.radius * Math.sin(a), seq.radius * Math.cos(a)], height: seq.height }, seq.lookAt));
  }
  return out;
}

/** Every arc sequence of the set as `frames` poses, and the ones that cannot be resolved with why. The route sequence is not resolved here. */
export function resolveReviewArcs(
  set: ReviewSet, anchors: ReadonlyMap<string, AnchorPose>, ground: Ground, frames: number,
): { resolved: { id: string; poses: CameraPose[] }[]; failed: { id: string; reason: string }[] } {
  const resolved: { id: string; poses: CameraPose[] }[] = [];
  const failed: { id: string; reason: string }[] = [];
  for (const q of set.sequences) {
    if (q.kind !== 'arc') continue;
    try {
      resolved.push({ id: q.id, poses: resolveReviewArc(set, q, anchors, ground, frames) });
    } catch (e) {
      failed.push({ id: q.id, reason: reason(e) });
    }
  }
  return { resolved, failed };
}
