/**
 * The room and the page of one record, over every production catalog: each step has one state and one name, and the
 * page's own state is what its row's steps add up to. The steps are given mixed results, because with an empty store
 * every reader says "missing" and two different rules look the same.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allCatalogPipelines } from '@/lib/catalog/pipeline-registry';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Index, buildL2Page } from '@/lib/floor/read/l2';
import { gameCatalogs } from '@/lib/floor/read/l2/catalog';
import { deleteArtifact, upsertArtifact, type PipelineArtifact } from '@/lib/pipeline-artifacts-db';

const RESULTS: readonly (PipelineArtifact['status'] | undefined)[] = ['pass', 'pending', undefined, 'pass', 'fail', 'deferred', 'pass'];
const RECORDS = 3;
const made: [string, string, string][] = [];
let g: FloorGame;
let index: ReturnType<typeof buildL2Index>;

const pof = (): FloorGame => {
  const r = floorGame('pof');
  if (!r.ok) throw new Error(r.error.error);
  return r.data;
};

beforeAll(() => {
  const before = pof();
  const ids = buildL2Index(before);
  for (const c of gameCatalogs(before)) {
    const steps = allCatalogPipelines().find((p) => p.catalogId === c)?.steps ?? [];
    Object.keys(ids[c] ?? {}).slice(0, RECORDS).forEach((id, i) => steps.forEach((s, k) => {
      // The first record has every step passed, the next two are mixed, each in its own order.
      const status = i === 0 ? 'pass' : RESULTS[(k * i + i) % RESULTS.length];
      if (!status) return;
      const data = i && k % 5 === 0 ? { note: 'Its test has not been run.' } : {};
      upsertArtifact({ catalogId: c, entityId: id, step: s.label, data, ueAssets: [], status, reason: 'test', updatedAt: '2026-12-21T10:00:00.000Z' });
      made.push([c, id, s.label]);
    }));
  }
  g = pof();
  index = buildL2Index(g);
});
afterAll(() => { for (const [c, id, step] of made) deleteArtifact(c, id, step); });

interface Page { state?: string; title?: string; l1?: { name?: string }; steps?: { name: string; state: string; extra?: boolean }[] }

describe('a record of a production catalog', () => {
  it('has the same name, state and steps in its room and on its page', () => {
    const wrong: string[] = [];
    let compared = 0;
    for (const c of gameCatalogs(g)) {
      const room = buildL1(g, c);
      const label = new Map((room?.facets ?? []).map((f) => [f.key, f.label]));
      for (const [id, pages] of Object.entries(index[c] ?? {}).slice(0, RECORDS)) {
        const row = room?.rows.find((r) => r.id === id);
        const steps = Object.entries(row?.coverage ?? {}).filter(([k]) => k.startsWith('step:'));
        for (const p of pages) {
          const item = buildL2Page(g, p.kind, p.key)?.item as Page | undefined;
          if (!row || !item) { wrong.push(`${c}/${id}: no ${row ? 'page' : 'row'}`); continue; }
          if ((item.title ?? item.l1?.name) !== row.name) wrong.push(`${c}/${id}: "${row.name}" in the room, "${item.title ?? item.l1?.name}" on the page`);
          const states = steps.map(([, v]) => v);
          const sum = states.every((s) => s === 'done') ? 'done' : states.every((s) => s === 'missing') ? 'missing' : 'partial';
          if (item.state !== undefined && states.length && item.state !== sum) wrong.push(`${c}/${id}: steps add up to ${sum}, the page says ${item.state}`);
          if (!item.steps) continue;
          compared += 1;
          const mine = item.steps.filter((s) => !s.extra).map((s) => `${s.name}: ${s.state}`);
          const rows = steps.map(([k, v]) => `${label.get(k)}: ${v}`);
          for (const x of rows) if (!mine.includes(x)) wrong.push(`${c}/${id}: the room has "${x}", the page does not`);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(compared).toBeGreaterThan(40);
  });
});
