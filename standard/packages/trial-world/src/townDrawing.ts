/**
 * A top-down drawing of the street town, for a person to look at (Task 3 ruling 11): the ground the world
 * function gives (paving from `roadMask`, yards inside the town, open ground outside) sampled per pixel, and
 * over it the square, the road centrelines, every building footprint in its tint with its front edge marked,
 * the landmark, the props, the sight line from `mill-approach`, the two town routes and every anchor in the
 * town's frame with an arrow along its facing and its name. +x points right and +z up, so a yaw (0 toward +z,
 * positive toward +x) reads as a compass bearing.
 */
import type { World } from '@pof-std/contracts';
import sharp from 'sharp';
import type { Pose } from './anchors.ts';
import type { Vec2 } from './geometry2d.ts';
import type { Layout } from './layout.ts';
import type { Recipe } from './recipe.ts';
import { squareCorners } from './townGrid.ts';
import type { WorldFn } from './worldFn.ts';

export interface TownDrawing {
  recipe: Recipe;
  fn: WorldFn;
  layout: Layout;
  anchors: Map<string, Pose>;
  routes: World['routes'];
  /** Default 8. */
  pxPerMetre?: number;
  /** Metres of ground shown beyond the town radius (default 10). */
  margin?: number;
}

const rgb = (c: readonly number[]): string => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
const PAVED = [196, 188, 172];
const YARD = [150, 160, 112];
const OPEN = [118, 140, 92];

/** The drawing as PNG bytes. */
export async function drawTownPlan(d: TownDrawing): Promise<Buffer> {
  const plan = d.layout.town.plan;
  if (plan === undefined) throw new Error('drawTownPlan: the layout has no street town');
  const k = d.pxPerMetre ?? 8;
  const [cx, cz] = d.recipe.town.centre;
  const half = d.recipe.town.radius + (d.margin ?? 10);
  const size = Math.round(2 * half * k);
  const x0 = cx - half, z1 = cz + half;
  const px = (x: number): number => (x - x0) * k;
  const py = (z: number): number => (z1 - z) * k;
  const pt = ([x, z]: Vec2): string => `${px(x).toFixed(1)},${py(z).toFixed(1)}`;

  /* -- the ground, per pixel */
  const raw = Buffer.alloc(size * size * 3);
  for (let j = 0; j < size; j++) {
    const z = z1 - (j + 0.5) / k;
    for (let i = 0; i < size; i++) {
      const x = x0 + (i + 0.5) / k;
      const road = d.fn.roadMask(x, z);
      const town = d.fn.townMask(x, z);
      const water = d.fn.height(x, z) < d.fn.waterline;
      const o = (j * size + i) * 3;
      for (let c = 0; c < 3; c++) {
        const ground = water ? [90, 120, 150][c] : OPEN[c] + (YARD[c] - OPEN[c]) * town;
        raw[o + c] = Math.round(ground + (PAVED[c] - ground) * road);
      }
    }
  }

  /* -- the overlay */
  const s: string[] = [];
  const poly = (p: Vec2[], attrs: string): void => { s.push(`<polygon points="${p.map(pt).join(' ')}" ${attrs}/>`); };
  const line = (p: Vec2[], attrs: string): void => { s.push(`<polyline points="${p.map(pt).join(' ')}" fill="none" ${attrs}/>`); };
  const text = (p: Vec2, t: string, size2: number, attrs = ''): void => {
    s.push(`<text x="${px(p[0]).toFixed(1)}" y="${py(p[1]).toFixed(1)}" font-family="Arial, sans-serif" font-size="${size2}" ${attrs}>${t}</text>`);
  };
  s.push(`<circle cx="${px(cx)}" cy="${py(cz)}" r="${d.recipe.town.radius * k}" fill="none" stroke="rgb(60,60,60)" stroke-width="2" stroke-dasharray="12 8"/>`);
  poly(squareCorners(plan.grid), 'fill="none" stroke="rgb(120,100,70)" stroke-width="2"');
  for (const r of d.fn.roads) line(r.closed ? [...r.points, r.points[0]] : r.points, 'stroke="rgb(140,130,115)" stroke-width="1"');
  for (const r of d.routes.filter((q) => q.id !== 'rural-fast')) {
    const colour = r.id === 'town-orbit' ? 'rgb(40,90,200)' : 'rgb(20,140,60)';
    line(r.points as Vec2[], `stroke="${colour}" stroke-width="2" stroke-dasharray="6 5"`);
  }
  for (const l of plan.lots) {
    poly(l.poly, `fill="${rgb(l.tint)}" stroke="${l.landmark ? 'rgb(150,40,30)' : 'rgb(70,60,50)'}" stroke-width="${l.landmark ? 4 : 1.5}"`);
    line(l.front, 'stroke="rgb(200,40,40)" stroke-width="4"');
  }
  for (const p of plan.props) poly(p.poly, 'fill="rgb(150,100,40)" stroke="rgb(80,50,20)" stroke-width="1"');
  line([[plan.millApproach[0], plan.millApproach[2]], [plan.sightTarget[0], plan.sightTarget[2]]], 'stroke="rgb(230,150,0)" stroke-width="2" stroke-dasharray="3 3"');
  for (const [id, a] of d.anchors) {
    if (Math.hypot(a.x - cx, a.z - cz) > half) continue;
    const tip: Vec2 = [a.x + Math.sin(a.yaw) * 5, a.z + Math.cos(a.yaw) * 5];
    s.push(`<circle cx="${px(a.x).toFixed(1)}" cy="${py(a.z).toFixed(1)}" r="6" fill="rgb(255,220,0)" stroke="rgb(0,0,0)" stroke-width="1.5"/>`);
    line([[a.x, a.z], tip], 'stroke="rgb(0,0,0)" stroke-width="3"');
    text([a.x + 1, a.z - 1.5], id, 15, 'fill="rgb(0,0,0)" stroke="rgb(255,255,255)" stroke-width="3" paint-order="stroke"');
  }
  text([x0 + 2, z1 - 4], `${d.recipe.id}: ${plan.lots.length} buildings, ${plan.props.length} props; red edge = front (door side); orange dashes = sightline; blue = town-orbit walk; green = town-approach`, 18, 'fill="rgb(0,0,0)"');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${s.join('')}</svg>`;
  return sharp(raw, { raw: { width: size, height: size, channels: 3 } })
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .png()
    .toBuffer();
}
