/**
 * Server-only: the `asset` pages, one per inventory row that is a picture or a model (props, vehicles, HUD, effects,
 * store art, poses). Weapons, environments and sounds have pages of their own kind.
 *
 * Sources: the status snapshot's `production.inventory` item (state, note, act, the picture it names), the L1 row's
 * coverage (so the row and its page agree), the picture files around the named one, registered media of the row, and
 * the project files that name the picture. A picture the game no longer holds is shown from Poof's kept copy, marked
 * as such, or not at all.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Facet, L2Kind, Row } from '@/lib/floor/types';
import type { Shown } from '@/lib/floor/model/l2/pipelineBlocks';
import type { AssetSibling, Picture, PictureSet } from '@/lib/floor/model/l2/asset';
import { mediaKind, mediaWord } from '@/lib/floor/mediaKind';
import { claimWords, proofReader } from '../claims';
import { rowId, trunc } from '../derive';
import type { FloorGame } from '../game';
import { inventoryCollection } from '../l1/snapshot';
import { namedImagePath } from '../l0/snapshotAreas';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import type { L2Family } from './family';
import { artState, type ArtState } from './artState';
import { framesOfGrid, sheetGrid } from './assetCells';
import { resolveGameFile } from '../places';
import { lookAt } from '../looks';
import { openOf } from '../proof/open';
import { fileWords, isPicture, keptCopy, pictureFolder, pictureOf } from './assetPictures';
import { relatedFiles } from './assetRelated';
import { displayName, plainNote } from './noteWords';
import { filesUsing, useKind } from './assetUses';
import { some } from './media';

export { displayName, useKind };

type Inventory = NonNullable<StatusSnapshot['production']>['inventory'][number];

/** Inventory kinds with a page of their own: sounds (`audio`), weapons (`weapon`), places (`zone`). */
const ELSEWHERE: ReadonlySet<string> = new Set(['music', 'sfx', 'ambience', 'voice', 'weapons', 'environments']);
const FOLDER_CAP = 96;

export const assetGroups = (game: FloorGame): Inventory[] => (game.snapshot?.production?.inventory ?? []).filter((g) => !ELSEWHERE.has(g.kind ?? ''));

/** The act an item belongs to, by the label its story gives it. */
export function actOf(game: FloorGame, id: string | undefined): { id: string; label: string } | undefined {
  if (!id) return undefined;
  return { id, label: game.snapshot?.production?.acts.find((a) => a.id === id)?.label ?? id };
}

/** The picture of an item: the game's own file, else the copy Poof kept of it. */
function itemPicture(game: FloorGame, item: Inventory['items'][number], label: string): { picture?: Picture; named?: string } {
  const named = namedImagePath(game, item.image);
  if (!named || !isPicture(named)) return named && !resolveGameFile(game.id, named, { gameRoot: game.root }).ok ? { named } : {};
  const own = pictureOf(game, named, label);
  if (own) return { picture: own };
  return { named, ...(() => { const k = keptCopy(game, named); return k ? { picture: { ...k, name: label } } : {}; })() };
}

const HOW = {
  frames: 'The file holds separate drawings on an even grid, with gaps between them.',
  numbered: 'Files with the same name and a running number.',
  versions: 'The same name with an ending, or in a folder beside it.',
  named: 'Files whose names use the words of the item or its note.',
  registered: 'Media filed for this item.',
  folder: 'Everything in the folder of this picture. Not all of it belongs to this item.',
} as const;

/** The drawings inside a sheet, as pictures of their own. */
function framesOf(game: FloorGame, p: Picture): { cells?: Picture[]; framesState?: 'measuring' | 'cannot' } {
  const at = p.alpha && p.w && p.h ? resolveGameFile(game.id, p.path, { gameRoot: game.root }) : undefined;
  if (!at?.ok || !p.w || !p.h) return {};
  const look = sheetGrid(game.id, at.data.abs, p.w, p.h);
  if (look.state !== 'known') return { framesState: look.state };
  const grid = look.value;
  if (!grid) return {};
  const { w, h } = p;
  const frames = framesOfGrid(grid);
  return { cells: frames.map((show, index) => ({
    ...p, w: Math.round((show[2] - show[0]) * w), h: Math.round((show[3] - show[1]) * h), name: `Drawing ${index + 1} of ${frames.length}`,
    cell: { index, show, ...(grid.ink ? { ink: grid.ink[index] } : {}) },
  })) };
}

