/**
 * Server-only: the page of a record of the game's own collections, drawn by the `pipeline` page: the record first, then
 * a step for each part of its collection. Its data is shown as it was written, because the names in it are the game's.
 * Files are listed by whose they are: the game's own, and those Poof keeps to help make it.
 */
import type { PipelineStep } from '@/lib/floor/model/l2/pipeline';
import type { Block, FileKind } from '@/lib/floor/model/l2/pipelineBlocks';
import type { L2Link } from '@/lib/floor/model/l2Base';
import type { GameRecord } from '@/lib/game-status/records';
import type { CollectionPart, JsonObject, RecordFile, StoredPart } from '@/lib/game-status/recordShape';
import { compact, dayWords, trunc } from '../derive';
import type { FloorGame } from '../game';
import { recordPicture, reportedWords } from '../l1/ownRecords';
import { ownKey, ownRecords, ownRooms, partCoverage, recordState, type OwnRoom } from '../ownRecords';
import { homeOf } from '../places';
import { isPicture } from './assetPictures';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import type { L2IndexEntry } from './family';
import { mediaOf } from './media';
import { plainBlocks } from './pipelineBlocks';
import { headline } from './pipelineWords';

const SOUND = /\.(?:mp3|ogg|wav)$/i;
const kindOf = (p: string): FileKind => (isPicture(p) ? 'picture' : SOUND.test(p) ? 'sound' : 'file');

const HOMES = [
  { home: 'game', title: 'In the game', note: 'Files the game uses. They live in its own folder; Poof only reads them.' },
  { home: 'poof', title: 'Kept by Poof', note: 'These help to make it. The game does not use them.' },
  { home: undefined, title: 'Not found', note: 'The record names them, but they are neither in the game\u2019s folder nor in Poof\u2019s.' },
] as const;

function fileBlocks(game: FloorGame, files: readonly RecordFile[]): Block[] {
  const items = files.map((f) => ({ ...f, home: homeOf(game.id, f.path, { gameRoot: game.root }) }));
  return HOMES.flatMap(({ home, title, note }): Block[] => {
    const own = items.filter((f) => f.home === home);
    return own.length ? [{ t: 'files', title, note, wide: own.length > 4, items: own.map((f) => compact({ path: f.path, name: f.path.split('/').pop() ?? f.path, kind: home ? kindOf(f.path) : 'file', what: f.what, lost: home ? undefined : true })) }] : [];
  });
}

/** Files registered for the record (`importAssets` with `media.for`), of one part or of none. */
const filed = ({ media }: L2Ctx, own: OwnRoom, id: string, part?: string): RecordFile[] =>
  [...new Set([own.room, own.collection.id])].flatMap((node) => mediaOf(media, node, id, part)).map((m) => compact({ path: m.path, what: m.name }));

const dataBlocks = (data: JsonObject | undefined): Block[] => (data ? plainBlocks(data) : []);

function stepOf(ctx: L2Ctx, own: OwnRoom, r: GameRecord, part: CollectionPart, p: StoredPart | undefined, extra?: boolean): PipelineStep {
  const blocks = [...dataBlocks(p?.data), ...fileBlocks(ctx.game, filed(ctx, own, r.id, part.id))];
  const reason = p?.note ?? (!p ? 'Nobody has reported on it yet.' : p.state === 'todo' ? 'Not started.' : p.state === 'na' ? 'This one does not need it.' : p.state === 'done' ? 'Done, by its writer\u2019s word.' : 'Started. What is still open is not recorded.');
  return compact({
    name: part.label, state: partCoverage(p), reason, purpose: part.about, blocks: blocks.length ? blocks : undefined, extra,
    reported: p ? { words: reportedWords(p), proven: p.state === 'done' && !!p.proof } : undefined,
  });
}

