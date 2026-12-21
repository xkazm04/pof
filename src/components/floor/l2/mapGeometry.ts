/**
 * Map pieces in source coordinates (prototype `atlas.js` `planner`, `scaleBar`, `where`, `measures`, `piece` and
 * `data/maps.js`). Pure: every number on a map page comes from the record or its survey capture; the words here only
 * explain what each measure means. Text and controls stay in CSS pixels; geometry is percent of the piece.
 */
import type { SurveyItem } from '@pof-std/contracts';
import type { JsonValue } from '@/lib/floor/types';

type R = Record<string, JsonValue>;
export type Pt = [number, number];

/** What each measure means (prototype `maps.js`), shown beside the value. */
export const MEASURE_WORDS = {
  size: 'Left to right by top to bottom on the plan.',
  bossStart: 'Where the boss stands when the fight begins.',
  start: 'Where the player starts.',
  gap: 'Straight-line distance between the two start points, computed from them.',
  adds: 'Points where the boss\u2019s adds come in.',
  parked: 'Parked vehicles on the floor.',
  cover: 'Cover pieces the player can use.',
  shells: 'Building shells on the yard plan.',
  bodies: 'Bodies on the ground when the scene opens.',
  payphone: 'The payphone that ends the scene.',
  devArea: 'The dev arena area this fight runs in today.',
  diameter: 'Across the clearing.',
  sectors: 'Named parts of the clearing, each with an anchor point.',
  origin: 'All positions are metres from this origin.',
} as const;

export const ZONE_STAT_WORDS: Readonly<Record<string, string>> = {
  chunks: 'City chunks painted with this zone.',
  areaKm2: 'Chunks × chunk area.',
  densityMin: 'The lowest building density the zone allows (0 to 1).',
  pedDensity: 'Pedestrian density values per spot type, as written in the zone data.',
  shares: 'Block-type shares as written in the zone data (0 to 1 each; they need not add up to 1).',
  waterTiles: 'Chunks with water.',
};

export const MARKER_WORDS: Readonly<Record<string, string>> = {
  boss: 'Boss start', spawn: 'Player start', add: 'Add spawn', sedan: 'Parked car', van: 'Parked van', cover: 'Cover',
  shell: 'Building shell', body: 'Body', payphone: 'Payphone', sector: 'Sector anchor',
};

export const SURVEY_WORDS = {
  label: 'Survey capture',
  says: 'Rendered from the game from directly above, without combat: no AI, no HUD.',
  none: 'No survey capture yet',
  noneWhy: 'The plan below is drawn from the data. A top-down survey capture of this place replaces it when the capture tool delivers one.',
};

/** A zone id in words (`docks` -> "Docks", `turf_a` -> "Turf A"). */
export const zoneName = (k: string): string => k.split(/[_-]+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

export const num = (v: number): string => (+v).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const metres = (v: number): string => (v >= 10000 ? `${num(v / 1000)} km` : `${num(+(+v).toFixed(1))} m`);

/** The scale bar's length: the round number nearest a fifth of the width. */
export function scaleLength(W: number): number {
  const t = W / 5;
  return [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a));
}

const nums = (v: JsonValue | undefined): number[] => (Array.isArray(v) ? v.map(Number) : []);
const pt = (v: JsonValue | undefined): Pt => { const a = nums(v); return [a[0] ?? 0, a[1] ?? 0]; };

export interface Mark { i: number; kind: string; at: Pt; size?: Pt; id: string; label?: string; raw: R }

/** Area coordinates -> plan coordinates (metres from the top-left, y down). */
export function planner(map: R) {
  const disc = map.kind === 'sectors', arena = map.kind === 'points';
  const [w, h] = disc ? [Number(map.diameterM), Number(map.diameterM)] : pt(map.sizeM);
  const at = ([x, y]: Pt): Pt => (disc || arena ? [x + w / 2, disc ? h / 2 - y : h / 2 + y] : [x, y]);
  return { w, h, disc, arena, at };
}

