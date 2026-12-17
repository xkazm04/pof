/**
 * Floor Plan v2 writes: `setView` (rooms and the hall), `setMeta`'s countdown fields, and the eight-area ids
 * (a renamed id means its new one; a retired id is refused with its reason).
 */
import { describe, expect, it } from 'vitest';
import { StatusViewSchema, ViewBlockSchema, parseStatusSnapshot, type ViewBlock } from '@pof-std/contracts';
import { buildSnapshot, hasStatus } from '@/lib/game-status/snapshot';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { importAssets, setMeta, setView, writeDecision } from '@/lib/game-status/writes';

let n = 0;
const freshGame = () => `gs-v-${process.pid}-${Date.now().toString(36)}-${++n}`;
const T0 = new Date('2026-12-17T10:00:00.000Z');
const at = (ms: number) => new Date(T0.getTime() + ms);
const db = () => getStatusDb();
const historyOf = (g: string) => db().prepare('SELECT * FROM gs_history WHERE game_id = ? ORDER BY id').all(g) as Record<string, string | null>[];

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

const figure: ViewBlock = { type: 'figure', value: '5/10', unit: 'ready', label: 'Production checklist' };
const checklist: ViewBlock = {
  type: 'checklist', title: 'A shippable Godot project', source: 'Godot knowledge',
  items: [
    { label: 'Export presets for Windows', state: 'done', evidence: 'export_presets.cfg' },
    { label: 'CI export on every push', state: 'missing', problem: 'p-ci' },
  ],
};
const hall: ViewBlock[] = [
  figure,
  checklist,
  { type: 'facts', rows: [{ label: 'Engine', value: 'Godot 4.7.2' }] },
  { type: 'chips', items: [{ label: 'GDScript', state: 'info' }] },
  { type: 'text', text: 'Builds boot headless on Windows and Linux.' },
];

