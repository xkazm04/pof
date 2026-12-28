/**
 * Server-only: the check a part passes before it is put before the owner. A picture or sound that is not at the path the
 * agent gave is refused while the agent can still give the right one; stored, it was a broken picture in the Hall, and
 * the owner was asked to choose between variants nobody could see.
 */
import { runParse, SubmitPartBodySchema, THOUGHT_ENDED, type ThoughtItem } from '@pof-std/contracts';
import { findThoughtFile, thoughtFolders } from '@/lib/dispatch/thoughtFiles';
import { getRunState, getThought } from '@/lib/dispatch/thoughtStore';
import { pofGameDir } from '@/lib/floor/read/places';
import { gameRootFor } from '@/lib/games/gameRoot';

/** Every picture and sound an item names, with where on the item it is. */
function filesOf(i: ThoughtItem): { at: string; rel: string }[] {
  const pictures = [{ at: i.id, image: i.image }, ...(i.variants ?? []).map((v) => ({ at: `${i.id}/${v.id}`, image: v.image }))];
  return [
    ...pictures.flatMap(({ at, image }) => (image && 'path' in image ? [{ at, rel: image.path }] : [])),
    ...(i.audio ? [{ at: i.id, rel: i.audio }] : []),
  ];
}

const isEmpty = (i: ThoughtItem) => !i.text && !i.image && !i.audio && !i.files?.length && !i.variants && !i.explorationId;
const NAMED = 6;

/**
 * Why the items of a `submitPart` can not be put before the owner, or null. Only what the owner would be left without:
 * a picture or sound that is not there or can not be served, and an item with nothing in it. Whatever else is wrong
 * with the body or the thought is the store's to say.
 */
export function handInRefusal(gameId: string, body: unknown): string | null {
  const b = runParse(SubmitPartBodySchema, body);
  if (!b.ok) return null;
  const t = getThought(gameId, b.value.thoughtId);
  if (!t || THOUGHT_ENDED.has(t.state) || t.partIndex !== b.value.partIndex) return null;
  const folders = thoughtFolders({ worker: t.worker, worktree: getRunState(gameId, t.id)?.worktree }, gameRootFor(gameId), pofGameDir(gameId));
  const wrong = b.value.items.flatMap((i) => [
    ...(isEmpty(i) ? [`${i.id} holds nothing: hand in its content, or say in \`text\` what is missing and why`] : []),
    ...filesOf(i).flatMap(({ at, rel }) => {
      const f = findThoughtFile(folders, rel);
      return f.ok ? [] : [`${at}: ${f.error.error}`];
    }),
  ]);
  if (!wrong.length) return null;
  const more = wrong.length > NAMED ? `; and ${wrong.length - NAMED} more` : '';
  return `the owner could not see this part: ${wrong.slice(0, NAMED).join('; ')}${more}. Paths are relative to ${folders.join(' or ') || 'the game folder, which is not known'}. Nothing was handed in`;
}
