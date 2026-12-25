/**
 * SERVER-ONLY. One pass over the quests: what the story checks compare a quest with (every other quest, the tables,
 * the game's vocabulary) is built once and handed to each quest, and a verdict is kept while nothing it was made from
 * changed. What makes a kept verdict stale:
 *  - the quest's own `quest.json` or judge report (the parsed object is a new one): all six checks of that quest;
 *  - ANOTHER quest's id, act, claimed beat, story reads and writes, cast, title or logline: the story check;
 *  - another quest's fingerprint or title: the uniqueness check; its line texts: the line check;
 *  - the economy table, the voice bibles, the quest rules or a places table: economy, lines, vocabulary.
 * One key covers the last three, so a change to any of them checks every quest again. Another quest's other words
 * (a save point's reason, a line's sound) check no one else again. The autosave check reads the quest only.
 */
import { assessQuest } from '@/lib/games/gtai-quest/assess';
import { loadQuestContext } from '@/lib/games/gtai-quest/loadContext';
import { questGameRoot, readShownLedger } from '@/lib/games/quests/questCopies';
import type { LineJudgeReport, QuestGuardContext, QuestPackage, QuestVerdict } from '@/lib/games/gtai-quest/types';

/** What the checks of another quest read from this one. Add a field here when a check starts to read it. */
const shared = new WeakMap<QuestPackage, string>();
function seenByOthers(p: QuestPackage): string {
  let text = shared.get(p);
  if (text === undefined) {
    text = JSON.stringify([p.id, p.act, p.claimsBeat, p.story, p.characters.map((c) => c.id), p.title, p.logline, p.fingerprint, p.lines.map((l) => l.text)]);
    shared.set(p, text);
  }
  return text;
}

const keyOf = (c: QuestGuardContext): string => JSON.stringify([
  c.economy, [...c.voiceBibles], c.rules ?? null, c.places ? [...c.places] : null, (c.ledger ?? []).map(seenByOthers),
]);

const verdicts = new WeakMap<QuestPackage, { key: string; judge: LineJudgeReport | null; verdict: QuestVerdict }>();

export interface QuestPass {
  /** The game's folder this pass looks in, or null. */
  gameRoot: string | null;
  /** `assessQuest` for one quest package against the whole ledger of this pass. Throws what the loader or a guard throws. */
  assess: (pkg: QuestPackage, judge: LineJudgeReport | null) => QuestVerdict;
}

export function questPass(root: string): QuestPass {
  let base: { context: QuestGuardContext; key: string } | undefined;
  const gameRoot = questGameRoot(root);
  return {
    gameRoot,
    assess(pkg, judge) {
      if (!base) {
        // The other quests a check compares with are the shown copies too.
        const context = loadQuestContext(root, null, gameRoot, readShownLedger(root, gameRoot).quests);
        base = { context, key: keyOf(context) };
      }
      const kept = verdicts.get(pkg);
      if (kept && kept.key === base.key && kept.judge === judge) return kept.verdict;
      const verdict = assessQuest(pkg.id, pkg, { ...base.context, judge }, pkg.overrides, pkg.id, pkg.provenance.fusedAt);
      verdicts.set(pkg, { key: base.key, judge, verdict });
      return verdict;
    },
  };
}
