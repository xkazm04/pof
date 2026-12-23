import { describe, expect, it } from 'vitest';
import { floorFixture, FIXTURE_GAME_IDS } from '@/lib/floor/fixtures';
import { buildPlanModel } from '@/components/floor/plan/model';
import { DETAIL, detailSpec } from '@/components/floor/plan/detailFit';
import { PLAN, hasBar, nameFace, planSpec } from '@/components/floor/plan/planFit';
import { approxMeasure as m, firstFit, wholeSentences, wrap } from '@/components/floor/plan/text';
import { READABLE_K, SLAB, cellRect, fitView, overlaps, phoneViews, zoomAt } from '@/components/floor/plan/geometry';
import { signRect, signSpots } from '@/components/floor/plan/signs';
import { nextStop, stops } from '@/components/floor/plan/nav';
import { firstAttention } from '@/components/floor/plan/attention';
import { covered, placeTip } from '@/components/floor/plan/tipPlace';
import { HALL, hallSpec, waitingWords } from '@/components/floor/plan/hallFit';
import { decisionWords, stepLook } from '@/components/floor/plan/summary';
import { changesSince, firstNotes, readNotes, writeNotes } from '@/components/floor/plan/seen';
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
        // At the size a 1366 px wide window gives (about 71 px of tile height) and above, a counted room keeps its bar.
        if (hasBar(r.s) && spec.shape === 'wide' && H >= 64) expect(spec.bar, `${r.id} at ${k} has no bar`).toBe(true);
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
      expect(c.sum).toMatch(new RegExp(`^(${f.counted} of )?${f.areas}\\b`));
      // A card that has room for a picture never hides that some of its areas have no count.
      if (f.uncounted.length && f.counted && c.pic > 0) expect(`${c.sum} ${c.uncounted}`, `${G.group} at ${w}x${h}`).toMatch(/count/i);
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
  it.each(games)('$g: a phone opens with readable rooms under the title and the Hall in the middle, and can still see the whole building', ({ model: { plan } }) => {
    const plate = { x: 22, y: 16, w: 250, h: 100 }, stage = { width: 390, height: 710 }, cells = [...plan.rooms, plan.hall];
    const signs = signSpots(plan, SLAB, 0.7, (g) => g), fit = fitView(plan, signs, stage, plate), views = phoneViews(plan, fit, stage, plate);
    if (!views) throw new Error('no view for a phone');
    expect(views.home.k).toBe(READABLE_K);
    const hall = cellRect(plan.hall, views.home);
    expect(hall.x + hall.w / 2).toBeCloseTo(stage.width / 2, 0);
    expect(hall.y >= 0 && hall.y + hall.h <= stage.height).toBe(true);
    for (const c of cells) { const q = cellRect(c, views.whole); expect(q.x >= 0 && q.y >= 0 && q.x + q.w <= stage.width && q.y + q.h <= stage.height && !overlaps(q, plate)).toBe(true); }
    for (const wide of [...STAGES, { width: 768, height: 890 }]) expect(phoneViews(plan, fitView(plan, signs, wide, plate), wide, plate)).toBeNull();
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
  it.each(games)('$g: a problem only the owner can move comes first, by name, and opens in the Hall', ({ model }) => {
    const a = firstAttention(model.sums, model.asks);
    if (model.asks.length) expect([a?.kind, a?.label, a?.problem]).toEqual(['needs', model.asks[0].name, model.asks[0].id]);
    else expect(a?.problem).toBeUndefined();
    if (a?.id) expect(model.sums.some((s) => s.id === a.id)).toBe(true);
  });
  it('a room that shows another game\u2019s catalog is never the one to look at', () => {
    const { sums } = buildPlanModel(floorFixture('pof').l0), a = firstAttention(sums, []);
    expect(a?.kind).toBe('blocked');
    const lent = sums.map((s) => ({ ...s, shared: { entries: 3, of: 3, madeFor: ['Another Game'] } }));
    expect(firstAttention(lent, [])).toBeNull();
    expect(firstAttention(lent.map((s) => (s.id === a?.id ? { ...s, shared: { entries: 1, of: 3, madeFor: ['Another Game'] } } : s)), [])?.id).toBe(a?.id);
  });
});