/** The videos and 3D models filed for the item: its picture has the bench, these a stage of their own. */
function showOf({ game, media }: L2Ctx, node: string, id: string): Shown[] | undefined {
  const filed = [...(media.get(`${node}\u0000${id}`)?.values() ?? [])].flat();
  return some(filed.flatMap((m) => { const x = lookAt(game, m.path, m.name).shown; return x && x.kind !== 'picture' ? [x] : []; }));
}

function setsOf(ctx: L2Ctx, node: string, id: string, item: Inventory['items'][number], picture: Picture | undefined, cells: Picture[] | undefined): PictureSet[] {
  const { game } = ctx;
  const out: PictureSet[] = [];
  const add = (key: PictureSet['key'], label: string, files: readonly string[], cap = 60) => {
    const pictures = files.slice(0, cap).map((f) => pictureOf(game, f, elsewhere(f))).filter((p): p is Picture => p !== undefined);
    if (pictures.length) out.push({ key, label, how: HOW[key], pictures, ...(files.length > cap ? { total: files.length } : {}) });
  };
  if (cells) out.push({ key: 'frames', label: 'Drawings in this file', how: HOW.frames, pictures: cells });
  // The same name in a neighbour folder says which folder (`p55`, `colour`), or two files read as one.
  const dir = (p: string) => p.split('/').slice(0, -1).pop() ?? '';
  const elsewhere = (f: string) => (picture && !picture.kept && dir(f) !== dir(picture.path) ? `${fileWords(f)} \u00b7 ${dir(f)}` : undefined);
  const registered = [...(ctx.media.get(`${node}\u0000${id}`)?.values() ?? [])].flat().filter((m) => m.media.type !== 'audio' && isPicture(m.path)).map((m) => m.path);
  if (picture && !picture.kept) {
    const folder = pictureFolder(game, picture.path);
    const rel = relatedFiles(picture.path, folder, item.name, item.note ?? '');
    add('numbered', 'Numbered set', rel.numbered);
    add('versions', 'Other versions', rel.versions);
    add('named', 'Named in the note', rel.named);
    add('registered', 'Filed media', registered);
    // The folder is a last resort view: only when it holds more than the sets above already show.
    const shown = new Set([picture.path, ...rel.numbered, ...rel.versions, ...rel.named]);
    if (folder.here.some((f) => !shown.has(f))) add('folder', 'Same folder', folder.here, FOLDER_CAP);
  } else add('registered', 'Filed media', registered);
  return out;
}

/** What an item names as its picture when that file is there and is not a picture: shown as what it is, never as lost. */
function namedAs(game: FloorGame, item: Inventory['items'][number], title: string): { instead?: string; shown?: Shown } {
  const named = namedImagePath(game, item.image);
  if (!named || isPicture(named)) return {};
  const look = lookAt(game, named, title);
  if (!look.home) return {};
  const is = mediaKind(named) === 'file' ? `a ${mediaWord(named)}` : `a ${mediaWord(named).replace(/^(?!3D)./, (c) => c.toLowerCase())}`;
  return { instead: `What this item names as its picture is ${is}: ${named}.${look.cannot ? ` ${look.cannot}` : ''}`, shown: look.shown };
}

/** Why the work is where it is: what the files show first, then what the production says. */
function whyOf(art: ArtState, note: string | undefined, filed: boolean): string | undefined {
  if (art.why) return art.why;
  if (art.state === 'missing' && filed) return 'The production says nothing has been made for it yet, although files are filed for it.';
  if (art.state === 'partial') return plainNote(note) ? 'The production does not call it finished; its note says how far it is.' : 'The production calls it partly done and does not say what is still open.';
  return art.state === 'missing' ? 'Nothing has been made for it yet.' : undefined;
}