function stepsOf(ctx: L2Ctx, own: OwnRoom, r: GameRecord): PipelineStep[] {
  const { parts } = own.collection, old = Object.entries(r.parts ?? {}).filter(([id]) => !parts.some((p) => p.id === id));
  return [...parts.map((p) => stepOf(ctx, own, r, p, r.parts?.[p.id])), ...old.map(([id, p]) => stepOf(ctx, own, r, { id, label: id }, p, true))];
}

/** The records it names, then the ones that name it. */
function linksOf(game: FloorGame, own: OwnRoom, r: GameRecord): L2Link[] {
  const rooms = ownRooms(game), here = own.collection.id;
  const out = (r.links ?? []).flatMap((l): L2Link[] => (rooms.some((x) => x.collection.id === l.collection) && ownRecords(game, l.collection).some((x) => x.id === l.id)
    ? [{ kind: 'pipeline', key: ownKey(l.collection, l.id), desc: l.why ?? 'Named in this record' }] : []));
  const back = rooms.flatMap((x) => ownRecords(game, x.collection.id).flatMap((o): L2Link[] => {
    const l = o.links?.find((k) => k.collection === here && k.id === r.id);
    return l ? [{ kind: 'pipeline', key: ownKey(x.collection.id, o.id), desc: l.why ?? 'Names this record' }] : [];
  }));
  return [...new Map([...back, ...out].map((l) => [l.key, l])).values()].reverse().slice(0, 40);
}

function build(ctx: L2Ctx, own: OwnRoom, r: GameRecord): L2Entry {
  const { game } = ctx, { collection: c, room } = own, key = ownKey(c.id, r.id);
  const { image, imageFrom } = recordPicture(game, r), whose = image ? homeOf(game.id, image, { gameRoot: game.root }) : undefined;
  const caption = imageFrom ?? (whose === 'poof' ? 'Kept by Poof to help make it. It is not from the game.' : 'The game\u2019s own file.');
  const files = [...new Map([...(r.files ?? []), ...filed(ctx, own, r.id)].map((f) => [f.path, f])).values()];
  const lead = headline(r.summary), steps = stepsOf(ctx, own, r), links = linksOf(game, own, r);
  const overview: Block[] = [
    ...(image ? [{ t: 'picture' as const, path: image, caption }] : []),
    ...(r.summary && r.summary !== lead ? [{ t: 'prose' as const, text: r.summary, lead: true, wide: !image }] : []),
    ...dataBlocks(r.data), ...fileBlocks(game, files.filter((f) => f.path !== image || files.length > 1)),
  ];
  const tags = [r.category, ...(r.tags ?? [])].filter((t): t is string => !!t);
  const item = asItem(`pipeline/${key}`, compact({
    kind: 'pipeline', l1: { node: room, id: r.id, name: r.name }, title: r.name, subtitle: lead, state: recordState(c, r), shelf: c.one ?? c.label, tags: tags.length ? tags : undefined,
    overview, steps, links: links.length ? links : undefined,
    sources: [...(r.source ? [`Read from ${r.source}`] : []), `Written by ${r.by} on ${dayWords(r.updatedAt)}`, `Record "${r.id}" of the collection "${c.id}"`].map((x) => trunc(x, 4000) ?? ''),
  }));
  return { kind: 'pipeline', key, from: { node: room, id: r.id }, item };
}

export const ownIndex = (game: FloorGame): L2IndexEntry[] => ownRooms(game).flatMap(({ room, collection: c }) =>
  ownRecords(game, c.id).map((r) => ({ kind: 'pipeline' as const, key: ownKey(c.id, r.id), from: { node: room, id: r.id }, name: r.name })));

export function ownPage(ctx: L2Ctx, key: string): L2Entry | undefined {
  const at = key.indexOf('.'), own = at < 0 ? undefined : ownRooms(ctx.game).find((x) => x.collection.id === key.slice(0, at));
  const r = own && ownRecords(ctx.game, own.collection.id).find((x) => x.id === key.slice(at + 1));
  return own && r ? build(ctx, own, r) : undefined;
}