describe('arrow keys', () => {
  const at = (id: string, x: number, y: number, w = 1, h = 1) => ({ id, x, y, w, h });
  it('up from a small room reaches the large one right above it, not a small one further off', () => {
    const list = [at('tech', 8, 3), at('bestiary', 5, 1, 3, 2), at('materials', 8, 0), at('vision', 7, 4)];
    expect(nextStop(list, 'vision', 'ArrowUp')?.id).toBe('bestiary');
  });
  it.each(games)('$g: a room in line that way is always taken before one out of line', ({ model }) => {
    const list = stops(model.plan, model.groups, false);
    for (const a of list) for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      const n = nextStop(list, a.id, key), up = key === 'ArrowUp' || key === 'ArrowLeft', row = key === 'ArrowLeft' || key === 'ArrowRight';
      const inLine = (s: typeof a) => (row ? Math.min(a.y + a.h, s.y + s.h) - Math.max(a.y, s.y) : Math.min(a.x + a.w, s.x + s.w) - Math.max(a.x, s.x)) > 0.05;
      const touches = list.filter((s) => s !== a && inLine(s) && Math.abs(row ? (up ? a.x - s.x - s.w : s.x - a.x - a.w) : (up ? a.y - s.y - s.h : s.y - a.y - a.h)) < 0.05);
      if (touches.length) expect(touches.map((s) => s.id), `${a.id} ${key}`).toContain(n?.id);
    }
  });
});

