/**
 * L1 collections of what an agent stored for the game itself: one room per collection of records, and the room of the
 * imported asset files. A record's coverage is what its writer reported for each part, with who said it and the proof
 * it names; a part nobody reported on is `unknown`, never missing.
 */
import type { Facet, FloorL0Area, FloorL1, L1Coverage, Row } from '@/lib/floor/types';
import type { Collection, GameRecord } from '@/lib/game-status/records';
import { recordWords } from '@/lib/game-status/recordSearch';
import { cannotRead } from '@/lib/game-status/damaged';
import type { CollectionPart, StoredPart } from '@/lib/game-status/recordShape';
import type { ProofRead } from '@/lib/game-status/proof';
import { proofReader, proofWords } from '../claims';
import { assetContents, assetFiles, assetPresence, ASSET_ROOM, type AssetFile } from '../assetFiles';
import { goneWords, type Presence } from '@/lib/game-status/assetsThere';
import { compact, dayWords, tally, trunc } from '../derive';
import type { FloorGame } from '../game';
import { mediaKind, mediaWord } from '@/lib/floor/mediaKind';
import { namedImagePath } from '../l0/snapshotAreas';
import { glanceAt, type Glance } from '../looks';
import { ownRecords, partCoverage, recordState, statedCoverage, type OwnRoom } from '../ownRecords';
import { areaCutWords } from '../area';
import { resolveOnce } from '../once';
import { rowPicture, type RowPicture } from './pictures';
import { F } from './snapshot';

/** Names a room gives its own meaning: a record's data under one of them stays on its page. */
const OWN_KEYS: ReadonlySet<string> = new Set(['id', 'name', 'code', 'subtitle', 'image', 'imageFrom', 'coverage', 'detail', 'kind', 'act', 'acts', 'beat', 'quest', 'order', 'state', 'origin', 'syn', 'tags', 'category', 'description', 'note', 'steps', 'text', 'key', 'home', 'shows', 'drawFrom', 'record', 'unreadable', 'searchWords']);
const COLUMNS_MAX = 8;
const shown = (v: unknown): v is string | number | boolean => typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length > 0 && v.length <= 60);

/** The data fields most records carry in a form a column can hold, most common first, then in the order they were written. */
export function dataColumns(records: readonly GameRecord[]): string[] {
  const n = new Map<string, number>();
  for (const r of records) for (const [k, v] of Object.entries(r.data ?? {})) if (!OWN_KEYS.has(k) && shown(v)) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].filter(([, c]) => c >= records.length * 0.5).sort((a, b) => b[1] - a[1]).slice(0, COLUMNS_MAX).map(([k]) => k);
}

/** Who said it, when, and what shows it. */
export function reportedWords(p: StoredPart, file: ProofRead): string {
  const word = p.state === 'done' ? 'Reported done' : p.state === 'partial' ? 'Reported started' : p.state === 'na' ? 'Reported as not needed' : 'Reported as not started';
  return `${word} by ${p.by} on ${dayWords(p.at)}.${p.state === 'done' ? ` ${proofWords(p, file)}` : ''}`;
}

/**
 * How a record is drawn in its room. The picture: the one it names, else the first picture among its files, else the
 * still of its first video or model. The mark: what its page shows beside pictures, a 3D model before a video.
 */
export function recordPicture(game: FloorGame, r: GameRecord): RowPicture & Glance {
  const named = namedImagePath(game, r.image), first = r.files?.find((f) => mediaKind(f.path) === 'picture');
  const seen = [...(named && mediaKind(named) !== 'picture' ? [named] : []), ...(r.files ?? []).map((f) => f.path)].flatMap((path) => {
    const x = glanceAt(game, path);
    return x.shows && resolveOnce(game, path).ok ? [x] : [];
  });
  const picture: RowPicture & Glance = named && mediaKind(named) !== 'picture' ? {} : r.image ? rowPicture(game, r.image) : first ? rowPicture(game, { path: first.path }) : {};
  const still = picture.image ? undefined : seen.find((x) => x.image) ?? seen.find((x) => x.drawFrom);
  return compact({ image: still?.image, drawFrom: still?.drawFrom, ...picture, shows: seen.find((x) => x.shows === 'model')?.shows ?? seen[0]?.shows });
}