/** Every marker of a plan: sector anchors, or rects (shells and cover) then points. */
export function marks(map: R): Mark[] {
  const disc = map.kind === 'sectors';
  const raw = (disc ? (map.sectors as JsonValue[] ?? []) : [...(map.rects as JsonValue[] ?? []), ...(map.points as JsonValue[] ?? [])])
    .filter((x): x is R => !!x && typeof x === 'object' && !Array.isArray(x));
  return raw.map((a, i) => ({
    i, raw: a, id: String(a.id ?? i),
    kind: typeof a.kind === 'string' ? a.kind : disc ? 'sector' : a.shell ? 'shell' : 'cover',
    at: pt(disc ? a.anchorM : a.at),
    ...(Array.isArray(a.size) ? { size: pt(a.size) } : {}),
    ...(typeof a.label === 'string' ? { label: a.label } : {}),
  }));
}

/** The survey capture to draw under a plan: the first well-formed one (relative file, positive size). */
export function surveyOf(survey: readonly SurveyItem[] | undefined): SurveyItem | null {
  return survey?.find((x) => x.file && !/^[a-z]+:|^\/|\.\./i.test(x.file) && x.widthM > 0 && x.heightM > 0) ?? null;
}

/** A point in words: "30 m left of centre", or "20 m across, 17 m down". */
export function where(p: Pt, arena: boolean): string {
  if (arena) {
    const [x, y] = p;
    const hz = x ? `${metres(Math.abs(x))}${x < 0 ? ' left' : ' right'}` : '';
    const vt = y ? `${metres(Math.abs(y))}${y < 0 ? ' up' : ' down'}` : '';
    return hz || vt ? `${[hz, vt].filter(Boolean).join(', ')} of centre` : 'At the centre';
  }
  return `${num(p[0])} m across, ${num(p[1])} m down`;
}

export interface MeasureRow { label: string; value: string; mean?: string; bars?: { k: string; v: number; text: string }[] }

