/**
 * Server-only: `FloorStory`, the Story map of ONE game, only from what that game recorded: its own records, its quest
 * files or the shared catalog, its act plan and its imported story. `null` when nobody has recorded a quest; a source
 * that is there and can not be read is a note, never an empty story.
 */
import type { FloorStory } from '@/lib/floor/model/story';
import { damageOf } from '../damage';
import type { FloorGame } from '../game';
import { found, type FloorBuild } from '../serve';
import { assemble } from './assemble';
import { storyChecks } from './checks';
import { addChoices } from './choices';
import { createBoard } from './draft';
import { addFileQuests } from './files';
import { readImported, type Imported } from './imported';
import { addMainStory } from './mainStory';
import { addRecordQuests } from './records';
import { addWaiting } from './you';

export function buildStory(game: FloorGame, forNet = false): FloorStory | null {
  return readStory(game, forNet).story;
}

/** The story and the imported graph behind it: a play-through is said about the same quests the board shows. */
export function readStory(game: FloorGame, forNet = false): { story: FloorStory | null; imported?: Imported } {
  const board = createBoard(), sources: string[] = [], notes: string[] = [];
  const lost = damageOf(game, 'acts');
  if (lost) notes.push(lost);
  addRecordQuests(game, board, sources, notes);
  addFileQuests(game, board, sources, notes);
  const acts = addMainStory(game, board, sources);
  const imported = readImported(game, board, sources, notes);
  const endings = imported ? addChoices(imported.graph, imported.ownerOf) : [];
  if (!forNet) addWaiting(game, board.drafts);
  if (!board.drafts.length && !notes.length) return { story: null };
  const checked = imported && !forNet ? storyChecks(imported.graph, imported.ownerOf) : { problems: [], unsaid: 0 };
  if (checked.unsaid) notes.push(`${checked.unsaid} more ${checked.unsaid === 1 ? 'finding' : 'findings'} of the story check ${checked.unsaid === 1 ? 'is' : 'are'} about no one quest or can only be read in code terms.`);
  const story = { gameId: game.id, ...assemble(board, acts, checked.problems), sources, notes, ...(endings.length ? { endings } : {}), ...(imported ? { imported: imported.meta } : {}) };
  return { story, imported };
}

export const storyBuild: FloorBuild<FloorStory> = (game) => found(buildStory(game));
