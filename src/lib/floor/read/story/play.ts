/**
 * Server-only: the walk job of one game as leads on its board, and whether a story file is for this game. The walk itself
 * runs in `@/lib/story/walk-jobs`; jobs live in memory, so one from before a restart is gone.
 */
import { getWalkJob } from '@/lib/story/walk-jobs';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import { isWellFormedGameId } from '@/lib/games/types';
import type { StoryFile, StoryPlay } from '@/lib/floor/model/storyPlay';
import { err, ok, type Result } from '@/types/result';
import type { FloorError, FloorGame } from '../game';
import { readStory } from './index';
import { leadsOf } from './leads';

export function readPlay(game: FloorGame, jobId: string): Result<StoryPlay, FloorError> {
  const job = getWalkJob(jobId);
  if (!job || !game.dataIds.includes(job.project)) return err({ status: 404, error: 'That play-through is gone. Start it again.' });
  if (job.state !== 'done' || !job.report) return err({ status: 400, error: 'That play-through has not finished.' });
  const hash = job.report.evidence.runs?.[0]?.graphHash ?? '';
  const { imported } = readStory(game);
  const none = { hash, rough: !job.report.gradeable, plays: job.report.samples * job.report.cohorts.length, items: [], elsewhere: 0 };
  if (!imported || imported.meta.hash !== hash || imported.meta.graphId !== job.graphId) return ok({ ...none, outdated: true });
  return ok({ ...none, outdated: false, ...leadsOf(job.report, imported.graph, imported.ownerOf) });
}

export function readStoryFile(game: FloorGame, project: string): StoryFile {
  if (game.dataIds.includes(project)) return { here: true, title: null };
  const other = isWellFormedGameId(project) ? resolveGame(project) : null;
  return { here: false, title: other?.ok ? other.data.title : null };
}
