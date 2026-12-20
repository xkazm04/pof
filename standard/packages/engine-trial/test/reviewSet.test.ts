import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cameraMatrices, type CameraPose } from '@pof-std/engine-stream';
import {
  anchorPoint, anchorsOf, parseReviewSet, pilotViews, resolveReviewArc, resolveReviewArcs, resolveReviewView, resolveReviewViews, REVIEW_GROUP_COUNTS,
  REVIEW_PLAYER_VIEWS_MIN, type AnchorPose, type ReviewArcSequence, type ReviewSet, type ReviewView,
} from '../src/reviewSet.ts';
import { CAMERA } from '../src/views.ts';

const FILE = fileURLToPath(new URL('../../../trials/phase3/review-views.json', import.meta.url));
const raw = (): Record<string, any> => JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, any>;

function committed(): ReviewSet {
  const r = parseReviewSet(raw());
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.value;
}

function errorsOf(patch: (s: Record<string, any>) => void): string {
  const s = raw();
  patch(s);
  const r = parseReviewSet(s);
  expect(r.ok).toBe(false);
  return r.ok ? '' : r.errors.join('\n');
}

describe('the committed review set', () => {
  it('holds twenty views in the fixed groups, at least ten at a player\'s height, and three sequences', () => {
    const set = committed();
    expect(set.views).toHaveLength(20);
    for (const [group, want] of Object.entries(REVIEW_GROUP_COUNTS)) {
      expect(set.views.filter((v) => v.group === group).length, group).toBe(want);
    }
    expect(set.views.filter((v) => v.height === 'player').length).toBeGreaterThanOrEqual(REVIEW_PLAYER_VIEWS_MIN);
    expect(set.sequences.map((q) => q.kind)).toEqual(['route', 'arc', 'arc']);
    expect(set.before).toEqual(['town-centre-eye', 'cliff-top-oblique', 'route-050']);
    expect(set.playerHeight).toBe(1.7);
  });

  it('names only declared anchors, and uses every anchor it declares', () => {
    const set = committed();
    const used = new Set([...set.views, ...set.sequences].flatMap(anchorsOf));
    expect([...used].filter((a) => !(a in set.anchors))).toEqual([]);
    expect(Object.keys(set.anchors).filter((a) => !used.has(a))).toEqual([]);
  });

  it('has a town view, a landscape-scale view and both character views inside the pilot region', () => {
    const set = committed();
    const inPilot = pilotViews(set);
    const groups = new Set(inPilot.map((v) => v.group));
    expect(groups.has('town')).toBe(true);
    expect(groups.has('river')).toBe(true);
    expect(groups.has('material')).toBe(true);
    expect(inPilot.filter((v) => v.group === 'character')).toHaveLength(2);
    // A view whose anchor lies outside the pilot is not a pilot view.
    expect(inPilot.map((v) => v.id)).not.toContain('land-cliff-valley');
  });
});

describe('parseReviewSet', () => {
  it('refuses a set whose shape changed', () => {
    expect(errorsOf((s) => { s.views.pop(); })).toMatch(/19 views/);
    expect(errorsOf((s) => { s.views[0].group = 'town'; })).toMatch(/group landscape holds 3/);
    expect(errorsOf((s) => { for (const v of s.views) v.height = 3; })).toMatch(/fewer than 10/);
    expect(errorsOf((s) => { s.sequences.pop(); })).toMatch(/2 sequences/);
    expect(errorsOf((s) => { s.format = 'pof.trial-review-set/2'; })).toMatch(/format/);
  });

  it('refuses an undeclared anchor, a repeated id and a malformed entry, naming each', () => {
    expect(errorsOf((s) => { s.views[3].anchor = 'nowhere'; })).toMatch(/view land-far-oblique: anchor "nowhere" is not declared/);
    expect(errorsOf((s) => { s.views[3].lookAt.anchor = 'nowhere'; })).toMatch(/lookAt: anchor "nowhere"/);
    expect(errorsOf((s) => { s.views[1].id = s.views[0].id; })).toMatch(/used twice/);
    expect(errorsOf((s) => { s.views[2].offset = [1]; })).toMatch(/offset must be \[right, forward\]/);
    expect(errorsOf((s) => { s.views[2].height = 0; })).toMatch(/height must be "player" or a positive number/);
    expect(errorsOf((s) => { s.views[2].tick = 1.5; })).toMatch(/tick/);
    expect(errorsOf((s) => { s.sequences[1].kind = 'spline'; })).toMatch(/kind must be "route" or "arc"/);
    expect(errorsOf((s) => { s.sequences[1].toDegrees = s.sequences[1].fromDegrees; })).toMatch(/two different numbers/);
    expect(errorsOf((s) => { s.anchors['cliff-rim'].source = 'sky'; })).toMatch(/anchor cliff-rim: source/);
    expect(parseReviewSet(null)).toEqual({ ok: false, errors: ['the review set is not an object'] });
  });
});