const written = (r: GameRecord): L1Coverage => (r.summary || r.data || r.files?.length || r.image ? 'done' : 'missing');

/** One column per part; a collection without parts shows how far each record is, or at least whether anything is written. */
function facetsOf(parts: readonly CollectionPart[], records: readonly GameRecord[], file: ProofRead): { facets: Facet[]; cover: (r: GameRecord) => Record<string, L1Coverage> } {
  // A damaged record says nothing about how far it is.
  const readable = (cover: (r: GameRecord) => Record<string, L1Coverage>) => (r: GameRecord) =>
    Object.fromEntries(Object.entries(cover(r)).map(([k, v]) => [k, r.unreadable ? ('unknown' as const) : v]));
  if (parts.length) return {
    facets: parts.map((p) => F(p.id, p.label, `real: what the writer of each record reported for "${p.label}"`, { measured: records.some((r) => r.parts?.[p.id]) })),
    cover: readable((r) => Object.fromEntries(parts.map((p) => [p.id, partCoverage(r.parts?.[p.id], file)]))),
  };
  if (records.some((r) => r.state)) return { facets: [F('state', 'Work', 'real: how far the writer of each record says it is', { measured: true })], cover: readable((r) => ({ state: statedCoverage(r, file) })) };
  return { facets: [F('written', 'Description', 'derived: anything beside its name is recorded (a summary, data, a file)', { measured: true })], cover: readable((r) => ({ written: written(r) })) };
}

export const LOST_PARTS_WORDS = 'The list of steps of this collection can not be read. Ask the agent to write it again.';

/** What can no longer be read of a collection: said by its tile, its room and its records' pages. */
export function damagedWords(c: Collection, records: readonly GameRecord[]): string | undefined {
  const bad = records.filter((r) => r.unreadable).map((r) => r.name);
  const said = [
    bad.length ? cannotRead('record', bad) : '',
    c.partsUnreadable ? LOST_PARTS_WORDS : '',
  ].filter(Boolean).join(' ');
  return said || undefined;
}

/** A collection the store counts and can not read: the tile and its room say this one sentence, never "no records". */
export const lostRecordsWords = (count: number): string => `Its ${count === 1 ? 'record' : `${count} records`} could not be read. Nothing was deleted.`;

export function ownCollection(game: FloorGame, own: OwnRoom, area: FloorL0Area | undefined): FloorL1 {
  const { collection: c, room } = own, records = ownRecords(game, c.id);
  const file = proofReader(game);
  const { facets, cover } = facetsOf(c.parts, records, file), columns = dataColumns(records);
  const rows = records.map((r): Row => {
    const detail = Object.fromEntries(c.parts.flatMap((p) => { const x = r.parts?.[p.id]; return x ? [[p.id, trunc([x.note, reportedWords(x, file)].filter(Boolean).join(' '), 4000) ?? '']] : []; }));
    // A record without parts that is reported done says what is missing, as a part does.
    if (!c.parts.length && !r.unreadable && r.state === 'done') detail.state = `Reported done by ${r.by}. No proof is named.`;
    return compact({
      id: r.id, name: r.name, subtitle: r.unreadable ? 'Can not be read' : trunc(r.summary, 400) ?? r.category, category: r.category, tags: r.tags?.length ? r.tags : undefined,
      ...Object.fromEntries(columns.flatMap((k) => { const v = r.data?.[k]; return shown(v) ? [[k, v]] : []; })),
      ...recordPicture(game, r), coverage: cover(r), detail: Object.keys(detail).length ? detail : undefined,
      // How far the record is, as its tile counts it and its page says it: the room files it by this, never by its columns alone.
      record: recordState(c, r, file), unreadable: r.unreadable,
      searchWords: r.unreadable ? [] : [...recordWords(r)].map(([, words]) => words),
    }) as Row;
  });
  const groups = tally(rows, (r) => (typeof r.category === 'string' ? r.category : undefined));
  const lost = own.count && !rows.length ? lostRecordsWords(own.count) : undefined;
  return compact({
    gameId: game.id, node: room, title: area?.label ?? own.label, source: `The collection "${c.label}", written by ${c.by} and last changed on ${dayWords(c.updatedAt)}.`,
    real: true, kindHint: rows.length > 20 ? 'library' : 'table', rows, facets, columns: columns.length ? columns : undefined,
    groups: Object.keys(groups).length > 1 ? { by: 'category', counts: groups } : undefined,
    // A lost list has no count: zero would say the records were never written.
    ...(lost ? { lists: [{ title: 'Can not be read', items: [lost], source: 'The store of this game, read now.' }] } : { facts: [{ label: 'records', value: rows.length, source: `the collection "${c.label}"` }] }),
    note: [areaCutWords(game), lost ?? damagedWords(c, records) ?? c.about].filter(Boolean).join(' ') || undefined,
  }) as FloorL1;
}

