import { describe, expect, it } from 'vitest';
import { floorFixture, FIXTURE_GAME_IDS } from '@/lib/floor/fixtures';
import { buildPlanModel } from '@/components/floor/plan/model';
import { DETAIL, detailSpec } from '@/components/floor/plan/detailFit';
import { PLAN, nameFace, planSpec } from '@/components/floor/plan/planFit';
import { approxMeasure as m, firstFit, wholeSentences, wrap } from '@/components/floor/plan/text';
import { SLAB, cellRect, fitView, overlaps, zoomAt } from '@/components/floor/plan/geometry';
import { signRect, signSpots } from '@/components/floor/plan/signs';
import { nextStop, stops } from '@/components/floor/plan/nav';
import { firstAttention } from '@/components/floor/plan/attention';
import { groupFacts, groupSpec } from '@/components/floor/plan/groupFit';
import { snapshotFor } from '@/components/floor/plan/snapshot';
import { nameOptions, stepLine } from '@/components/floor/plan/words';

const FACE = { fam: 'ui', px: 13, w: 400 } as const;
const STAGES = [{ width: 1440, height: 750 }, { width: 1920, height: 930 }];
const games = FIXTURE_GAME_IDS.map((g) => ({ g, model: buildPlanModel(floorFixture(g).l0) }));

describe('text fit', () => {
  it('wraps into lines that fit, or says it cannot', () => {
    const lines = wrap('City districts and environments', FACE, 130, 2, m);
    expect(lines).toHaveLength(2);
    for (const l of lines ?? []) expect(m(l, FACE)).toBeLessThanOrEqual(130);
    expect(wrap('City districts and environments', FACE, 130, 1, m)).toBeNull();
    expect(wrap('Achievements', FACE, 40, 3, m)).toBeNull();
  });
  it('never starts a line with a slash', () => {
    for (let w = 60; w < 260; w += 5) for (const l of wrap('Affixes / loot / crafting', FACE, w, 4, m) ?? []) expect(l.trim().startsWith('/')).toBe(false);
  });
  it('says less before it cuts anything', () => {
    expect(firstFit(['Global across all games', 'Partial'], FACE, 70, 1, m)).toEqual(['Partial']);
    expect(firstFit(['Partial'], FACE, 10, 1, m)).toBeNull();
    const s = wholeSentences('One thing. A second thing that is much longer than the first.', FACE, 90, 1, m);
    expect(s).toEqual(['One thing.']);
  });
});

describe('a tile holds what it shows', () => {
  const noteH = (n: { kind: string; lines: string[] }) => (n.kind === 'needs' ? PLAN.needs : n.lines.length * PLAN.note + (n.kind === 'partial' ? 4 : 0));
  it.each(games)('$g: names whole and content inside the box at every zoom of the Plan level', ({ model }) => {
    for (let k = 72; k <= 210; k += 6) {
      const snap = snapshotFor({ k, level: 'plan' }, model.plan, model.groups, null);
      for (const r of model.plan.rooms) {
        const { W, H } = snap.rooms[r.id], spec = planSpec(r.s, r, W, H, model.flags.get(r.id), m);
        // The full name or an authored short one, never a word broken in two; no name only where the symbol says it.
        const bare = (x: string) => x.replace(/[\s\u00A0]/g, '');
        if (spec.name.lines.length || k >= 96) expect(nameOptions(r.s.label).map(bare), `${r.id} at ${k}`).toContain(bare(spec.name.lines.join('')));
        // A counted room always shows its count.
        if (r.s.value !== undefined) expect(spec.fig?.num ?? spec.badge, `${r.id} at ${k}`).toBe(r.s.valueText);
        if (r.s.money) expect(spec.badge).toBeNull();
        for (const l of spec.name.lines) expect(m(l, nameFace(spec.name.px))).toBeLessThanOrEqual(W);
        const text = spec.name.lines.length * spec.name.lh + (spec.fig ? spec.fig.px + 2 : 0) + spec.notes.reduce((h, n) => h + noteH(n), 0);
        const top = spec.shape === 'sq' ? 7 + spec.art.h : 10;
        expect(top + text, `${r.id} at ${k}`).toBeLessThanOrEqual(H - (spec.bar ? 12 : 2));
        // An unmeasured room never shows a figure or a bar.
        if (r.s.state !== 'measured' && r.s.state !== 'partial') expect([spec.fig, spec.badge, spec.bar]).toEqual([null, null, false]);
      }
    }
  });
  it.each(games)('$g: Detail sections stay inside the room', ({ model }) => {
    for (const k of [130, 160, 210, 300]) {
      const snap = snapshotFor({ k, level: 'detail' }, model.plan, model.groups, null);
      for (const r of model.plan.rooms) {
        const { W, H } = snap.rooms[r.id], spec = detailSpec(r.s, W, H, model.flags.get(r.id), m);
        for (const { s } of spec.sections) {
          const h = s.kind === 'pics' ? Math.ceil(Math.min(s.show + (s.more ? 1 : 0), 999) / s.cols) * s.size : s.kind === 'rows' ? Math.max(...s.columns.map((c) => c.reduce((x, q) => x + DETAIL.row + (q.lines.length - 1) * DETAIL.line, 0))) : s.kind === 'acts' ? s.h : 0;
          expect(h, `${r.id} at ${k}`).toBeLessThan(H - DETAIL.top - 20);
        }
      }
    }
  });
  it.each(games)('$g: a group card always names its group and counts its areas', ({ model }) => {
    for (const G of model.groups) for (const [w, h] of [[180, 90], [300, 160], [240, 420]]) {
      const f = groupFacts(G.rooms, model.flags), c = groupSpec(model.info.get(G.group)?.label ?? '', f, w, h, m);
      expect(c.name).toBeGreaterThanOrEqual(20);
      expect(c.sum).toMatch(new RegExp(`^${f.areas} area`));
    }
  });
});