function assetPage(ctx: L2Ctx, inv: Inventory, index: number): L2Entry {
  const { game } = ctx;
  const item = inv.items[index];
  const id = rowId.inventory(inv.id, index);
  const name = displayName(item.name);
  const art = artState(game, item);
  const note = plainNote(item.note);
  const l1 = inventoryCollection(game, inv, undefined);
  const row: Row | undefined = l1.rows[index];
  const { picture, named } = itemPicture(game, item, name);
  const siblings = inv.items.map((x, i): AssetSibling => {
    const label = displayName(x.name);
    const p = i === index ? picture : itemPicture(game, x, label).picture;
    return { key: rowId.inventory(inv.id, i), name: label, state: artState(game, x).state, ...(p ? { picture: p } : {}) };
  });
  const ownFiles = inv.items.map((x) => namedImagePath(game, x.image)).filter((p): p is string => !!p);
  const { uses, usesState, usesWhy, usesById, usesUnread } = named === undefined && picture ? filesUsing(game, picture.path, ownFiles) : {};
  const { cells, framesState } = picture ? framesOf(game, picture) : {};
  const sets = some(setsOf(ctx, inv.id, id, item, picture, cells)), filed = showOf(ctx, inv.id, id), other = namedAs(game, item, name);
  const show = some([...(other.shown && !filed?.some((x) => x.path === other.shown?.path) ? [other.shown] : []), ...(filed ?? [])]);
  const proof = art.state === 'done' ? openOf(game, item.proof) : undefined;
  const why = (art.state === 'done' ? claimWords(item, proofReader(game)) : undefined) ?? whyOf(art, item.note, !!show);
  // The measured facet is how far the item is (`artState`, the same answer the room's row gives).
  const checks = l1.facets.map((f: Facet) => (f.measured !== false
    ? { label: f.label, state: art.state, measured: true, ...(why ? { why } : {}) }
    : { label: f.label, state: row?.coverage[f.key] ?? 'unknown', measured: false }));
  return {
    kind: 'asset', key: id, from: { node: inv.id, id },
    item: asItem(`asset/${id}`, {
      kind: 'asset', l1: { node: inv.id, id, name: item.name }, title: name, state: art.state,
      collection: { id: inv.id, label: inv.label, count: inv.items.length },
      ...(item.act ? { act: actOf(game, item.act) } : {}),
      ...(note ? { note: trunc(note, 4000) } : {}),
      ...(picture ? { picture } : {}), ...(named ? { named } : {}), ...(other.instead ? { instead: trunc(other.instead, 4000) } : {}), ...(proof ? { open: proof } : {}),
      ...(sets ? { sets } : {}), ...(show ? { show } : {}),
      ...(item.act ? { links: [{ kind: 'questmap', key: rowId.act(item.act), desc: 'The act it belongs to' }] } : {}),
      siblings, ...(uses ? { uses } : {}), ...(usesState ? { usesState } : {}), ...(usesWhy ? { usesWhy } : {}), ...(usesById ? { usesById } : {}), ...(usesUnread ? { usesUnread } : {}), ...(framesState ? { framesState } : {}), checks,
      sources: [l1.source, ...(item.note ? [`The production\u2019s note, word for word: ${trunc(item.note, 3000)}`] : []), ...(uses ? [`the game project, searched for the picture\u2019s file name${usesById ? ' and its Unity id' : ''}`] : []), ...(picture?.kept ? ['Poof\u2019s own folder for this game (a kept copy)'] : [])],
    }),
  };
}

export const assetFamily: L2Family = {
  kinds: ['asset'],
  index: ({ game }) => assetGroups(game).flatMap((g) => g.items.map((_, i) => ({ kind: 'asset' as const, key: rowId.inventory(g.id, i), from: { node: g.id, id: rowId.inventory(g.id, i) } }))),
  page: (ctx, _kind: L2Kind, key) => {
    for (const g of assetGroups(ctx.game)) {
      const i = g.items.findIndex((_, n) => rowId.inventory(g.id, n) === key);
      if (i >= 0) return assetPage(ctx, g, i);
    }
    return null;
  },
};
