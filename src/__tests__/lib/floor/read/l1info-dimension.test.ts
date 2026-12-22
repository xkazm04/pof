/**
 * The `dimension` pages (`read/l2/dimension`) over a store written through the real doors, on an in-memory DB: every
 * indexed decision builds a page that parses `FloorL2Schema`; a draft is never an answer; the Studio's bookkeeping
 * leaves the ruling's text; checks, problems and links come from what is stored and nothing else.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { originWords, parseRuling } from '@/lib/floor/model/l2/dimensionRuling';
import type { DimensionItem } from '@/lib/floor/model/l2/dimension';
import type { FloorGame } from '@/lib/floor/read/game';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Page } from '@/lib/floor/read/l2';
import { dimensionFamily, historyWords } from '@/lib/floor/read/l2/dimension';
import { hasCode } from '@/lib/floor/model/l2/codeText';
import { FloorL2Schema } from '@/lib/floor/types';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setProduction } from '@/lib/game-status/productionWrites';
import { addEvidence, fixProblem, openProblem, setMeta, writeDecision } from '@/lib/game-status/writes';
import { REGISTERED_GAME_SHAPE } from '@/lib/games/registry';

const G = 'lanternfall';
const T0 = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); });
afterEach(() => { db.close(); });

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

function seed(): void {
  const o = { db, now: T0 };
  must(setMeta(G, { pitch: 'A lantern-lit mystery', engine: 'web' }, o));
  must(writeDecision(G, { dimension: 'vision.pitch', action: 'propose', proposal: 'A lantern-lit mystery in a drowned town.', source: 'docs/pitch.md:3' }, o));
  must(writeDecision(G, { dimension: 'play.loop', action: 'confirm', value: 'Explore, light, solve - owner note: keep the nights short (picked in Decision Studio: play.loop round 2 C)', reason: 'Follows vision.audience', source: 'studio:play.loop' }, o));
  must(writeDecision(G, { dimension: 'tech.playtimeAi', action: 'na', reason: 'Not sold in stores' }, o));
  must(addEvidence(G, { dimension: 'play.loop', name: 'Loop walk', passed: false, runRef: 'runs/1.json', checked: '2026-12-20T10:00:00.000Z' }, o));
  must(openProblem(G, { id: 'p-loop', kind: 'conflict', dimension: 'play.loop', severity: 'attention', title: 'Two documents disagree', cause: 'old doc', action: { who: 'owner', what: 'Pick one', needsHuman: true, choices: [{ label: 'Short nights', then: 'the old doc is rewritten' }] } }, o));
  must(openProblem(G, { id: 'p-old', kind: 'stale-doc', dimension: 'play.loop', severity: 'attention', title: 'An old name', cause: 'old doc', action: { who: 'agent', what: 'Rename it', needsHuman: false, choices: [] } }, o));
  must(fixProblem(G, { id: 'p-old' }, o));
  must(setProduction(G, { metrics: [{ id: 'fps', label: 'Frame rate', kind: 'perf', value: 60, unit: 'fps', target: 30, better: 'higher', at: '2026-12-20T10:00:00.000Z' }] }, o));
}

function game(withSnapshot = true): FloorGame {
  const snapshot = withSnapshot ? buildSnapshot(G, T0, { db }) : null;
  return { id: G, def: { id: G, title: 'Lanternfall', engine: { kind: 'web', root: null }, ...REGISTERED_GAME_SHAPE }, root: null, snapshot, db, now: T0, dataIds: [G] };
}

const ctx = (g: FloorGame) => ({ game: g, media: new Map() }) as Parameters<typeof dimensionFamily.index>[0];

function page(key: string): DimensionItem {
  const p = buildL2Page(game(), 'dimension', key);
  if (!p) throw new Error(`no page ${key}`);
  const item = FloorL2Schema.parse(p).item;
  if (item.kind !== 'dimension') throw new Error('not a dimension');
  return item;
}

describe('dimension pages', () => {
  it('indexes exactly the decision cards the rooms show, and every decision builds a page', () => {
    seed();
    const g = game();
    const entries = dimensionFamily.index(ctx(g));
    const rooms = new Set(entries.flatMap((e) => (e.from ? [e.from.node] : [])));
    expect([...rooms].sort()).toEqual(['ai-difficulty', 'combat', 'controls', 'economy', 'llm-cost', 'saving', 'tech', 'vision']);
    for (const room of rooms) {
      const cards = (buildL1(g, room)?.cards ?? []).flatMap((c) => (c.key ? [c.key] : []));
      expect(entries.filter((e) => e.from?.node === room).map((e) => e.key).sort()).toEqual(cards.sort());
    }
    const keys = new Set(entries.map((e) => e.key));
    expect(keys.size).toBe(Object.keys(g.snapshot?.dimensions ?? {}).length);
    for (const k of keys) expect(page(k).dimension).toBe(k);
  });

  it('names a draft a draft, and never says who settled it', () => {
    seed();
    const p = page('vision.pitch');
    expect(p).toMatchObject({ basis: 'draft', settled: false, state: 'proposed', ruling: 'A lantern-lit mystery in a drowned town.', hallId: `${G}:vision.pitch` });
    expect(p.decidedBy).toBeUndefined();
    expect(p.origin).toBe('Read from the game\u2019s own documents');
  });

  it('takes the note and the pick out of a Studio answer and names decisions in free text', () => {
    seed();
    const p = page('play.loop');
    expect(p).toMatchObject({ basis: 'answer', settled: true, ruling: 'Explore, light, solve', ownerNote: 'keep the nights short', pick: { round: 2, label: 'C' } });
    expect(p.reason).not.toContain('vision.audience');
  });

  it('shows stored checks and problems, open ones first, with their choices', () => {
    seed();
    const p = page('play.loop');
    // The check is dated before the confirm (written at T0), so it proves an earlier wording: stale (B4).
    expect(p.checks).toEqual([{ name: 'Loop walk', passed: false, at: '2026-12-20T10:00:00.000Z', ref: 'runs/1.json', stale: true }]);
    expect(p.changedAt).toBe(T0.toISOString());
    expect(p.problems.map((x) => [x.id, x.open])).toEqual([['p-loop', true], ['p-old', false]]);
    expect(p.problems[0]).toMatchObject({ needsYou: true, choices: [{ label: 'Short nights', then: 'the old doc is rewritten' }] });
    expect(page('vision.pitch').problems).toEqual([]);
  });

  it('leaves out what is not stored', () => {
    seed();
    const p = page('story.setting');
    expect(p.basis).toBe('none');
    expect(p.ruling).toBeUndefined();
    expect([p.checks, p.problems, p.rounds, p.items]).toEqual([[], [], [], []]);
    expect(p.neighbours.every((n) => n.id.startsWith('story.'))).toBe(true);
  });

  it('has no page without a status, and none for an unknown decision', () => {
    seed();
    expect(dimensionFamily.index(ctx(game(false)))).toEqual([]);
    expect(buildL2Page(game(false), 'dimension', 'vision.pitch')).toBeNull();
    expect(buildL2Page(game(), 'dimension', 'vision.nope')).toBeNull();
  });
});

describe('no code name outside the owner\u2019s own words', () => {
  it('rows and history of every decision read without paths, commands and data names', () => {
    seed();
    const o = { db, now: T0 };
    must(writeDecision(G, { dimension: 'tech.repo', action: 'propose', proposal: 'Its own repo at C:\\games\\lantern, docs in docs/design.md.', source: 'docs/pitch.md:9' }, o));
    must(openProblem(G, { id: 'p-path', kind: 'stale-doc', dimension: 'tech.repo', severity: 'attention', title: 'docs/old.md still names the old repo', cause: 'x', action: { who: 'agent', what: 'Edit docs/old.md', needsHuman: false, choices: [] } }, o));
    const p = page('tech.repo');
    expect(p.ruling).toBe('Its own repo at C:\\games\\lantern, docs in docs/design.md.');
    for (const id of Object.keys(game().snapshot?.dimensions ?? {})) {
      const x = page(id);
      const said = [...x.neighbours, ...x.dependsOn, ...x.unblocks].map((n) => n.text ?? '').concat(x.history.flatMap((h) => [h.what, h.to ?? '']));
      expect(said.filter(hasCode)).toEqual([]);
    }
  });
  it('a history line drops the page\u2019s own name and a check\u2019s run', () => {
    expect(historyWords('Proposed: Pitch', 'Pitch')).toBe('Proposed');
    expect(historyWords('Evidence failed: bench 316353ca1 build/evidence/bench.json', 'Pitch')).toBe('A check failed');
    expect(historyWords('Problem found: docs/x.md is old', 'Pitch')).toBe('A problem was found');
  });
});

describe('ruling words', () => {
  it('keeps a plain answer as it is', () => {
    expect(parseRuling('Six acts.')).toEqual({ text: 'Six acts.' });
    expect(originWords(undefined)).toBeUndefined();
    expect(originWords('ui')).toBe('Answered in Poof');
  });
});
