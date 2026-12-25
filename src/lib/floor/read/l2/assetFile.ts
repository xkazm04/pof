/**
 * Server-only: the page of one imported asset file, drawn by the `pipeline` page: the file itself as it can be looked
 * at, whose it is and what its import said about it, and the records that name it.
 */
import type { Block } from '@/lib/floor/model/l2/pipelineBlocks';
import type { L2Link } from '@/lib/floor/model/l2Base';
import { mediaWord } from '@/lib/floor/mediaKind';
import { parseJsonWith } from '@/lib/floor/door';
import { AssetMediaSchema } from '@/lib/game-status/assetMedia';
import { ASSET_ROOM, assetFiles, assetPresence, type AssetFile } from '../assetFiles';
import { compact, dayWords, trunc } from '../derive';
import { perRead, type FloorGame } from '../game';
import { assetFilesCollection } from '../l1/ownRecords';
import { namedImagePath } from '../l0/snapshotAreas';
import { lookAt } from '../looks';
import { ownKey, ownRecords, ownRooms } from '../ownRecords';
import { asItem, type L2Entry } from './entry';
import type { L2IndexEntry } from './family';
import { fileBlocks, stageBlock, type FileLook } from './recordFiles';

const keyOf = (f: AssetFile): string => `${ASSET_ROOM}.${f.id}`;
const STANDS = {
  game: 'The game uses it: it is in the game\u2019s own folder.',
  poof: 'It only helps to make the game. It never ships.',
  gone: 'It was imported, but it is neither in the game\u2019s folder nor in Poof\u2019s. The agent imports it again to fix it.',
  unsure: 'The game\u2019s folder can not be reached, so nobody can say whether the file is there.',
} as const;

const size = (bytes: number): string => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

/** The records that name the file, and the one it was imported for. */
function usedBy(game: FloorGame, f: AssetFile): L2Link[] {
  const m = f.row.media_json ? parseJsonWith(AssetMediaSchema, f.row.media_json) : undefined, made = m?.ok ? m.data.for : undefined;
  return ownRooms(game).flatMap(({ room, collection: c }) => ownRecords(game, c.id).flatMap((r): L2Link[] => {
    const named = r.files?.some((x) => x.path === f.path) || (!!r.image && namedImagePath(game, r.image) === f.path);
    const mine = !!made && made.id === r.id && (made.node === room || made.node === c.id);
    return named || mine ? [{ kind: 'pipeline', key: ownKey(c.id, r.id), desc: mine ? 'It was imported for this' : 'Names this file' }] : [];
  })).slice(0, 40);
}

/** When the file was imported, and what the room says about it since: the room's own row, so the two cannot differ. */
function since(game: FloorGame, f: AssetFile): [string, string][] {
  const rows = perRead(game, 'asset-room', () => assetFilesCollection(game, undefined)?.rows ?? []);
  const row = rows.find((r) => r.id === f.id);
  return [
    ['Imported or last updated', f.row.file_at ? dayWords(f.row.file_at) : 'Not recorded'],
    ['Since then', [typeof row?.sinceImport === 'string' ? row.sinceImport : 'Not known', row?.detail?.file].filter(Boolean).join('. ')],
  ];
}

function build(game: FloorGame, f: AssetFile): L2Entry {
  const { row, path } = f, look = lookAt(game, path, row.name), file: FileLook = { path, look };
  const facts = [
    ['Type', mediaWord(path)], ['Size', look.bytes === undefined ? undefined : size(look.bytes)], ['Licence', row.licence ?? (look.home === 'game' ? 'Not stated' : undefined)],
    ['Made with', [row.tool, row.model].filter(Boolean).join(', ') || undefined], ['From', row.source ?? undefined], ['Stage', row.stage ?? undefined], ...since(game, f),
  ].flatMap(([label, text]) => (label && text ? [{ label, text: trunc(text, 4000) ?? text }] : []));
  const overview: Block[] = [...stageBlock([file]), { t: 'facts', title: 'What is known', rows: facts }, ...fileBlocks([file]).map((b) => ({ ...b, wide: undefined }))];
  const links = usedBy(game, f), key = keyOf(f), unsure = assetPresence(game)(f) === 'not-known';
  return {
    kind: 'pipeline', key, from: { node: ASSET_ROOM, id: f.id },
    item: asItem(`pipeline/${key}`, compact({
      kind: 'pipeline', l1: { node: ASSET_ROOM, id: f.id, name: row.name }, title: row.name, shelf: 'Asset file', tags: row.category ? [row.category] : undefined,
      state: look.home || unsure ? undefined : 'missing', stands: STANDS[look.home ?? (unsure ? 'unsure' : 'gone')], overview: overview.map((b) => compact(b) as Block), steps: [], links: links.length ? links : undefined,
      sources: [`Imported as "${row.id}" (importAssets)`],
    })),
  };
}

export const assetFileIndex = (game: FloorGame): L2IndexEntry[] => assetFiles(game).map((f) => ({ kind: 'pipeline' as const, key: keyOf(f), from: { node: ASSET_ROOM, id: f.id }, name: f.row.name }));

export function assetFilePage(game: FloorGame, key: string): L2Entry | undefined {
  const f = key.startsWith(`${ASSET_ROOM}.`) ? assetFiles(game).find((x) => keyOf(x) === key) : undefined;
  return f ? build(game, f) : undefined;
}
