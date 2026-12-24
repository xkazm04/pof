/**
 * Server-only: the file a claim or a check names, as a page can open it: a picture, video or model in the viewers, a
 * sound in the player, anything else in the text reader (`./text`, which says so when it is not text). Nothing of the
 * file's content is read into a page.
 */
import { mediaKind } from '@/lib/floor/mediaKind';
import type { OpenFile } from '@/lib/floor/model/shared';
import { proofReader } from '../claims';
import { compact } from '../derive';
import type { FloorGame } from '../game';
import { lookAt } from '../looks';
import { isSecretName } from './secret';

export function openOf(game: FloorGame, ref: string | null | undefined): OpenFile | undefined {
  if (!ref) return undefined;
  const found = proofReader(game).file(ref);
  if (!found.ok || isSecretName(found.path)) return undefined;
  const { path, home } = found, name = path.split('/').pop() ?? path, kind = mediaKind(path);
  if (kind === 'sound') return { path, name, home, kind };
  const { shown, cannot } = lookAt(game, path);
  if (shown) return compact({ path: shown.path, name, home, kind: shown.kind, caption: shown.caption, bytes: shown.bytes, poster: shown.poster, of: shown.of });
  return compact({ path, name, home, kind: 'text' as const, cannot });
}