describe('resolving a view to a camera pose', () => {
  const flat = (): number => 10;
  const sloped = (x: number): number => 0.5 * x;
  const anchors = (entries: Record<string, AnchorPose>): Map<string, AnchorPose> => new Map(Object.entries(entries));
  const A = { x: 100, y: 10, z: 200, yaw: 0 };
  const view = (v: Partial<ReviewView>): ReviewView => ({
    id: 'v', group: 'town', anchor: 'a', offset: [0, 0], height: 'player', lookAt: { anchor: 'a', offset: [0, 10], height: 1.7 }, tick: 0, shows: 'a test view', ...v,
  });
  /** Where `p` lands across the screen of a camera at `pose`: positive is right of the centre (view space x). */
  const screenRight = (pose: CameraPose, p: { x: number; y: number; z: number }): number => {
    const m = cameraMatrices(pose, { width: 16, height: 9 }).view;
    return m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12];
  };

  it('stands at the anchor, at the player\'s height above the ground there, with the reference lens', () => {
    const pose = resolveReviewView(committed(), view({}), anchors({ a: A }), flat);
    expect(pose).toEqual({ x: 100, y: 11.7, z: 200, yaw: 0, pitch: 0, fovY: CAMERA.fovY, near: CAMERA.near, far: CAMERA.far });
  });

  it('moves an offset [right, forward] in the anchor\'s frame: right is the right hand of someone looking along the facing', () => {
    const set = committed();
    // Facing +z, the right hand points to -x (right-handed, Y up); facing +x it points to +z.
    const r0 = resolveReviewView(set, view({ offset: [1, 0], lookAt: { anchor: 'a', offset: [1, 10], height: 1.7 } }), anchors({ a: A }), flat);
    expect([r0.x, r0.z]).toEqual([99, 200]);
    const east = { ...A, yaw: Math.PI / 2 };
    const r1 = resolveReviewView(set, view({ offset: [1, 0], lookAt: { anchor: 'a', offset: [1, 10], height: 1.7 } }), anchors({ a: east }), flat);
    expect(r1.x).toBeCloseTo(100, 9);
    expect(r1.z).toBeCloseTo(201, 9);
    const f1 = resolveReviewView(set, view({ offset: [0, 2], lookAt: { anchor: 'a', offset: [0, 10], height: 1.7 } }), anchors({ a: east }), flat);
    expect(f1.x).toBeCloseTo(102, 9);
    expect(f1.z).toBeCloseTo(200, 9);
  });

  it('puts a point offset to the right on the right of the picture, as the renderer draws it, at any facing', () => {
    for (const yaw of [0, 0.7, Math.PI / 2, 2.5, -1.2]) {
      const a = { ...A, yaw };
      const pose = resolveReviewView(committed(), view({ offset: [0, -10], lookAt: { anchor: 'a', height: 1.7 } }), anchors({ a }), flat);
      const right = anchorPoint(a, [3, 0]);
      const left = anchorPoint(a, [-3, 0]);
      expect(screenRight(pose, { ...right, y: 11.7 }), `yaw ${yaw}`).toBeGreaterThan(0);
      expect(screenRight(pose, { ...left, y: 11.7 }), `yaw ${yaw}`).toBeLessThan(0);
    }
  });

  it('looks at the target: yaw and pitch from the two points', () => {
    const set = committed();
    const down = resolveReviewView(set, view({ lookAt: { anchor: 'a', offset: [0, 10], height: 0 } }), anchors({ a: A }), flat);
    expect(down.yaw).toBeCloseTo(0, 12);
    expect(down.pitch).toBeCloseTo(Math.atan2(-1.7, 10), 12);
    // A target anchor 30 m to the east and 30 m to the north: yaw 45 degrees toward +x.
    const ne = resolveReviewView(set, view({ lookAt: { anchor: 'b', height: 1.7 } }), anchors({ a: A, b: { x: 130, y: 10, z: 230, yaw: 2 } }), flat);
    expect(ne.yaw).toBeCloseTo(Math.PI / 4, 12);
    expect(ne.pitch).toBeCloseTo(0, 12);
    // A target offset is in the TARGET anchor's frame: b faces +x, so its [0, 5] is 5 m further east.
    const off = resolveReviewView(set, view({ lookAt: { anchor: 'b', offset: [0, 5], height: 1.7 } }), anchors({ a: A, b: { x: 100, y: 10, z: 230, yaw: Math.PI / 2 } }), flat);
    expect(off.yaw).toBeCloseTo(Math.atan2(5, 30), 12);
  });

  it('takes the ground where the camera and the target stand, not at the anchor', () => {
    const set = committed();
    const pose = resolveReviewView(set, view({ offset: [-4, 0], height: 2, lookAt: { anchor: 'a', offset: [-4, 10], height: 0 } }), anchors({ a: A }), sloped);
    // [-4, 0] facing +z is 4 m to the left: x 104, where the slope stands 52 m high.
    expect(pose.x).toBe(104);
    expect(pose.y).toBe(54);
    expect(pose.pitch).toBeCloseTo(Math.atan2(-2, 10), 12);
    const p = resolveReviewView(set, view({ height: 'player' }), anchors({ a: A }), sloped);
    expect(p.y).toBeCloseTo(51.7, 12);
  });

  it('refuses a missing anchor, naming it, a camera below the ground and a camera that looks at itself', () => {
    const set = committed();
    expect(() => resolveReviewView(set, view({ anchor: 'gone' }), anchors({ a: A }), flat)).toThrow(/view v: the world has no anchor 'gone'/);
    expect(() => resolveReviewView(set, view({ lookAt: { anchor: 'far', height: 1 } }), anchors({ a: A }), flat)).toThrow(/view v: the world has no anchor 'far'/);
    expect(() => resolveReviewView(set, view({ height: -1 }), anchors({ a: A }), flat)).toThrow(/view v: the camera would stand below the ground/);
    expect(() => resolveReviewView(set, view({ height: 0 }), anchors({ a: A }), flat)).toThrow(/below the ground/);
    expect(() => resolveReviewView(set, view({}), anchors({ a: A }), () => Number.NaN)).toThrow(/view v: the ground at \(100, 200\) is not a number/);
    expect(() => resolveReviewView(set, view({ lookAt: { anchor: 'a', height: 1.7 } }), anchors({ a: A }), flat)).toThrow(/view v: the camera stands at the point it looks at/);
  });

  it('resolves the views it can and says why each other one cannot', () => {
    const set = { ...committed(), views: [view({ id: 'one' }), view({ id: 'two', anchor: 'gone' }), view({ id: 'three', lookAt: { anchor: 'b', height: 0 } })] };
    const all = resolveReviewViews(set, anchors({ a: A, b: { ...A, x: 140 } }), flat);
    expect(all.resolved.map((r) => r.id)).toEqual(['one', 'three']);
    expect(all.failed).toEqual([{ id: 'two', reason: "view two: the world has no anchor 'gone'" }]);
    const some = resolveReviewViews(set, anchors({ a: A }), flat, ['three', 'nope', 'one']);
    expect(some.resolved.map((r) => r.id)).toEqual(['one']);
    expect(some.failed).toEqual([{ id: 'three', reason: "view three: the world has no anchor 'b'" }, { id: 'nope', reason: "the review set has no view 'nope'" }]);
  });
});

