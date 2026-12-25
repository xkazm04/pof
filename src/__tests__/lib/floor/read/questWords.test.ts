/** What the quest pages say of a quest's checks and of a quest that can not be read. */
import { rmSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildL1 } from '@/lib/floor/read/l1';
import { buildL2Page } from '@/lib/floor/read/l2';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { copyWords, STORY_CHECK, warningsOf } from '@/lib/floor/read/l2/questVerdictWords';
import { whyUnreadable } from '@/lib/games/quests/whyUnreadable';
import { assessQuest } from '@/lib/games/gtai-quest';
import type { QuestItem } from '@/lib/floor/model/l2/quest';
import { setProduction } from '@/lib/game-status/productionWrites';
import { setMeta } from '@/lib/game-status/writes';
import { ctx, CLEAN } from '@/__tests__/games/gtai-quest/fixtures';
import { questPackage, write, writeQuest } from '@/__tests__/lib/games/quests/questFixture';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const G = 'gtai';
const NOW = new Date('2026-12-25T10:00:00.000Z');
const WHY = 'The owner wants this newcomer.';
let base: string;
let db: Database.Database;

beforeAll(() => {
  base = makeTempDir('floor-quest-words-');
  vi.stubEnv('POF_GAMES_ROOT', base);
  vi.stubEnv('POF_GAME_ROOT_GTAI', path.join(base, 'game'));
  db = new Database(':memory:');
  setMeta(G, { pitch: 'Robots', engine: 'godot' }, { db, now: NOW });
  setProduction(G, { acts: [], characters: [], inventory: [] }, { db, now: NOW });
  writeQuest(base, 'let-through', { pkg: questPackage('let-through', { overrides: [{ guard: 'lines', reason: WHY, at: '2026-11-02' }] }) });
  writeQuest(base, 'half-written', { judge: false, runId: null });
  write(base, 'games/gtai/quests/half-written/quest.json', '{ "title": "Half');
  writeQuest(base, 'no-title', { pkg: { ...questPackage('no-title'), title: '' }, runId: null });
});
afterAll(() => { db.close(); vi.unstubAllEnvs(); rmSync(base, { recursive: true, force: true }); });

function game(): FloorGame {
  const g = floorGame(G, { db, now: NOW, root: path.join(base, 'game') });
  if (!g.ok) throw new Error(g.error.error);
  return g.data;
}
function page(id: string): QuestItem {
  const r = buildL2Page(game(), 'quest', id);
  if (!r) throw new Error(`no page for ${id}`);
  return r.item as QuestItem;
}

describe('the names of the checks', () => {
  it('has a plain name for every check that runs, and no name for one that does not', () => {
    const ran = assessQuest('x', CLEAN, ctx()).guards.map((g) => g.guard);
    expect(Object.keys(STORY_CHECK).sort()).toEqual([...ran].sort());
  });
});

describe('a check let through', () => {
  it('is counted as not passed, with the written reason', () => {
    const item = page('let-through');
    const checks = item.production.find((s) => s.key === 'guards');
    expect(item.allowed).toEqual([{ title: STORY_CHECK.lines, detail: `Let through with a written reason: ${WHY}` }]);
    expect(checks?.detail).toMatch(/\d of 6 checks passed\./);
    expect(checks?.detail).not.toMatch(/All 6|6 of 6/);
    expect(checks?.detail).toContain(`Let through with a written reason: ${STORY_CHECK.lines}. Reason: The owner wants this newcomer.`);
  });
  it('claims no approval of the council run', () => {
    expect(page('let-through').production.find((s) => s.key === 'council')?.detail).toBe('Written by the story council.');
  });
});

describe('a quest that can not be read', () => {
  it('opens, says why and where to look, and claims nothing', () => {
    const item = page('half-written');
    expect(item.unreadable).toBe('The file is not finished: it stops in the middle. Look in games/gtai/quests/half-written/quest.json in Poof\u2019s folder.');
    expect(item.beats).toEqual([]);
    expect(item.state).toBe('unknown');
    expect(item.production.map((s) => s.state)).toEqual(item.production.map(() => 'unknown'));
    expect(page('no-title').unreadable).toContain('Something is missing or written wrongly in the title.');
  });
  it('stands in the room as a record that can not be read', () => {
    const room = buildL1(game(), 'quests');
    const row = room?.rows.find((r) => r.id.endsWith('half-written'));
    expect(row).toMatchObject({ subtitle: 'Can not be read', unreadable: true, coverage: { quest: 'unknown' } });
    expect(JSON.stringify(row)).not.toMatch(/gtai\.quest|does not parse/);
  });
});

describe('reasons and warnings in plain words', () => {
  it('names the part that is wrong without the file\u2019s own field paths', () => {
    expect(whyUnreadable('schema: expected "gtai.quest/1", got undefined')).toBe('The file does not say it is a quest.');
    expect(whyUnreadable('beats[1].objective.verb: expected a string')).toBe('Something is missing or written wrongly in beat 2.');
    expect(whyUnreadable('overrides[0]: expected { guard, reason, at }')).toBe('Something is missing or written wrongly in check 1 of those let through.');
    expect(whyUnreadable('quest.json: unreadable JSON: Unexpected token } in JSON at position 4')).toContain('not written as JSON');
  });
  it('keeps what stops nothing apart', () => {
    const verdict = { subject: 'x', blockedBy: [], blocked: false, guards: [{ guard: 'autosave' as const, state: 'green' as const, basis: '', findings: [{ code: 'A', severity: 'warn' as const, message: 'no autosavePoints' }] }] };
    expect(warningsOf(verdict, { lines: new Map(), named: new Map() })).toEqual([{ title: STORY_CHECK.autosave, rows: ['No save points'] }]);
  });
});

describe('which copy of a quest is shown', () => {
  const file = 'quest.json';
  it('is quiet when the game\u2019s copy is shown and all is well', () => {
    expect(copyWords({ from: 'game', file }, true)).toBeUndefined();
  });
  it('says the quest is not in the game, only when the game could be looked in', () => {
    expect(copyWords({ from: 'poof', file }, true)).toContain('Not in the game yet');
    expect(copyWords({ from: 'poof', file }, false)).not.toContain('Not in the game yet');
  });
  it('says what differs, and whose copy can not be read', () => {
    expect(copyWords({ from: 'game', file, differs: ['the sound of 23 lines'] }, true)).toContain('differ in the sound of 23 lines. This page shows the game\u2019s.');
    expect(copyWords({ from: 'poof', file, unreadable: { copy: 'game', why: 'It is not finished.' } }, true)).toContain('The game\u2019s copy of this quest can not be read');
    expect(copyWords({ from: 'game', file, unreadable: { copy: 'poof', why: 'It is not finished.' } }, true)).toContain('Poof\u2019s copy of this quest can not be read. It is not finished.');
  });
});
