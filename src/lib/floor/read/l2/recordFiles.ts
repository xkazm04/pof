/**
 * Server-only: the files of a record as blocks: a stage with what can be looked at, then every file by whose it is
 * (the game's own, those Poof keeps to help make it, those in neither folder).
 */
import type { Block, Shown } from '@/lib/floor/model/l2/pipelineBlocks';
import type { RecordFile } from '@/lib/game-status/recordShape';
import { mediaKind } from '@/lib/floor/mediaKind';
import { assetContents, assetFiles } from '../assetFiles';
import { compact, trunc } from '../derive';
import type { FloorGame } from '../game';
import { closedWords, lookAt, type Look } from '../looks';

export const HOMES = [
  { home: 'game', title: 'In the game', note: 'Files the game uses. They live in its own folder; Poof only reads them.' },
  { home: 'poof', title: 'Kept by Poof', note: 'These help to make it. The game does not use them.' },
  { home: undefined, title: 'Not found', note: 'The record names them, but they are neither in the game\u2019s folder nor in Poof\u2019s.' },
] as const;

/** On one stage; the list of files names the rest. */
const STAGE_MAX = 24;
const FIRST: Readonly<Record<Shown['kind'], number>> = { model: 0, video: 1, picture: 2 };

export interface FileLook { path: string; what?: string; look: Look; since?: string }

/** Two files of one name are told apart by their folders. */
const tail = (path: string, parts: number): string => path.split('/').slice(-parts).join('/');
export function looksOf(game: FloorGame, files: readonly RecordFile[]): FileLook[] {
  const twice = (f: RecordFile) => files.some((o) => o !== f && !o.what && tail(o.path, 1) === tail(f.path, 1));
  // A file that is also an imported asset says when it is no longer what was imported.
  const imported = new Map(assetFiles(game).map((a) => [a.path, a])), contentOf = assetContents(game);
  return files.map((f) => {
    const asset = imported.get(f.path), content = asset && contentOf(asset);
    return compact({ ...f, look: lookAt(game, f.path, f.what ?? (twice(f) ? tail(f.path, 2) : undefined)), since: content?.state === 'changed' || content?.state === 'too-large' ? content.words : undefined });
  });
}

/** The record's own picture first, then its models, its videos and its other pictures. */
export function stageBlock(files: readonly FileLook[], lead?: Shown): Block[] {
  const rest = files.flatMap((f) => (f.look.shown && f.look.shown.path !== lead?.path ? [f.look.shown] : [])).sort((a, b) => FIRST[a.kind] - FIRST[b.kind]);
  const all = lead ? [lead, ...rest] : rest;
  return all.length ? [compact({ t: 'show' as const, items: all.slice(0, STAGE_MAX), wide: all.length > 1 || all[0].kind !== 'picture' || undefined, more: all.length > STAGE_MAX ? all.length - STAGE_MAX : undefined })] : [];
}

export function fileBlocks(files: readonly FileLook[]): Block[] {
  return HOMES.flatMap(({ home, title, note }): Block[] => {
    const own = files.filter((f) => f.look.home === home), closed = closedWords(own);
    return own.length ? [{
      t: 'files', title, note: closed ? `${note} ${closed}` : note, wide: own.length > 4,
      items: own.map((f) => compact({ path: f.path, name: f.path.split('/').pop() ?? f.path, kind: home ? mediaKind(f.path) : 'file' as const, what: trunc([f.what, f.since].filter(Boolean).join('. ') || undefined, 600), lost: home ? undefined : true as const, shown: f.look.shown, cannot: f.look.cannot })),
    }] : [];
  });
}
