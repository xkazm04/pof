/**
 * One pass over the quests: the verdicts are exactly those of checking each quest against its own freshly built
 * context, the number of files read grows with the number of quests and not with its square, an unchanged quest is
 * not read or checked again, and a change to what a check compares with is seen. Real guards, a temp root.
 */
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { assessQuest } from '@/lib/games/gtai-quest/assess';
import { loadLedger, loadQuestContext } from '@/lib/games/gtai-quest/loadContext';
import type { LineJudgeReport } from '@/lib/games/gtai-quest/types';
import { contractsLedger } from '@/lib/games/quests/questLedger';
import { questStamp } from '@/lib/games/quests/questStamp';
import { questPackage, write, writeQuest } from './questFixture';

const BASE = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-questpass-${process.pid}-${Date.now()}`;
process.env.POF_GAME_ROOT_GTAI = `${BASE}/no-game`;
let roots = 0;
const newRoot = () => `${BASE}/r${++roots}`;

afterEach(() => { vi.restoreAllMocks(); });
afterAll(() => { fs.rmSync(BASE, { recursive: true, force: true }); });

const quests = (root: string, n: number) => {
  for (let i = 0; i < n; i++) writeQuest(root, `q${i}`, { runId: null });
  write(root, 'games/gtai/voices/don-fax.md', 'dry');
};

/** The old way: a context of its own for every quest. */
const oldWay = (root: string) => loadLedger(root).map((p) => {
  const file = path.join(root, `games/gtai/quests/${p.id}/verdicts/lines.judge.json`);
  const judge = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as LineJudgeReport) : null;
  return assessQuest(p.id, p, loadQuestContext(root, judge), p.overrides, p.id, p.provenance.fusedAt);
});
const verdictsOf = (root: string) => contractsLedger(root).flatMap((r) => (r.verdict ? [r.verdict] : []));
const uniqueness = (root: string, id: string) => contractsLedger(root).find((r) => r.questId === id)!.verdict!.guards.find((g) => g.guard === 'uniqueness')!;

/** Files of `root` opened while `run` runs. */
function reads(root: string, run: () => unknown): number {
  // `readFileSync` of the packages and `openSync` of the frames: node's own open inside a read is not counted twice.
  const [whole, opened] = [vi.spyOn(fs, 'readFileSync'), vi.spyOn(fs, 'openSync')];
  run();
  const n = [...whole.mock.calls, ...(opened.mock.calls as unknown[][]).filter((c) => String(c[0]).endsWith('.png'))]
    .filter((c) => path.resolve(String(c[0])).startsWith(path.resolve(root))).length;
  vi.restoreAllMocks();
  return n;
}

describe('contractsLedger in one pass', () => {
  it('judges one quest, many quests and broken ones as a context of their own would', () => {
    for (const n of [1, 12]) {
      const root = newRoot();
      quests(root, n);
      expect(JSON.stringify(verdictsOf(root))).toBe(JSON.stringify(oldWay(root)));
      expect(verdictsOf(root)).toHaveLength(n);
    }
    const root = newRoot();
    quests(root, 5);
    write(root, 'games/gtai/quests/q1/quest.json', '{ "schema": ');
    write(root, 'games/gtai/quests/q2/quest.json', { schema: 'gtai.quest/1', id: 'q2' });
    write(root, 'games/gtai/quests/q3/verdicts/lines.judge.json', 'nonsense');
    const rows = contractsLedger(root);
    expect(rows).toHaveLength(5);
    expect(rows.filter((r) => !r.verdict).map((r) => r.questId)).toEqual(['q1', 'q2']);
    // q3's judge report does not read, so the old way is asked without one, as the ledger asks it.
    fs.rmSync(path.join(root, 'games/gtai/quests/q3/verdicts'), { recursive: true });
    expect(JSON.stringify(verdictsOf(root))).toBe(JSON.stringify(oldWay(root)));
  });

  it('reads each file once, however many quests there are', () => {
    const cost = (n: number) => { const root = newRoot(); quests(root, n); return reads(root, () => contractsLedger(root)); };
    const [ten, forty] = [cost(10), cost(40)];
    expect(forty - ten).toBeLessThanOrEqual(30 * 4);
  });

  it('reads nothing when nothing changed, and only the changed file when one did', () => {
    const root = newRoot();
    quests(root, 10);
    contractsLedger(root);
    const before = questStamp(root);
    expect(reads(root, () => { contractsLedger(root); expect(questStamp(root)).toBe(before); })).toBe(0);
    write(root, 'games/gtai/quests/q4/quest.json', questPackage('q4', { goal: 'Another goal entirely.' }));
    expect(questStamp(root)).not.toBe(before);
    expect(reads(root, () => contractsLedger(root))).toBeLessThanOrEqual(2);
  });

  it('keeps a verdict until something it was made from changes', () => {
    const root = newRoot();
    quests(root, 2);
    const first = contractsLedger(root)[0].verdict;
    write(root, 'games/gtai/quests/q1/quest.json', questPackage('q1', { autosavePoints: [{ id: 'as-b1', beat: 'b1', at: 'start', why: 'Another reason.' }] }));
    expect(contractsLedger(root)[0].verdict).toBe(first);

    // Another quest takes this one's title, shape and all: the uniqueness check of the unchanged quest runs again.
    write(root, 'games/gtai/quests/q1/quest.json', questPackage('q1', { title: 'Quest q0' }));
    expect(uniqueness(root, 'q0').findings.map((f) => f.code)).toContain('DUPLICATE_TITLE');

    const kept = contractsLedger(root)[0].verdict;
    write(root, 'games/gtai/voices/clerk-7.md', 'flat');
    expect(contractsLedger(root)[0].verdict).not.toBe(kept);
  });

  it('asks by stamps: art, a judge report and a new quest all change the stamp', () => {
    const root = newRoot();
    quests(root, 1);
    const seen = new Set([questStamp(root)]);
    write(root, 'games/gtai/quests/q0/art/clerk-7/front.png', 'x');
    seen.add(questStamp(root));
    write(root, 'games/gtai/quests/q0/verdicts/lines.judge.json', '{}');
    seen.add(questStamp(root));
    writeQuest(root, 'q9');
    seen.add(questStamp(root));
    expect(seen.size).toBe(4);
  });
});
