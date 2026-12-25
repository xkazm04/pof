/**
 * SERVER-ONLY (fs). The quest ledger: every quest folder under `games/gtai/quests/`, read and checked on this call.
 * It writes nothing, so a page that shows it is always current.
 */
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import type { QuestVerdict } from '@/lib/games/gtai-quest/types';
import { checkQuestStep, type QuestCheck } from '@/lib/games/quests/questChecks';
import { questPass } from '@/lib/games/quests/questPass';
import { listQuestIds } from '@/lib/games/quests/questCopies';
import { readQuestSnapshot } from '@/lib/games/quests/questRead';
import {
  CONTRACT_STEPS, contractEntityId, stepData, type ContractSnapshot, type ContractStepKey,
} from '@/lib/games/quests/questSnapshot';

export interface ContractStepRow {
  key: ContractStepKey;
  label: string;
  /** The folder read for this step. */
  data: Record<string, unknown>;
  acceptance: QuestCheck;
}

export interface ContractLedgerRow {
  questId: string;
  entityId: string;
  title: string;
  act: string;
  status: string;
  /** The guard verdict (null when the package does not parse). */
  verdict: QuestVerdict | null;
  blocked: boolean;
  steps: ContractStepRow[];
  snapshot: ContractSnapshot;
}

/** Check one snapshot, step by step. Pure over the snapshot. */
export function ledgerRow(snapshot: ContractSnapshot): ContractLedgerRow {
  const verdict = snapshot.guards.verdict;
  return {
    questId: snapshot.questId,
    entityId: contractEntityId(snapshot.questId),
    title: snapshot.plan.title || snapshot.questId,
    act: snapshot.plan.act,
    status: snapshot.plan.status,
    verdict,
    blocked: verdict?.blocked ?? false,
    steps: CONTRACT_STEPS.map(({ key, label }) => ({
      key, label, data: stepData(snapshot, key), acceptance: checkQuestStep(key, snapshot[key]),
    })),
    snapshot,
  };
}

/** Every quest of Poof's folders and the game's, derived from disk now: each file is read once however many quests there are. */
export function contractsLedger(root: string = resolveGamesRoot(), now: Date = new Date()): ContractLedgerRow[] {
  const pass = questPass(root);
  return listQuestIds(root, pass.gameRoot).map((id) => ledgerRow(readQuestSnapshot(root, id, now, pass)));
}