describe('resolving an arc sequence to poses', () => {
  const flat = (): number => 0;
  const A = { x: 50, y: 0, z: 50, yaw: 0 };
  const arc = (): ReviewArcSequence => {
    const q = committed().sequences.find((s) => s.id === 'seq-storefront-sweep');
    if (q?.kind !== 'arc') throw new Error('the committed set lost its storefront sweep');
    return q;
  };

  it('stands in front of the anchor at 0 degrees and goes to the anchor\'s right for positive degrees, on the circle, looking at the target', () => {
    const q = arc();
    const poses = resolveReviewArc(committed(), q, new Map([['storefront-1', A]]), flat, 3);
    expect(poses).toHaveLength(3);
    const [first, mid, last] = poses;
    // 0 degrees: 7 m in front on the facing (+z), looking back at the anchor.
    expect(mid.x).toBeCloseTo(50, 12);
    expect(mid.z).toBeCloseTo(57, 12);
    expect(mid.y).toBeCloseTo(1.7, 12);
    expect(Math.abs(mid.yaw)).toBeCloseTo(Math.PI, 12);
    // +60 degrees is on the anchor's right hand (-x facing +z), -60 on its left.
    expect(last.x).toBeCloseTo(50 - 7 * Math.sin(Math.PI / 3), 12);
    expect(first.x).toBeCloseTo(50 + 7 * Math.sin(Math.PI / 3), 12);
    for (const p of poses) {
      expect(Math.hypot(p.x - 50, p.z - 50)).toBeCloseTo(7, 12);
      expect(Math.atan2(50 - p.x, 50 - p.z)).toBeCloseTo(p.yaw, 12);
      expect(p.pitch).toBeCloseTo(Math.atan2(1.5 - 1.7, 7), 12);
    }
  });

  it('refuses fewer than two frames and says which arcs cannot be resolved', () => {
    expect(() => resolveReviewArc(committed(), arc(), new Map([['storefront-1', A]]), flat, 1)).toThrow(/sequence seq-storefront-sweep: frames must be an integer of at least 2/);
    const r = resolveReviewArcs(committed(), new Map([['storefront-1', A]]), flat, 5);
    expect(r.resolved.map((x) => [x.id, x.poses.length])).toEqual([['seq-storefront-sweep', 5]]);
    expect(r.failed).toEqual([{ id: 'seq-shadow-orbit', reason: "sequence seq-shadow-orbit: the world has no anchor 'orbit-1'" }]);
  });
});
