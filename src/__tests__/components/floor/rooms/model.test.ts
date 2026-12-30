import { describe, expect, it } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL1 } from '@/lib/floor/types';
import { compileSearch, indexRoom, passes } from '@/components/floor/rooms/model/catalog';
import { deriveView, initialView, locate, pageOf, PAGE_SIZE } from '@/components/floor/rooms/model/view';
import { economyKpis, extraColumns, hostRoom, ledgerItems, lineStats, plannedFact } from '@/components/floor/rooms/model/story';
import { stripTracks, MAX_BINS } from '@/components/floor/rooms/mast/stripRuns';
import { roomPlan, wingRooms, railFigure } from '@/components/floor/rooms/model/rail';

const rtai = floorFixture('rtai');
const coll = (node: string) => rtai.l1.find((c) => c.node === node) as FloorL1;

describe('room catalog', () => {
  const idx = indexRoom(coll('characters'));

  it('indexes owner facets, gaps and unknowns honestly (unknown is never a gap)', () => {
    expect(idx.fs.map((f) => f.key)).toEqual(['lore', 'art', 'animations', 'audio', 'voice', 'moveset', 'ai']);
    const rivet = idx.entries.find((d) => d.id === 'rivet');
    // Moveset and AI are measured by nothing: the room's fact, so it does not make every record unknown.
    expect(idx.measured).toEqual([true, true, true, true, true, false, false]);
    expect(rivet?.unsure).toBe(false);
    expect(rivet?.gap).toBe(true);
    expect(idx.scan).toHaveLength(idx.entries.length);
  });

  it('searches names first, and field and state syntax narrows', () => {
    const name = compileSearch('kerf', idx.fs);
    expect(idx.entries.filter((d) => name(d) >= 0).map((d) => d.id)).toEqual(['kerf']);
    const missingVoice = compileSearch('missing:voice', idx.fs);
    expect(idx.entries.filter((d) => missingVoice(d) >= 0).every((d) => d.row.coverage.voice === 'missing')).toBe(true);
    expect(passes(idx.entries[0], { '@lore': 'done' })).toBe(idx.entries[0].row.coverage.lore === 'done');
  });

  it('libraries open on incomplete when that hides something; a located row is shown on its page with everything', () => {
    // Every character has a gap: a filter that hides nothing is not switched on.
    expect(initialView(idx, 'library').show).toBe('all');
    const enemies = indexRoom(coll('enemies'));
    expect(initialView(enemies, 'library')).toMatchObject({ show: 'all', order: 'work' });
    const v = { ...initialView(enemies, 'library'), show: 'gaps' as const };
    const d = deriveView(enemies, v);
    expect(d.counts.gaps + d.counts.clear + d.counts.unknown).toBe(d.counts.all);
    expect(d.visible.every((e) => e.gap)).toBe(true);
    const at = locate(idx, 'library', idx.entries[5]);
    expect(at.show).toBe('all');
    expect(at.sel).toBe(idx.entries[5].id);
    expect(at.page).toBe(Math.floor(5 / PAGE_SIZE));
  });

  it('story rooms show their acts until something narrows them', () => {
    const acts = indexRoom(coll('acts'));
    const v = { ...initialView(acts, 'story'), mode: 'acts' as const };
    expect(deriveView(acts, v).overview).toBe(true);
    expect(deriveView(acts, { ...v, q: 'line' }).overview).toBe(false);
  });

  it('locates the only row on the first page and falls back to that page when the row is gone', () => {
    const c = coll('characters');
    const single = indexRoom({ ...c, rows: c.rows.slice(0, 1) });
    const row = single.entries[0];
    expect(locate(single, 'library', row)).toMatchObject({ page: 0, sel: row.id });
    const empty = indexRoom({ ...c, rows: [] });
    const view = locate(empty, 'library', row);
    expect(view.page).toBe(0);
    expect(pageOf(deriveView(empty, view).visible, view.page)).toEqual([]);
  });

  it('locates a row on the last page of a large room after damaged rows are put first', () => {
    const c = coll('characters');
    const rows = Array.from({ length: 5001 }, (_, i) => ({ ...c.rows[0], id: `row-${i}`, unreadable: i === 5000 }));
    const many = indexRoom({ ...c, rows });
    const target = many.entries[4999];
    const view = locate(many, 'library', target);
    expect(view.page).toBe(50);
    expect(pageOf(deriveView(many, view).visible, view.page)).toEqual([target]);
  });
});

describe('story derivations', () => {
  it('economy: decisions first, every item keyed for its L2, absent values stay absent', () => {
    const items = ledgerItems(coll('economy'));
    expect(items).toHaveLength(13);
    expect(items.slice(0, 3).every((x) => x.item.kind === 'decision')).toBe(true);
    expect(items.find((x) => x.item.key === 'eco-scrap')?.item.value).toBeUndefined();
    const k = economyKpis(items);
    expect(k.map((x) => x.label)).toEqual(['decisions \u00B7 proposed', 'items read from them', 'with a stated value']);
    expect(k[2]).toEqual({ value: '2', of: '/10', label: 'with a stated value' });
  });

  it('dialogue merges into quests; lines counted from the line table', () => {
    expect(hostRoom('dialogue', () => true)).toBe('quests');
    expect(hostRoom('dialogue', () => false)).toBe('dialogue');
    const L = lineStats(coll('dialogue').rows, null);
    expect(L?.n).toBe(coll('dialogue').rows.length);
    expect(L?.temp).toBe(0);
    const lost = coll('dialogue').rows.map((r) => ({ ...r, coverage: { ...r.coverage, voiced: 'unknown' as const } }));
    expect(lineStats(lost, null)).toMatchObject({ voiced: 0, unknown: lost.length });
    expect(extraColumns(coll('quests'), true)).toEqual(['lines']);
  });

  it('achievements carry Block, Unlocks on and the planned count', () => {
    expect(extraColumns(coll('achievements'), false)).toEqual(['block', 'trigger']);
    expect(plannedFact(coll('achievements'))).toMatchObject({ value: '30-38', decision: 'tech.online' });
  });
});

describe('strip and rail', () => {
  it('bins a busy track to the screen without losing the whole room', () => {
    const c = coll('characters');
    const many: FloorL1 = { ...c, rows: Array.from({ length: 5000 }, (_, i) => ({ ...c.rows[i % c.rows.length], id: `r${i}`, coverage: { ...c.rows[0].coverage, art: i % 2 ? 'done' : 'missing' } })) };
    const idx = indexRoom(many);
    const tracks = stripTracks(idx.entries, idx.fs.length);
    expect(tracks[1].runs.length).toBeLessThanOrEqual(MAX_BINS);
    expect(tracks[1].runs[0].from).toBe(0);
    expect(tracks[1].runs[tracks[1].runs.length - 1].to).toBe(5000);
  });

  it('lists the wing in plan order without the merged dialogue room, unmeasured rooms with no figure', () => {
    const rp = roomPlan(rtai.l0);
    const story = wingRooms(rp, 'story');
    expect(story.map((r) => r.id)).not.toContain('dialogue');
    expect(story.map((r) => r.id)).toContain('quests');
    const economy = story.find((r) => r.id === 'economy');
    expect(economy && railFigure(economy.s)).toBeNull();
  });
});
