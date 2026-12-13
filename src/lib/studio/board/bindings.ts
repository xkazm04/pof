/**
 * Server-only: the real `DoorBindings` for one thread (spark game-cockpit Phase B). Each answers whether an identity a
 * card names exists right now, by asking the reader that owns it: the decisions board (asks), the art readers
 * (rounds), the nights readers (`listNights`, incl. the Studio page), the catalog registry + seeds (entity steps), the
 * voice room (characters), the thread's worktree (paths, git refs) and the combat sim presets.
 */
import { execFileSync } from 'node:child_process';
import '@/lib/catalog/pipelines/registry.generated'; // side-effect: register all pipelines
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import { seededEntities } from '@/lib/catalog/seed';
import { SCENARIO_PRESETS } from '@/lib/combat/gas-balance-presets';
import { readArtRound } from '@/lib/games/art/readArtRounds';
import { decisionsRootFor } from '@/lib/games/decisions/decisionsConfig';
import { readAsks } from '@/lib/games/decisions/readDecisions';
import { listNights, readNightPage } from '@/lib/games/nights/readNights';
import type { GameDef } from '@/lib/games/types';
import { castingCharacters } from '@/lib/voice/castingView';
import { getVoiceDb, questRoot } from '@/lib/voice/conn';
import type { DoorBindings } from '@/lib/studio/boardDoor';
import { isGitRef, lexicalWorktreePath, resolveWorktreeFile } from '@/lib/studio/board/worktreePath';
import { studioAskLane } from '@/lib/studio/studioTypes';
import type { ThreadRow } from '@/lib/studio/threadStore';

/** Git calls made while validating are bounded (the brief's file route uses the same budget). */
export const GIT_TIMEOUT_MS = 10_000;

/** The economy simulator has no named presets in PoF yet; `default` runs its default config. */
export const ECONOMY_PRESETS: readonly string[] = ['default'];

export function realBindings(game: GameDef, thread: Pick<ThreadRow, 'slug' | 'worktree'>): DoorBindings {
  const noWorktree = `thread ${thread.slug} has no worktree (the inbox thread shows no files)`;
  return {
    ask(askId) {
      const root = decisionsRootFor(game.id);
      if (!root) return `${game.id} has no decision board`;
      const ask = readAsks(root).asks.find((a) => a.id === askId);
      if (!ask) return `no ask ${askId} on the decisions board`;
      return ask.lane === studioAskLane(thread.slug) ? null : `ask ${askId} belongs to lane ${ask.lane}, not this thread`;
    },
    artRound(round) {
      return readArtRound(game, round) ? null : `no art round ${round} with images`;
    },
    night(night, lane) {
      if (!listNights(game).nights.some((n) => n.night === night)) return `no night ${night} in ${game.id}'s night room`;
      if (lane === undefined) return null;
      return readNightPage(game, night)?.lanes.some((l) => l.id === lane) ? null : `night ${night} has no lane ${lane}`;
    },
    entityStep(catalogId, entityId, step) {
      const pipeline = getCatalogPipeline(catalogId);
      if (!pipeline) return `${catalogId} is not a registered catalog pipeline`;
      if (!seededEntities(catalogId).some((e) => e.id === entityId)) return `${catalogId} has no entity ${entityId}`;
      return pipeline.steps.some((s) => s.label === step) ? null : `${catalogId} has no step "${step}"`;
    },
    voiceCharacter(character) {
      if (!game.voice) return `${game.id} has no voice room`;
      return castingCharacters(getVoiceDb(), questRoot(), game.id).some((c) => c.id === character)
        ? null : `the voice room knows no character ${character}`;
    },
    worktreeFile(rel) {
      if (!thread.worktree) return noWorktree;
      const r = resolveWorktreeFile(thread.worktree, rel);
      return r.ok ? null : r.reason;
    },
    worktreePath(rel) {
      if (!thread.worktree) return noWorktree;
      const r = lexicalWorktreePath(thread.worktree, rel);
      return typeof r === 'string' ? null : r.refused;
    },
    gitRef(ref) {
      if (!thread.worktree) return noWorktree;
      if (!isGitRef(ref)) return `${ref} is not a git ref name`;
      try {
        execFileSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: thread.worktree, timeout: GIT_TIMEOUT_MS, stdio: 'pipe' });
        return null;
      } catch { return `no commit ${ref} in the thread's repo`; }
    },
    simPreset(sim, preset) {
      const known = sim === 'combat' ? SCENARIO_PRESETS.map((s) => s.id) : ECONOMY_PRESETS;
      return known.includes(preset) ? null : `no ${sim} preset ${preset} (known: ${known.join(', ')})`;
    },
  };
}