describe('setView', () => {
  it('round-trips an area view through the snapshot, with a view-set history line', () => {
    const g = freshGame();
    must(setMeta(g, { pitch: 'x' }, { now: T0 }));
    const r = must(setView(g, { target: 'tech', room: [figure, checklist], hall }, { now: at(1000) }));
    expect(r).toMatchObject({ target: 'tech', cleared: false, historyId: expect.any(Number) });
    const s = buildSnapshot(g, at(1000))!;
    expect(s.views).toEqual({ tech: { room: [figure, checklist], hall, by: 'Claude Code', updatedAt: at(1000).toISOString() } });
    expect(parseStatusSnapshot(s)).toMatchObject({ ok: true });
    expect(s.history[0]).toMatchObject({ kind: 'view-set', what: 'View set: Engine and tech (room 2 blocks, hall 5 blocks)' });
    expect(s.history[0].dimension).toBeUndefined();
  });

  it('a decision view (a renamed id means its new one) carries asset images; a dimension target has no room', () => {
    const g = freshGame();
    must(importAssets(g, [{ id: 'art/cast/keeper.png', name: 'Keeper' }], { now: T0 }));
    const cast: ViewBlock = {
      type: 'cards', title: 'Cast',
      items: [
        { name: 'Keeper', role: 'Lead', image: { asset: 'art/cast/keeper.png' }, tag: 'in game' },
        { name: 'The Sea', role: 'Antagonist', state: 'missing', lines: ['No portrait yet'] },
      ],
    };
    must(setView(g, { target: 'story.cast', hall: [cast] }, { now: at(1) }));
    must(setView(g, { target: 'production.milestones', hall: [figure] }, { now: at(2) }));
    const s = buildSnapshot(g, at(2))!;
    expect(Object.keys(s.views).sort()).toEqual(['ship.milestones', 'story.cast']);
    expect(s.views['story.cast'].hall).toEqual([cast]);
    expect(s.history[0]).toMatchObject({ kind: 'view-set', dimension: 'ship.milestones', what: 'View set: Milestones (hall 1 block)' });

    const hist = historyOf(g).length;
    const room = setView(g, { target: 'story.cast', room: [figure] });
    expect(room).toMatchObject({ ok: false, status: 400 });
    if (!room.ok) expect(room.error).toMatch(/^story\.cast is a decision: a decision view has no room/);
    expect(historyOf(g)).toHaveLength(hist);
  });

  it('refuses a malformed block with the zod path and message, word for word', () => {
    const g = freshGame();
    const long = { type: 'figure', value: 'x'.repeat(25) };
    const zodMsg = (ViewBlockSchema.safeParse(long).error?.issues[0].message) as string;
    const r = setView(g, { target: 'play', room: [long as ViewBlock] });
    expect(r).toMatchObject({ ok: false, status: 400 });
    if (!r.ok) expect(r.error).toBe(`room.0.value: ${zodMsg}`);

    const four = [figure, figure, figure, figure];
    const tooMany = StatusViewSchema.safeParse({ room: four, by: 'x', updatedAt: T0.toISOString() }).error?.issues[0].message as string;
    const r2 = setView(g, { target: 'play', room: four });
    if (!r2.ok) expect(r2.error).toBe(`room: ${tooMany}`);
    expect(r2.ok).toBe(false);

    const swatch = setView(g, { target: 'look', hall: [{ type: 'swatches', items: [{ name: 'Ink', color: 'red' }] } as unknown as ViewBlock] });
    if (!swatch.ok) expect(swatch.error).toBe('hall.0.items.0.color: must be #rrggbb');
    expect(swatch.ok).toBe(false);
    // Nothing was written, so the game was not onboarded.
    expect(hasStatus(g)).toBe(false);
  });

  it('refuses image refs to assets this game never imported, naming them', () => {
    const g = freshGame();
    must(importAssets(g, [{ id: 'art/a.png', name: 'A' }], { now: T0 }));
    const r = setView(g, {
      target: 'look',
      room: [{ type: 'images', items: [{ ref: { asset: 'art/a.png' } }, { ref: { asset: 'art/b.png' } }, { ref: { path: 'art/c.png' } }] }],
      hall: [{ type: 'steps', shape: 'spine', items: [{ label: 'Act 1', image: { asset: 'art/d.png' } }] }],
    });
    expect(r).toMatchObject({ ok: false, status: 400 });
    if (!r.ok) expect(r.error).toBe('unknown asset ids "art/b.png", "art/d.png": import them with importAssets first, or use { path }');
    expect(buildSnapshot(g, T0)!.views).toEqual({});
  });

  it('replaces the whole view, never merges; the same view again writes nothing; clear deletes', () => {
    const g = freshGame();
    must(setView(g, { target: 'ship', room: [figure], hall }, { now: at(1) }));
    expect(hasStatus(g)).toBe(true);
    must(setView(g, { target: 'ship', hall: [figure] }, { now: at(2) }));
    expect(buildSnapshot(g, at(2))!.views.ship).toEqual({ hall: [figure], by: 'Claude Code', updatedAt: at(2).toISOString() });
    const hist = historyOf(g).length;
    expect(must(setView(g, { target: 'ship', hall: [figure] }, { now: at(3) }))).toEqual({ target: 'ship', cleared: false });
    expect(historyOf(g)).toHaveLength(hist);

    expect(must(setView(g, { target: 'ship', clear: true }, { now: at(4) }))).toMatchObject({ target: 'ship', cleared: true });
    const s = buildSnapshot(g, at(4))!;
    expect(s.views).toEqual({});
    expect(s.history[0]).toMatchObject({ kind: 'view-set', what: 'View cleared: Ship and production' });
    expect(must(setView(g, { target: 'ship', clear: true }))).toEqual({ target: 'ship', cleared: false });
    expect(setView(g, { target: 'ship', clear: true, hall: [figure] })).toMatchObject({ ok: false, status: 400 });
    expect(setView(g, { target: 'ship' })).toMatchObject({ ok: false, status: 400 });
  });

  it('refuses an unknown or retired target', () => {
    const g = freshGame();
    const r = setView(g, { target: 'kitchen', hall: [figure] });
    if (!r.ok) expect(r.error).toMatch(/^unknown view target "kitchen"/);
    const retired = setView(g, { target: 'knowhow.framework', hall: [figure] });
    if (!retired.ok) expect(retired.error).toMatch(/^knowhow\.framework left the status on 2026-12-17/);
    expect(r.ok || retired.ok).toBe(false);
  });

  it('a stored view that no longer parses is skipped, never fatal', () => {
    const g = freshGame();
    must(setView(g, { target: 'tech', room: [figure] }, { now: T0 }));
    must(setView(g, { target: 'play', room: [figure] }, { now: T0 }));
    db().prepare(`UPDATE gs_views SET room_json = '{not json' WHERE game_id = ? AND target = 'tech'`).run(g);
    db().prepare(`UPDATE gs_views SET room_json = '[{"type":"hologram"}]' WHERE game_id = ? AND target = 'play'`).run(g);
    must(setView(g, { target: 'rights', hall: [figure] }, { now: T0 }));
    const s = buildSnapshot(g, T0)!;
    expect(Object.keys(s.views)).toEqual(['rights']);
    expect(parseStatusSnapshot(s)).toMatchObject({ ok: true });
  });
});

