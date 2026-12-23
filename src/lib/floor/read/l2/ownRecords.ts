/**
 * Server-only: the page of a record of the game's own collections, drawn by the `pipeline` page: the record first, then
 * a step for each part of its collection. Its data is shown as it was written, because the names in it are the game's.
 * What can be looked at stands first; then its files are listed by whose they are (`./recordFiles`).
 */
import type { PipelineStep } from '@/lib/floor/model/l2/pipeline';
import type { Block } from '@/lib/floor/model/l2/pipelineBlocks';
import type { L2Link } from '@/lib/floor/model/l2Base';
import type { GameRecord } from '@/lib/game-status/records';
import type { CollectionPart, JsonObject, RecordFile, StoredPart } from '@/lib/game-status/recordShape';
import { cannotRead } from '@/lib/game-status/damaged';
import { fileReader, partProof } from '@/lib/game-status/proof';
import { compact, dayWords, trunc } from '../derive';
import type { FloorGame } from '../game';
import { namedImagePath } from '../l0/snapshotAreas';
import { recordPicture, reportedWords } from '../l1/ownRecords';
import { ownKey, ownRecords, ownRooms, partCoverage, recordState, type OwnRoom } from '../ownRecords';
import { lookAt } from '../looks';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import type { L2IndexEntry } from './family';
import { mediaOf } from './media';
import { plainBlocks } from './pipelineBlocks';
import { headline } from './pipelineWords';
import { fileBlocks, looksOf, stageBlock } from './recordFiles';

/** Files registered for the record (`importAssets` with `media.for`), of one part or of none. */
const filed = ({ media }: L2Ctx, own: OwnRoom, id: string, part?: string): RecordFile[] =>
  [...new Set([own.room, own.collection.id])].flatMap((node) => mediaOf(media, node, id, part)).map((m) => compact({ path: m.path, what: m.name }));

const dataBlocks = (data: JsonObject | undefined): Block[] => (data ? plainBlocks(data) : []);

function stepOf(ctx: L2Ctx, own: OwnRoom, r: GameRecord, part: CollectionPart, p: StoredPart | undefined, extra?: boolean): PipelineStep {
  const file = fileReader(ctx.game.id, { gameRoot: ctx.game.root });
  const files = looksOf(ctx.game, filed(ctx, own, r.id, part.id)), blocks = [...stageBlock(files), ...dataBlocks(p?.data), ...fileBlocks(files)];
  const reason = r.unreadable ? 'This record can not be read.' : p?.note ?? (!p ? 'Nobody has reported on it yet.' : p.state === 'todo' ? 'Not started.' : p.state === 'na' ? 'This one does not need it.' : p.state === 'done' ? 'Done, by its writer\u2019s word.' : 'Started. What is still open is not recorded.');
  return compact({
    name: part.label, state: partCoverage(p, file), reason, purpose: part.about, blocks: blocks.length ? blocks : undefined, extra,
    reported: p ? { words: reportedWords(p, file), proven: partProof(p, file).proven } : undefined,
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
  // The picture the record names leads; without one, or when it names a model or a video, those lead themselves.
  const { image, imageFrom, shows } = r.image ? recordPicture(game, r) : {}, face = shows ? namedImagePath(game, r.image) : undefined;
  const files = looksOf(game, [...new Map([...(face ? [{ path: face }] : []), ...(r.files ?? []), ...filed(ctx, own, r.id)].map((f) => [f.path, f])).values()]);
  const stage = stageBlock(files, image && !shows ? lookAt(game, image, files.find((f) => f.path === image)?.what ?? r.name, imageFrom).shown : undefined);
  const lead = r.unreadable ? `${cannotRead('record', [r.name])}` : headline(r.summary), steps = stepsOf(ctx, own, r), links = linksOf(game, own, r);
  const overview: Block[] = [
    ...stage, ...(r.summary && r.summary !== lead ? [{ t: 'prose' as const, text: r.summary, lead: true, wide: !stage.length }] : []),
    ...dataBlocks(r.data), ...fileBlocks(files.filter((f) => f.path !== image || files.length > 1)),
  ];
  const tags = [r.category, ...(r.tags ?? [])].filter((t): t is string => !!t);
  const item = asItem(`pipeline/${key}`, compact({
    kind: 'pipeline', l1: { node: room, id: r.id, name: r.name }, title: r.name, subtitle: lead, state: recordState(c, r, fileReader(game.id, { gameRoot: game.root })), shelf: c.one ?? c.label, tags: tags.length ? tags : undefined,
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