describe('the tooltip', () => {
  it.each(games)('$g: never stands on the Hall or its own room, and on one neighbour at most', ({ model: { plan } }) => {
    for (const stage of [...STAGES, { width: 1366, height: 667 }]) {
      const v = fitView(plan, signSpots(plan, SLAB, 0, (g) => g), stage, null), hall = cellRect(plan.hall, v);
      for (const r of plan.rooms) {
        const anchor = cellRect(r, v), rooms = plan.rooms.filter((x) => x !== r).map((x) => cellRect(x, v));
        const tip = { width: 270, height: 150 }, p = placeTip(tip, { anchor, hall, rooms, stage }), box = { ...p, w: tip.width, h: tip.height };
        expect(box.x >= 0 && box.y >= 0 && box.x + box.w <= stage.width && box.y + box.h <= stage.height, r.id).toBe(true);
        expect(overlaps(box, hall, -3), `${r.id} on the Hall`).toBe(false);
        expect(overlaps(box, anchor, -3), `${r.id} on itself`).toBe(false);
        expect(covered(box, rooms), `${r.id} at ${stage.width}`).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('tiles of the whole building on a phone', () => {
  const FACE_OF = (px: number) => ({ fam: 'display', px, w: 400, ls: 0.015 }) as const;
  it.each(games)('$g: a group too small for its card says its whole name, or its first letter, inside its box', ({ model }) => {
    for (const G of model.groups) for (const [w, h] of [[46, 34], [70, 40], [100, 50], [62, 100]]) {
      const label = model.info.get(G.group)?.label ?? G.group, c = groupSpec(label, groupFacts(G.rooms, model.flags), w, h, m);
      if (!c.tiny) continue;
      const said = c.tiny === 'name' ? label.toUpperCase() : label.charAt(0);
      expect(m(said, FACE_OF(c.name)), `${label} in ${w} x ${h}`).toBeLessThanOrEqual(w - 8);
      expect(c.name * 1.05 + (c.sum ? 20 : 0)).toBeLessThanOrEqual(h - 6);
      expect([c.pic, c.needs, c.bar, c.census]).toEqual([0, '', false, false]);
    }
    expect(model.groups.some((G) => groupSpec(model.info.get(G.group)?.label ?? '', groupFacts(G.rooms, model.flags), 46, 34, m).tiny)).toBe(true);
  });
  it('the Hall says only how many things wait', () => {
    const { hall, asOf } = floorFixture('rtai').l0, of = (W: number, H: number) => hallSpec({ W, H, hall, asOf, demo: false, waiting: { count: 5 }, asks: [], held: 0, m });
    expect([of(73, 60).tiny, of(73, 60).top.num, of(166, 130).tiny]).toEqual([true, '5', false]);
  });
});

describe('what the Hall says first', () => {
  const { hall, asOf } = floorFixture('rtai').l0, base = { hall, asOf, demo: false, asks: [], held: 0, m };
  const waiting = { count: 31, top: { kind: 'decision' as const, id: 'd1', name: 'Pick the drum tone of the river district' } };
  it.each([[200, 160], [224, 180], [330, 260], [420, 330]])('%i by %i: the count and the first thing by name', (W, H) => {
    const s = hallSpec({ ...base, W, H, waiting });
    expect(s.top.num).toBe('31');
    expect(s.top.first.join(' ')).toBe(waiting.top.name);
    expect(s.rows.map((r) => r.id)).toEqual(['decisions', 'agents']);
    if (!s.tight) expect(Math.max(s.top.numPx, s.top.label.length * s.top.px * 1.2 + s.top.first.length * (s.top.firstPx + 4)) + 2 * s.rowH + HALL.eye + 2 * HALL.gap + 2 * HALL.pad).toBeLessThanOrEqual(H);
  });
  it('a queue nobody has read is not counted, never 0; the recorded problems stand in for it', () => {
    expect(waitingWords(undefined, []).n).toBeNull();
    expect(hallSpec({ ...base, W: 224, H: 180, waiting: undefined }).top.num).toBe('');
    expect(waitingWords(undefined, [{ id: 'g:problem:a', name: 'Choose the camera', title: 't' }])).toMatchObject({ n: 1, first: 'Choose the camera', item: { kind: 'operation', id: 'g:problem:a' } });
    expect(waitingWords({ count: 0 }, [])).toMatchObject({ n: 0, first: 'Nothing needs you now' });
  });
});

describe('what changed since the last visit', () => {
  const { sums } = buildPlanModel(floorFixture('pof').l0), day = new Date('2026-12-20T12:00:00Z');
  const room = sums.find((s) => s.state === 'measured' && (s.value ?? 0) > 5 && s.steps?.length);
  if (!room) throw new Error('the fixture has no counted room');
  const now = (v: Partial<typeof room>) => sums.map((s) => (s.id === room.id ? { ...s, ...v } : s));
  it('the first visit marks nothing, and the notes survive storage', () => {
    const notes = firstNotes(sums, day);
    expect(changesSince(sums, readNotes(writeNotes(notes))).size).toBe(0);
    expect(readNotes(writeNotes(notes))).toEqual(notes);
  });
  it('says how many entries were added and since when; another unit is never compared', () => {
    const notes = firstNotes(sums, day);
    expect([...changesSince(now({ value: (room.value ?? 0) + 3 }), notes)]).toEqual([[room.id, { more: 3, words: '3 more since 20 Dec' }]]);
    expect(changesSince(now({ value: (room.value ?? 0) - 1 }), notes).get(room.id)).toEqual({ words: '1 fewer since 20 Dec' });
    const other = { ...room.area, metrics: room.area.metrics.map((x) => ({ ...x, label: 'other things' })) };
    expect(changesSince(now({ value: (room.value ?? 0) + 3, area: other }), notes).size).toBe(0);
  });
  it('one is one, a fraction is short, and the day is the owner\u2019s own', () => {
    const steps = room.steps ?? [], late = new Date(2026, 11, 20, 0, 30);
    const flip = steps.findIndex((x) => stepLook(x) === 'progress');
    expect(flip).toBeGreaterThanOrEqual(0);
    const one = { steps: steps.map((x, i) => (i === flip ? { ...x, level: 'R4' as const } : x)) };
    expect(changesSince(now(one), firstNotes(sums, late)).get(room.id)?.words).toBe('1 more step proven since 20 Dec');
    expect(changesSince(now({ value: 0.3 }), firstNotes(now({ value: 0.1 }), late)).get(room.id)?.words).toBe('0.2 more since 20 Dec');
  });
  it('a damaged note is dropped, not guessed', () => {
    expect(readNotes('items\tabc\tentities\t1\t0\tmeasured\t2026-12-20\nnonsense').size).toBe(0);
  });
});

describe('how far a design is, in words', () => {
  const of = (counts: Record<string, number>) => decisionWords({ dimensions: Object.values(counts).reduce((n, x) => n + x, 0), counts } as Parameters<typeof decisionWords>[0]);
  it('one settled decision among proposals is a part, never most of it, as the room\u2019s note says', () => {
    expect(of({ confirmed: 1, proposed: 4 })).toBe('design confirmed in part');
    expect(of({ locked: 3, proposed: 1 })).toBe('design confirmed in part');
    expect(of({ confirmed: 1, evidenced: 1, na: 1 })).toBe('design confirmed');
    expect(of({ proposed: 2 })).toBe('design drafted, waits for you');
    expect(of({ confirmed: 1, open: 1 })).toBe('design still open');
  });
});