/** The size figure, its sub line, and the labelled measures of a zone or arena. */
export function measures(d: R): { figure: string; sub: string; rows: MeasureRow[] } {
  const map = (d.map ?? {}) as R, size = (d.size ?? {}) as R;
  const rows: MeasureRow[] = [];
  const row = (label: string, value: string | number, mean?: string) => rows.push({ label, value: String(value), ...(mean ? { mean } : {}) });
  let figure = '', sub = '';
  if (map.kind === 'points' || map.kind === 'rects' || map.kind === 'sectors') {
    const P = planner(map);
    if (P.disc) {
      figure = `${num(P.w)} m`; sub = `across · about ${num(Math.round((Math.PI * P.w * P.w) / 4))} m² of clearing`;
      row('Diameter', metres(P.w), MEASURE_WORDS.diameter); row('Sectors', Array.isArray(map.sectors) ? map.sectors.length : 0, MEASURE_WORDS.sectors);
    } else {
      figure = `${num(P.w)} × ${num(P.h)} m`; sub = `${num(P.w * P.h)} m² of floor`;
      row('Width × depth', `${metres(P.w)} × ${metres(P.h)}`, MEASURE_WORDS.size);
    }
    const ms = marks(map), of = (k: string) => ms.filter((m) => m.kind === k);
    const start = of('spawn')[0];
    const startLabel = start ? `${start.id.replace(/[_-]?start$/i, '').replace(/^\w/, (c) => c.toUpperCase()) || 'Player'} start` : '';
    if (map.kind === 'points') {
      const b = of('boss')[0];
      if (b) row('Boss start', where(b.at, true), MEASURE_WORDS.bossStart);
      if (start) row(startLabel, where(start.at, true), MEASURE_WORDS.start);
      if (b && start) row('Start gap', metres(Math.hypot(b.at[0] - start.at[0], b.at[1] - start.at[1])), MEASURE_WORDS.gap);
      const adds = of('add');
      if (adds.length) row('Add spawns', `${adds.length} · within ${metres(+Math.max(...adds.map((p) => Math.hypot(...p.at))).toFixed(1))} of the centre`, MEASURE_WORDS.adds);
      const cars = ms.filter((p) => /^car/.test(p.id));
      if (cars.length) row('Parked vehicles', cars.length, MEASURE_WORDS.parked);
      if (d.bossHp !== undefined) row('Boss health', `${String(d.bossHp)} HP`, 'the boss sheet');
      const area = /area "(\w+)"/.exec(String(size.note ?? ''))?.[1];
      if (area) row('Dev arena area', area, MEASURE_WORDS.devArea);
    }
    if (map.kind === 'rects') {
      row('Cover pieces', ms.filter((m) => m.kind === 'cover').length, MEASURE_WORDS.cover);
      row('Building shells', ms.filter((m) => m.kind === 'shell').length, MEASURE_WORDS.shells);
      const ph = of('payphone')[0];
      if (start) row(startLabel, where(start.at, false), MEASURE_WORDS.start);
      if (of('body').length) row('Bodies', of('body').length, MEASURE_WORDS.bodies);
      if (ph) row('Payphone', where(ph.at, false) + (ph.at[1] > P.h ? ' (past the yard edge)' : ''), MEASURE_WORDS.payphone);
    }
    if (typeof map.origin === 'string') row('Origin', map.origin, MEASURE_WORDS.origin);
  } else if (map.kind === 'grid') {
    figure = sizeText(d);
    const hi = Array.isArray(map.highlight) ? map.highlight.map((z) => zoneName(String(z))) : [];
    sub = hi.length > 1 ? `the ${hi.join(' and ')} zones` : hi.length ? `the whole ${hi[0]} zone; the part has no separate size` : '';
    const zs = (d.zoneStats ?? {}) as R;
    const stat = Object.keys(zs).length && typeof zs.chunks === 'number' ? { [hi[0] ?? 'zone']: zs } : (zs as Record<string, JsonValue>);
    for (const [z, tv] of Object.entries(stat)) {
      const t = tv as R;
      if (!t || typeof t !== 'object') continue;
      const pre = hi.length > 1 ? `${z} · ` : '';
      if (t.chunks !== undefined) row(`${pre}Chunks`, String(t.chunks), ZONE_STAT_WORDS.chunks);
      if (t.areaKm2 !== undefined) row(`${pre}Area`, `${String(t.areaKm2)} km²`, ZONE_STAT_WORDS.areaKm2);
      if (t.densityMin !== undefined) row(`${pre}Density floor`, String(t.densityMin), ZONE_STAT_WORDS.densityMin);
      if (t.waterTiles) row(`${pre}Water chunks`, String(t.waterTiles), ZONE_STAT_WORDS.waterTiles);
      for (const [k, max, pct] of [['pedDensity', 255, false], ['shares', 1, true]] as const) {
        const o = (t[k] ?? {}) as R;
        if (Object.keys(o).length) rows.push({ label: `${pre}${k === 'shares' ? 'Block shares' : 'Pedestrians'}`, value: '', mean: ZONE_STAT_WORDS[k], bars: Object.entries(o).map(([bk, bv]) => ({ k: bk, v: Math.min(1, Number(bv) / max), text: pct ? `${Math.round(Number(bv) * 100)} %` : String(bv) })) });
      }
    }
  } else if (map.kind === 'graph') {
    figure = 'Unknown'; sub = String(size.note ?? '');
    const meta = (d.meta ?? {}) as R;
    if (meta.levelRange !== undefined) row('Level range', String(meta.levelRange), 'the world seeds');
  } else {
    figure = size.value === undefined ? 'Unknown' : sizeText(d); sub = String(size.note ?? map.note ?? '');
  }
  return { figure, sub, rows };
}

/** The record's size in words: "80 × 30 m", "0.79 km²", or "Unknown". */
export function sizeText(d: R): string {
  const size = (d.size ?? {}) as R;
  if (size.value === undefined) return 'Unknown';
  const v = Array.isArray(size.value) ? size.value.join(' × ') : String(size.value);
  return `${v} ${String(size.unit ?? '').replace('km2', 'km²')}`.trim();
}
