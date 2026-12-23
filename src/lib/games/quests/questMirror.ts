/**
 * SERVER-ONLY. The mirror `POST /api/games/gtai/quests/sync` writes after `/gta --quest` changed a package: per quest one
 * entity `gtai-<id>` and one row per step, with the verdict the server read from the folder. Quest folders are never
 * written here. The tables are `questMirrorDb.ts`'s.
 */
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import { authoringProfileOf } from '@/lib/games/registry';
import { ledgerRow, type ContractStepRow } from '@/lib/games/quests/questLedger';
import { mirroredEntityIds, writeMirror } from '@/lib/games/quests/questMirrorDb';
import { listQuestIds, readQuestSnapshot } from '@/lib/games/quests/questRead';
import { CONTRACTS_CATALOG, contractEntityId, type ContractSnapshot } from '@/lib/games/quests/questSnapshot';

/** The mirror entity for a snapshot: id `gtai-<questId>`, GTAI's authoring profile, the snapshot in `data`. */
export function contractEntity(snapshot: ContractSnapshot) {
  const act = snapshot.plan.act || 'unknown-act';
  return {
    id: contractEntityId(snapshot.questId),
    catalogId: CONTRACTS_CATALOG,
    name: snapshot.plan.title || snapshot.questId,
    categoryPath: [act],
    tags: [act, snapshot.plan.status || 'unparsed'],
    lifecycle: 'planned' as const,
    // The stored type has no quest-sync door; the council is GTAI's design intake.
    provenance: { kind: 'authored' as const, canonProfile: authoringProfileOf('gtai'), authoredVia: 'intake' as const, authoredAt: snapshot.derivedAt },
    data: { questId: snapshot.questId, questDir: snapshot.questDir, snapshot },
  };
}

/** The entity's state, summed up from its steps: only a passed run of the game makes it `verified`. */
function lifecycleOf(steps: readonly ContractStepRow[]) {
  const any = (status: ContractStepRow['acceptance']['status']) => steps.some((s) => s.acceptance.status === status);
  const ranInGame = steps.some((s) => s.acceptance.tier === 'L3' && s.acceptance.status === 'pass');
  const state = any('fail') ? 'failed' : any('pending') ? 'scaffolded' : ranInGame ? 'verified' : 'wired';
  return { state, ranInGame } as const;
}

export interface SyncedQuest {
  questId: string;
  entityId: string;
  steps: { label: string; status: string; tier: string; reason?: string }[];
}

export interface SyncSummary {
  synced: SyncedQuest[];
  /** Mirror entities whose quest folder no longer exists — reported, never deleted. */
  orphans: string[];
}

/** Mirror every quest folder (or one). Throws only on a DB failure. */
export function syncContracts(root: string = resolveGamesRoot(), only?: string, now: Date = new Date()): SyncSummary {
  const ids = listQuestIds(root);
  const synced = ids.filter((id) => !only || id === only).map((questId) => {
    const snapshot = readQuestSnapshot(root, questId, now);
    const { entityId, steps } = ledgerRow(snapshot);
    writeMirror(contractEntity(snapshot), steps, lifecycleOf(steps));
    return {
      questId, entityId,
      steps: steps.map(({ label, acceptance: { status, tier, reason } }) => ({ label, status, tier, ...(reason ? { reason } : {}) })),
    };
  });
  const live = new Set(ids.map(contractEntityId));
  return { synced, orphans: mirroredEntityIds().filter((id) => !live.has(id)) };
}
