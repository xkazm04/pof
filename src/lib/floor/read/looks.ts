/**
 * Server-only: how a file of a game can be looked at. A picture, a video and a 3D model are shown as they are. For a
 * format only an engine or a tool opens (`.uasset`, `.blend`, `.prefab`), Poof shows the preview an agent keeps of it in
 * Poof's own folder, under the file's own path: `previews/<path of the file>.<glb|mp4|webm|png|jpg|webp>`. A picture kept
 * that way stands for a model or a video where it is drawn small. A preview is always called one, with its date.
 */
import fs from 'node:fs';
import { DRAWN_MODEL_LIMIT, isSeen, MEDIA_LIMIT, mediaKind, type SeenKind } from '@/lib/floor/mediaKind';
import type { Shown } from '@/lib/floor/model/l2/pipelineBlocks';
import { compact, dayWords } from './derive';
import type { FloorGame } from './game';
import { keptFiles } from './l2/assetPictures';
import { resolveGameFile, type FileHome } from './places';

const PREVIEWS = 'previews/';
/** What a preview is shown as, best first. */
const ORDER: readonly SeenKind[] = ['model', 'video', 'picture'];

const byList = new WeakMap<readonly string[], Map<string, string[]>>();
const keyOf = (path: string): string => path.replace(/\\/g, '/').toLowerCase();

/** The previews kept of a file, by its path. */
export function previewsOf(gameId: string, path: string): string[] {
  const all = keptFiles(gameId);
  let index = byList.get(all);
  if (!index) {
    index = new Map();
    for (const f of all) {
      if (!f.startsWith(PREVIEWS) || !isSeen(mediaKind(f))) continue;
      const of = keyOf(f.slice(PREVIEWS.length).replace(/\.[a-z0-9]+$/i, ''));
      index.set(of, [...(index.get(of) ?? []), f]);
    }
    byList.set(all, index);
  }
  return index.get(keyOf(path)) ?? [];
}

const previewAs = (previews: readonly string[], kind: SeenKind): string | undefined => previews.find((p) => mediaKind(p) === kind);

export interface Glance { image?: string; shows?: 'video' | 'model'; drawFrom?: string }

/** The model a list may draw itself: small enough, and there. */
function drawable(game: FloorGame, model: string | undefined): string | undefined {
  const at = model ? resolveGameFile(game.id, model, { gameRoot: game.root }) : undefined;
  return at?.ok && at.data.size <= DRAWN_MODEL_LIMIT && !isPointer(at.data.abs, at.data.size) ? model : undefined;
}

/** How a file is drawn small in a list: its picture, the still of its video or the model to draw one from, and a mark for what the page can show of it. */
export function glanceAt(game: FloorGame, path: string): Glance {
  const kind = mediaKind(path);
  if (kind === 'picture') return { image: path };
  if (kind === 'sound') return {};
  const kept = previewsOf(game.id, path), video = kind === 'video' ? path : previewAs(kept, 'video'), model = kind === 'model' ? path : previewAs(kept, 'model');
  const image = previewAs(kept, 'picture') ?? video;
  return compact({ image, shows: model ? 'model' as const : video ? 'video' as const : undefined, drawFrom: image ? undefined : drawable(game, model) });
}

export interface Look {
  home?: FileHome;
  bytes?: number;
  shown?: Shown;
  /** Why it cannot be shown, when a person would expect to see it. */
  cannot?: string;
}

const mb = (bytes: number): string => `${Math.round(bytes / 1_000_000)} MB`;
const nameOf = (path: string): string => path.split('/').pop() ?? path;
const WHOSE: Readonly<Record<FileHome, string>> = { game: 'The game\u2019s own file.', poof: 'Kept by Poof to help make it. It is not from the game.' };

/** The date a preview was kept, and whether its file has a later one. */
function previewWords(abs: string, of: string): string {
  try {
    const kept = fs.statSync(abs).mtime, file = fs.statSync(of).mtime;
    const day = dayWords(kept.toISOString()), now = dayWords(file.toISOString()), later = file.getTime() > kept.getTime() + 60_000;
    return `A preview an agent kept on ${day}.${later ? ` The file is newer (${now === day ? 'later that day' : now}), so it may look different now.` : ''}`;
  } catch {
    return 'A preview an agent kept.';
  }
}

/** Where a game keeps large files apart (Git LFS), a file nobody fetched is only a few lines that name it. */
function isPointer(abs: string, bytes: number): boolean {
  if (bytes > 1024) return false;
  try { return fs.readFileSync(abs, 'latin1').startsWith('version https://git-lfs'); } catch { return false; }
}

/** One file of a record: whose it is, and what can be shown of it. `what` names it; `caption` replaces whose it is. */
export function lookAt(game: FloorGame, path: string, what?: string, caption?: string): Look {
  const at = resolveGameFile(game.id, path, { gameRoot: game.root });
  if (!at.ok) return {};
  const { size: bytes, abs } = at.data, home: FileHome = at.data.place === 'pof' ? 'poof' : 'game', kind = mediaKind(path);
  const kept = kind === 'sound' ? [] : previewsOf(game.id, path), poster = kind === 'picture' ? undefined : previewAs(kept, 'picture');
  const name = what ?? nameOf(path);
  if (isSeen(kind) && isPointer(abs, bytes)) return { home, bytes, cannot: 'Only its Git LFS pointer is in the folder. "git lfs pull" fetches the file itself.' };
  if (isSeen(kind) && bytes <= MEDIA_LIMIT[kind]) return { home, bytes, shown: compact({ kind, path, name, caption: caption ?? WHOSE[home], bytes, poster }) };
  for (const as of ORDER) {
    const p = previewAs(kept, as), f = p && resolveGameFile(game.id, p, { gameRoot: null });
    if (!p || !f || !f.ok || f.data.size > MEDIA_LIMIT[as]) continue;
    return { home, bytes, shown: compact({ kind: as, path: p, name, caption: previewWords(f.data.abs, abs), bytes: f.data.size, poster: as === 'picture' ? undefined : poster, of: path }) };
  }
  return { home, bytes, ...(isSeen(kind) ? { cannot: `Too large to show: ${mb(bytes)}, and the limit is ${mb(MEDIA_LIMIT[kind])}.` } : {}) };
}

/** Formats an artist's tool or an engine writes: a person expects to see what is in them, and only that tool can open them. */
const CLOSED = /\.(?:uasset|umap|blend|prefab|unity|mat|asset|tscn|scn|tres|ma|mb|max|c4d|ztl|spp|sbsar|usd[acz]?|dae|3ds|stl|ply|abc|psd|kra|tga|exr|dds|tiff?|mov|avi|mkv)$/i;
/** What is said once about the files nothing can be shown of, or nothing when there are none. */
export function closedWords(files: readonly { path: string; look: Look }[]): string | undefined {
  const shut = files.filter((f) => f.look.home && !f.look.shown && !f.look.cannot && CLOSED.test(f.path));
  if (!shut.length) return undefined;
  return `Poof cannot open ${shut.length === 1 ? nameOf(shut[0].path) : `${shut.length} of these files`}. An agent can keep a preview to look at.`;
}