/* ------------------------------------------------------------ asset files */

/** Where a file is now: whose folder, or why it is in none. */
export const HOME_WORD = { game: 'In the game', poof: 'Kept by Poof', neither: 'In neither folder', gone: 'Not there any more', 'not-known': 'Not known' } as const;

const SINCE_WORD = { unchanged: 'Unchanged', changed: 'Changed', missing: 'Missing', 'not-known': 'Not known', 'too-large': 'Too large to compare' } as const;

function assetRow(game: FloorGame, f: AssetFile, contentOf: ReturnType<typeof assetContents>, is: Presence): Row {
  const { row, path } = f, there = is === 'there', unsure = is === 'not-known';
  const made = [row.source, row.tool, row.model].some(Boolean);
  const content = contentOf(f);
  const missing = unsure ? 'The game\u2019s folder can not be reached, so nobody can say whether it is there.'
    : f.home === 'poof' ? 'It is no longer in Poof\u2019s folder for this game.' : 'It is not in the game\u2019s folder.';
  const since = content.state === 'changed' || content.state === 'too-large' ? content.words : undefined;
  return compact({
    id: f.id, name: row.name, subtitle: path, home: HOME_WORD[there ? f.home ?? 'neither' : is], type: mediaWord(path), category: row.category ?? undefined, stage: row.stage ?? undefined,
    sinceImport: SINCE_WORD[unsure ? 'not-known' : content.state], licence: row.licence ?? undefined, madeWith: [row.tool, row.model].filter(Boolean).join(', ') || undefined, from: row.source ?? undefined,
    ...(there ? glanceAt(game, path) : {}),
    // A help file never ships, so its licence is no question of the game.
    coverage: { file: there ? 'done' : unsure ? 'unknown' : 'missing', licence: f.home === 'poof' ? 'n/a' : row.licence ? 'done' : 'unknown', origin: made ? 'done' : 'unknown' },
    detail: there ? (since ? { file: since } : undefined) : { file: missing },
  }) as Row;
}

export function assetFilesCollection(game: FloorGame, area: FloorL0Area | undefined): FloorL1 | null {
  const all = assetFiles(game);
  if (!all.length) return null;
  const contentOf = assetContents(game), presence = assetPresence(game), found = all.map(presence);
  const rows = all.map((f, i) => assetRow(game, f, contentOf, found[i]));
  const gone = found.filter((x) => x === 'gone').length, unsure = found.filter((x) => x === 'not-known').length;
  return {
    gameId: game.id, node: ASSET_ROOM, title: area?.label ?? 'Asset files', source: 'The assets an agent imported, each looked for in the game\u2019s folder and in Poof\u2019s own.',
    real: true, kindHint: 'library', rows, columns: ['home', 'type', 'category', 'stage', 'licence', 'madeWith', 'sinceImport'],
    facets: [
      F('file', 'File', 'derived: the file was looked for when this page was read', { measured: true }),
      F('licence', 'Licence', 'real: the licence the import states; one it does not state is unknown', { measured: true }),
      F('origin', 'Origin', 'real: the source, tool or model the import states', { measured: true }),
    ],
    groups: { by: 'home', counts: tally(rows, (r) => String(r.home)) },
    note: [areaCutWords(game), gone ? goneWords(all.length, gone) : '',
      unsure ? `The game\u2019s folder can not be reached, so ${unsure} of the ${all.length} files can not be checked.` : '', 'A file in the game\u2019s own folder is an asset the game uses. A file kept by Poof only helps to make the game: a concept, a reference, a capture. It never ships.'].filter(Boolean).join(' '),
  };
}
