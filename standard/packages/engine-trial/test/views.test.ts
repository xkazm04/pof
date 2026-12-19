/**
 * The fixed outdoor views and the route poses (Task 11, rulings 3 and 4) on the mini world's spawn, teleports and
 * routes, with a ground function given by the test.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseWorld, type World } from '@pof-std/contracts';
import { cellAt } from '@pof-std/engine-world';
import { CAMERA, REFERENCE_SIZE, VIEW_IDS, outdoorViews, routePoses } from '../src/views.ts';

const raw = JSON.parse(readFileSync(new URL('../../engine-world/test/fixtures/mini-world/world.json', import.meta.url), 'utf8')) as unknown;
const parsed = parseWorld(raw);
if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
const world: World = parsed.value;
const ground = (x: number, z: number): number => 3 + 0.1 * x - 0.05 * z;

describe('outdoorViews', () => {
  const views = outdoorViews(world, ground);

  it('returns the twelve ids in the stated order', () => {
    expect(views.map((v) => v.id)).toEqual([
      'spawn-eye', 'town-centre-eye', 'town-centre-oblique', 'bridge-west-eye', 'bridge-west-oblique', 'cliff-top-eye', 'cliff-top-oblique',
      'far-corner-eye', 'far-corner-oblique', 'rural-fast-25', 'rural-fast-50', 'rural-fast-75',
    ]);
    expect(VIEW_IDS).toEqual(views.map((v) => v.id));
    expect(REFERENCE_SIZE).toEqual({ width: 320, height: 180 });
  });

  it('every pose stands above the ground, with the camera constants', () => {
    for (const v of views) {
      expect(v.pose.y, v.id).toBeGreaterThan(ground(v.pose.x, v.pose.z));
      expect([v.pose.fovY, v.pose.near, v.pose.far]).toEqual([CAMERA.fovY, CAMERA.near, CAMERA.far]);
    }
  });

  it('an eye view stands 1.7 m above the ground at the point with its yaw, pitch 0', () => {
    const s = views[0].pose;
    expect(s).toMatchObject({ x: world.spawn.x, z: world.spawn.z, yaw: world.spawn.yaw, pitch: 0 });
    expect(s.y).toBeCloseTo(ground(world.spawn.x, world.spawn.z) + 1.7, 12);
    const t = world.teleports.find((p) => p.id === 'cliff-top')!;
    const e = views.find((v) => v.id === 'cliff-top-eye')!.pose;
    expect(e).toMatchObject({ x: t.x, z: t.z, yaw: t.yaw, pitch: 0 });
    expect(e.y).toBeCloseTo(ground(t.x, t.z) + 1.7, 12);
  });

  it('an oblique view is the eye 25 m back along the view and 25 m up, pitched 30 degrees down', () => {
    const t = world.teleports.find((p) => p.id === 'town-centre')!;
    const o = views.find((v) => v.id === 'town-centre-oblique')!.pose;
    expect(o.x).toBeCloseTo(t.x - 25 * Math.sin(t.yaw), 12);
    expect(o.z).toBeCloseTo(t.z - 25 * Math.cos(t.yaw), 12);
    expect(o.y).toBeCloseTo(ground(t.x, t.z) + 1.7 + 25, 12);
    expect(o.yaw).toBe(t.yaw);
    expect(o.pitch).toBeCloseTo(-Math.PI / 6, 12);
  });

  it('rural-fast-50 stands at half the route length, looking along the segment there', () => {
    const pts = world.routes.find((r) => r.id === 'rural-fast')!.points;
    const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
    let left = lens.reduce((a, b) => a + b, 0) / 2;
    let i = 0;
    while (left > lens[i]) left -= lens[i++];
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const v = views.find((x) => x.id === 'rural-fast-50')!.pose;
    expect(v.x).toBeCloseTo(ax + ((bx - ax) * left) / lens[i], 9);
    expect(v.z).toBeCloseTo(az + ((bz - az) * left) / lens[i], 9);
    expect(v.yaw).toBeCloseTo(Math.atan2(bx - ax, bz - az), 12);
    expect(v.pitch).toBe(0);
  });

  it('a missing teleport or route throws, naming it', () => {
    expect(() => outdoorViews({ ...world, teleports: world.teleports.filter((t) => t.id !== 'bridge-west') }, ground)).toThrow(/bridge-west/);
    expect(() => outdoorViews({ ...world, routes: world.routes.filter((r) => r.id !== 'rural-fast') }, ground)).toThrow(/rural-fast/);
  });
});

describe('routePoses', () => {
  it('a straight route across two cells gives the start and the first metre inside the second cell', () => {
    const w: World = { ...world, routes: [{ id: 'line', points: [[1, 16], [63, 16]], speed: 8 }] };
    const poses = routePoses(w, 'line', ground);
    expect(poses.map((p) => [p.transition, p.cell])).toEqual([[0, { x: 0, z: 0 }], [1, { x: 1, z: 0 }]]);
    expect(poses[1].pose.x).toBeCloseTo(32, 9);
    expect(poses[1].pose.z).toBe(16);
    expect(poses[1].pose.yaw).toBeCloseTo(Math.PI / 2, 12);
    expect(poses[1].pose.y).toBeCloseTo(ground(32, 16) + 1.7, 12);
  });

  it('on the mini world every pose is in its cell, each cell differs from the last, and the yaw follows the segment', () => {
    const poses = routePoses(world, 'rural-fast', ground);
    expect(poses.length).toBeGreaterThan(1);
    expect(poses[0].pose.x).toBe(world.routes[0].points[0][0]);
    poses.forEach((p, i) => {
      expect(p.transition).toBe(i);
      expect(cellAt(world.grid, p.pose.x, p.pose.z)).toEqual(p.cell);
      if (i > 0) expect(p.cell).not.toEqual(poses[i - 1].cell);
      expect(p.pose.pitch).toBe(0);
    });
    // The first segment runs diagonally toward +x and +z.
    expect(poses[0].pose.yaw).toBeCloseTo(Math.PI / 4, 9);
  });

  it('an unknown route throws, naming it', () => {
    expect(() => routePoses(world, 'nowhere', ground)).toThrow(/nowhere/);
  });
});