describe('step words', () => {
  const t = { proven: 1, progress: 1, blocked: 9, waiting: 1, todo: 0, of: 12 }, face = { fam: 'ui', px: 12, w: 600 } as const;
  it('what did not pass is the last thing to go', () => {
    for (let w = 90; w < 400; w += 10) expect(stepLine(t, w, face, 14, m).map((x) => x.k), `${w}`).toContain('b');
    expect(stepLine(t, 600, face, 14, m).map((x) => x.t)).toEqual(['1 of 12 steps done', '9 not passed', '1 not checked']);
  });
});

describe('the building on the stage', () => {
  it.each(games)('$g: rooms and signs fit the stage, signs cover no room, the plate is clear', ({ model: { plan } }) => {
    const plate = { x: 22, y: 16, w: 300, h: 70 };
    for (const stage of STAGES) for (const side of [0.7, 0, -0.7]) {
      const signs = signSpots(plan, SLAB, side, (g) => g), v = fitView(plan, signs, stage, plate);
      const rooms = [...plan.rooms, plan.hall].map((r) => cellRect(r, v)), chips = signs.map((s) => signRect(s, v));
      for (const q of [...rooms, ...chips]) {
        expect(q.x).toBeGreaterThanOrEqual(0); expect(q.y).toBeGreaterThanOrEqual(0);
        expect(q.x + q.w).toBeLessThanOrEqual(stage.width); expect(q.y + q.h).toBeLessThanOrEqual(stage.height);
        expect(overlaps(q, plate)).toBe(false);
      }
      for (const c of chips) for (const r of rooms) expect(overlaps(c, r)).toBe(false);
      chips.forEach((a, i) => chips.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)));
    }
  });
  it.each(games)('$g: the building has no hole in it', ({ model: { plan } }) => {
    const b = plan.bounds(), key = (x: number, y: number) => `${x},${y}`, full = new Set<string>();
    for (const c of [...plan.rooms, plan.hall]) for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) full.add(key(x, y));
    const todo = [[b.x0 - 1, b.y0 - 1]], out = new Set([key(b.x0 - 1, b.y0 - 1)]);
    for (let at = todo.pop(); at; at = todo.pop()) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = at[0] + dx, y = at[1] + dy;
      if (x < b.x0 - 1 || y < b.y0 - 1 || x > b.x1 || y > b.y1 || full.has(key(x, y)) || out.has(key(x, y))) continue;
      out.add(key(x, y)); todo.push([x, y]);
    }
    for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) expect(full.has(key(x, y)) || out.has(key(x, y)), key(x, y)).toBe(true);
  });
  it('zoom keeps the point under the pointer still', () => {
    const v = { k: 90, tx: 100, ty: 50 }, z = zoomAt(v, 90, 1.5, 700, 300);
    expect((700 - z.tx) / z.k).toBeCloseTo((700 - v.tx) / v.k, 6);
    expect((300 - z.ty) / z.k).toBeCloseTo((300 - v.ty) / v.k, 6);
  });
  it.each(games)('$g: arrow keys reach every room from the Hall', ({ model }) => {
    for (const overview of [false, true]) {
      const list = stops(model.plan, model.groups, overview), seen = new Set(['fig:decisions']), todo = ['fig:decisions'];
      while (todo.length) {
        const at = todo.pop() ?? '';
        for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) { const n = nextStop(list, at, key); if (n && !seen.has(n.id)) { seen.add(n.id); todo.push(n.id); } }
      }
      expect(list.filter((s) => !seen.has(s.id)).map((s) => s.id)).toEqual([]);
    }
  });
});

describe('what to look at first', () => {
  it.each(games)('$g: names a recorded reason, a room that needs the owner before any other', ({ model }) => {
    const a = firstAttention(model.sums, model.flags), needs = model.sums.some((s) => model.flags.get(s.id)?.needs);
    if (needs) expect(a?.kind).toBe('needs');
    if (a) { expect(model.sums.some((s) => s.id === a.id)).toBe(true); expect(a.why.length).toBeGreaterThan(3); }
  });
});
