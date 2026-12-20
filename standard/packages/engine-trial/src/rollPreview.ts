import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { attachmentPosition, centreOfMass, worldJoints, type Vec3 } from '@pof-std/engine-motion';
import { figureMeshes, groundTiles, renderView, sackMesh, type PreviewMark } from '@pof-std/engine-motion/previewNode';
import { contacts, heights, plants, probes } from './rollFit.ts';
import { course, LAST, poseAt, rig } from './rollScore.ts';
import { film, sheet } from './rollMediaNode.ts';

export function blockoutMetrics(rows: number[][]) {
  const poses = rows.map((row, t) => poseAt(t, row));
  const worlds = poses.map(p => worldJoints(p, rig));
  const ground = worlds.map(w => heights(probes(w)));
  const sequence = contacts.map(({ part, from, to }) => {
    const gaps = ground.map(h => h[part]);
    const period = gaps.slice(from, to + 1);
    const start = gaps.findIndex((v, t) => t >= (from >= 60 ? 55 : 25) && v <= 0.02);
    return { part, from, to, measuredStart: start < 0 ? 'unmeasured' : start,
      min: Math.min(...period), max: Math.max(...period) };
  });
  const drift = plants.filter(p => p.end >= 0 && p.start <= LAST).map(p => {
    function slide(key: 'heel' | 'toeTip' | 'ball', until: number) {
      const start = Math.max(0, key === 'heel' ? p.start : p.settle ?? p.start);
      if (until <= start) return 'unmeasured';
      const points = worlds.slice(start, until + 1).map(w => attachmentPosition(w, rig.landmarks[`${key}.${p.side}`]));
      if (points.length < 2) return 'unmeasured';
      return Math.max(...points.flatMap(a => points.map(b => Math.hypot(a[0] - b[0], a[2] - b[2]))));
    }
    return { ...p, heel: slide('heel', p.lift), forefoot: slide('ball', p.end), toe: slide('toeTip', p.end) };
  });
  return { units: 'm', surface: 'capsule probes and rig landmarks', sequence, drift,
    minimum: Math.min(...ground.flatMap(h => Object.values(h))), ground,
    centre: poses.map(p => centreOfMass(p, rig)) };
}

/** Side and three-quarter inspection. Cyan tracks COM. Red marks support within 12 mm of the floor. */
export async function preview(rows: number[][], out: string): Promise<void> {
  const metrics = blockoutMetrics(rows);
  writeFileSync(join(out, 'blockout.json'), JSON.stringify(metrics, null, 2));
  process.stdout.write(JSON.stringify({ sequence: metrics.sequence, drift: metrics.drift, minimum: metrics.minimum }) + '\n');
  const width = 768, height = 480;
  const strip = sheet(7, 5, width / 2, height / 2);
  const detail = sheet(6, 6, width / 2, height / 2);
  function* frames() {
    for (let t = 0; t <= LAST; t++) {
      const pose = poseAt(t, rows[t]);
      const balls = probes(worldJoints(pose, rig));
      const centre: Vec3 = [0, 0.84, course(t)[2] + 0.12];
      const marks: PreviewMark[] = [{ at: metrics.centre[t], rgb: [45, 193, 214], radius: 5 }];
      const meshes = [...groundTiles(centre, 2, 0.4), ...figureMeshes(pose, rig)];
      for (const { part, at: [x,y,z], radius: r } of balls) {
        if (y - r <= 0.012) marks.push({ at: [x,y-r,z], rgb: [211, 37, 25], radius: 4 });
        if (/^(blade|back|seat)/.test(part)) meshes.push(sackMesh([x,y,z], [x, y + 0.001, z], r));
      }
      const view = { azimuthDegrees: -90, centre, width, height, scale: 215 };
      const side = renderView(meshes, view, marks);
      if (t % 3 === 0 || t === LAST) strip.add(side, Math.ceil(t / 3), t);
      if (t >= 36 && t <= 71) detail.add(renderView(meshes, { ...view, azimuthDegrees: -38, elevationDegrees: 19 }, marks), t - 36, t);
      yield side;
    }
  }
  await film(join(out, 'blockout-side.mp4'), width, height, 60, frames());
  await strip.save(join(out, 'blockout-sheet.png'));
  await detail.save(join(out, 'blockout-detail.png'));
}