describe('setMeta: the countdown', () => {
  it('stores launchLabel and milestones sorted by date, and the snapshot carries them', () => {
    const g = freshGame();
    const milestones = [
      { label: 'Steam page live', date: '2027-02-01' },
      { label: 'Vertical slice', date: '2027-01-10', done: true },
      { label: 'Next Fest demo', date: '2027-06-09' },
    ];
    const r = must(setMeta(g, { launchAt: '2027-06-09T17:00:00.000Z', launchLabel: 'Steam Next Fest', milestones }, { now: T0 }));
    expect(r.changed).toEqual(['launchAt', 'launchLabel', 'milestones']);
    const s = buildSnapshot(g, T0)!;
    expect(s.meta).toMatchObject({
      launchAt: '2027-06-09T17:00:00.000Z', launchLabel: 'Steam Next Fest',
      milestones: [milestones[1], milestones[0], milestones[2]],
    });
    expect(parseStatusSnapshot(s)).toMatchObject({ ok: true });
    // The same milestones in another order are the same stored value: no change, no history.
    const hist = historyOf(g).length;
    expect(must(setMeta(g, { milestones: [milestones[2], milestones[1], milestones[0]] }, { now: at(1) })).changed).toEqual([]);
    expect(historyOf(g)).toHaveLength(hist);
  });

  it('refuses a long label, a bad date, and more than eight milestones, writing nothing', () => {
    const g = freshGame();
    expect(setMeta(g, { launchLabel: 'x'.repeat(61) })).toMatchObject({ ok: false, status: 400 });
    const bad = setMeta(g, { milestones: [{ label: 'Demo', date: '2027-6-9' }] });
    if (!bad.ok) expect(bad.error).toBe('milestones.0.date: must be a date: YYYY-MM-DD');
    expect(bad.ok).toBe(false);
    const nine = Array.from({ length: 9 }, (_, i) => ({ label: `M${i}`, date: `2027-01-0${i + 1}` }));
    expect(setMeta(g, { milestones: nine })).toMatchObject({ ok: false, status: 400 });
    expect(setMeta(g, { milestones: [] })).toMatchObject({ ok: false, status: 400 });
    expect(hasStatus(g)).toBe(false);
  });
});

describe('the eight-area ids', () => {
  it('a write naming a renamed id lands on the new id', () => {
    const g = freshGame();
    const r = must(writeDecision(g, { dimension: 'production.budget', action: 'propose', proposal: '$20 a week' }, { now: T0 }));
    expect(r.dimension).toBe('ship.budget');
    expect(buildSnapshot(g, T0)!.dimensions['ship.budget']).toMatchObject({ state: 'proposed', proposal: '$20 a week' });
    expect(db().prepare('SELECT count(*) AS c FROM gs_decisions WHERE game_id = ? AND dimension = ?').get(g, 'production.budget')).toEqual({ c: 0 });
  });

  it('a write naming a retired id is refused with the reason it left', () => {
    const g = freshGame();
    const r = writeDecision(g, { dimension: 'knowhow.framework', action: 'propose', proposal: 'riso-noir' });
    expect(r).toMatchObject({ ok: false, status: 400 });
    if (!r.ok) {
      expect(r.error).toMatch(/^knowhow\.framework left the status on 2026-12-17: the framework pack and rules are the agent's settings now/);
      expect(r.error).toMatch(/tech\.engine/);
    }
  });
});
