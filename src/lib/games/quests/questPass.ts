/**
 * SERVER-ONLY. One pass over the quests: what the story checks compare a quest with (every other quest, the tables,
 * the game's vocabulary) is built once and handed to each quest, and each check's verdict is kept while nothing it was
 * made from changed. A change to the quest's own `quest.json` runs all six of its checks again. Another quest, or a
 * table, makes these run again:
 *  - story: any quest's id, act, claimed beat, story reads and writes, or cast (titles are in no finding of it);
 *  - line: any quest's line texts, or the voice bibles; also the quest's judge report;
 *  - uniqueness: any quest's id, title or fingerprint;
 *  - economy: the economy table; vocabulary: the quest rules or a places table; autosave: nothing else.
 */
import { assessQuest, type AssessShared } from '@/lib/games/gtai-quest/assess';
import { lineIndex, type LineIndex } from '@/lib/games/gtai-quest/lineGuard';
import { loadQuestContext } from '@/lib/games/gtai-quest/loadContext';
import type { GuardId, GuardVerdict, LineJudgeReport, QuestGuardContext, QuestPackage, QuestVerdict } from '@/lib/games/gtai-quest/types';
import { questGameRoot, readShownLedger } from '@/lib/games/quests/questCopies';

/** What each check reads beyond the quest itself. Add a field here when a check starts to read it. */
const readBy = (c: QuestGuardContext): Record<GuardId, unknown> => {
  const ledger = c.ledger ?? [];
  return {
    story: ledger.map((p) => [p.id, p.act, p.claimsBeat, p.story, p.characters.map((x) => x.id)]),
    lines: [[...c.voiceBibles], ledger.map((p) => [p.id, p.lines.map((l) => l.text)])],
    uniqueness: ledger.map((p) => [p.id, p.title, p.fingerprint]),
    economy: c.economy,
    vocabulary: [c.rules ?? null, c.places ? [...c.places] : null],
    autosave: null,
  };
};

/** One number per distinct text of a check's inputs, so a kept verdict is compared by a number. */
const seen = new Map<string, { text: string; version: number }>();
let versions = 0;
function versionOf(slot: string, text: string): number {
  const last = seen.get(slot);
  if (last?.text === text) return last.version;
  seen.set(slot, { text, version: ++versions });
  return versions;
}

interface Kept { key: string; verdict: GuardVerdict }
const verdicts = new WeakMap<QuestPackage, { key: string; judge: LineJudgeReport | null; verdict: QuestVerdict; guards: Map<GuardId, Kept> }>();

export interface QuestPass {
  /** The game's folder this pass looks in, or null. */
  gameRoot: string | null;
  /** `assessQuest` for one quest package against the whole ledger of this pass. Throws what the loader or a guard throws. */
  assess: (pkg: QuestPackage, judge: LineJudgeReport | null) => QuestVerdict;
}

export function questPass(root: string): QuestPass {
  let base: { context: QuestGuardContext; keys: Record<GuardId, string>; key: string; shared: AssessShared } | undefined;
  const gameRoot = questGameRoot(root);
  const build = () => {
    // The other quests a check compares with are the shown copies too.
    const context = loadQuestContext(root, null, gameRoot, readShownLedger(root, gameRoot).quests);
    const keys = Object.fromEntries(Object.entries(readBy(context)).map(([guard, read]) => [guard, String(versionOf(`${root}\0${guard}`, JSON.stringify(read ?? null)))])) as Record<GuardId, string>;
    let lines: LineIndex | undefined;
    const shared: AssessShared = { lines: () => (lines ??= lineIndex(context.ledger)), story: { ledger: context.ledger } };
    return { context, keys, key: Object.values(keys).join(' '), shared };
  };
  return {
    gameRoot,
    assess(pkg, judge) {
      base ??= build();
      const { context, keys, key, shared } = base;
      const was = verdicts.get(pkg);
      if (was && was.key === key && was.judge === judge) return was.verdict;
      const guards = new Map<GuardId, Kept>();
      const verdict = assessQuest(pkg.id, pkg, { ...context, judge }, pkg.overrides, pkg.id, pkg.provenance.fusedAt, {
        ...shared,
        kept: (guard, run) => {
          const old = was?.guards.get(guard);
          const same = old && old.key === keys[guard] && (guard !== 'lines' || was?.judge === judge);
          const next = same ? old : { key: keys[guard], verdict: run() };
          guards.set(guard, next);
          return next.verdict;
        },
      });
      verdicts.set(pkg, { key, judge, verdict, guards });
      return verdict;
    },
  };
}
