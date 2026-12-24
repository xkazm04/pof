/**
 * Server-only: the quests of the quest files (the quest ledger) and of the shared catalog, exactly the ones the Quests
 * room shows, with its states. A quest file states its act, who gives it, its beats and what it waits for; the catalog
 * states a title and how far it is, and nothing else is added.
 */
import path from 'node:path';
import { QUESTS_REL } from '@/lib/games/quests/questSnapshot';
import { listQuestIds } from '@/lib/games/quests/questRead';
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import type { QuestPackage } from '@/lib/games/gtai-quest/types';
import { normalizeState, rollupCoverage } from '@/lib/floor/states';
import { dependOnFile } from '../deps';
import { compact, rowId, trunc } from '../derive';
import type { FloorGame } from '../game';
import { buildL1 } from '../l1';
import { questRows } from '../l1/story';
import { gameCatalogs } from '../l2/catalog';
import { characterRow, questDocs, questSource } from '../l2/questDocs';
import { questLedger, questLedgerId } from '../sources';
import { rowKey, type Board, type Ref } from './draft';
import { capital, quoted, shortSteps, spoken, SUMMARY_CHARS } from './words';

const FOLDERS_NAMED = 8;

const titleOfId = (id: string) => spoken(id).split(' ').map(capital).join(' ');

/** The quests that write what `q` reads: one must come first, of several any one does. A campaign's own flags are no need. */
function storyNeeds(q: QuestPackage, docs: readonly QuestPackage[]): { needs: Ref[]; after: Ref[] } {
  const needs: Ref[] = [], after: Ref[] = [];
  for (const read of q.story?.reads ?? []) {
    if (q.story.writes.some((w) => w.var === read)) continue;
    const writers = docs.filter((o) => o.id !== q.id && o.story?.writes.some((w) => w.var === read)).map((o) => ({ key: o.id, name: o.title }));
    if (writers.length === 1) needs.push(writers[0]);
    else if (writers.length) after.push(...writers);
    else if (read.startsWith('q_')) needs.push({ key: `\u0000${read}`, name: null });
  }
  return { needs, after };
}

function giver(game: FloorGame, q: QuestPackage): string | undefined {
  const id = q.fingerprint?.giver ?? q.characters.find((c) => c.role === 'giver')?.id;
  if (!id) return undefined;
  const own = q.characters.find((c) => c.id === id);
  return own?.name ?? characterRow(game, { id, name: id })?.name ?? titleOfId(id);
}

/** The quest folders that could not be read, by the name the owner finds them by. */
export function unread(folders: readonly string[]): string {
  const named = folders.slice(0, FOLDERS_NAMED).map(quoted).join(', ');
  const more = folders.length > FOLDERS_NAMED ? ` and ${folders.length - FOLDERS_NAMED} more` : '';
  return `${folders.length === 1 ? 'The quest folder' : 'The quest folders'} ${named}${more} could not be read.`;
}

export function addFileQuests(game: FloorGame, board: Board, sources: string[], notes: string[]): void {
  if (!questLedgerId(game)) return addCatalogQuests(game, board, sources);
  const docs = questDocs(game);
  dependOnFile(path.join(resolveGamesRoot(), QUESTS_REL));
  const bad = listQuestIds(resolveGamesRoot()).filter((id) => !docs.some((d) => d.id === id));
  if (bad.length) notes.push(unread(bad));
  const ledger = questLedger(game);
  if (!ledger) { notes.push('The quest files could not be read.'); return; }
  const rows = new Map(questRows(game).filter((r) => r.kind === 'quest').map((r) => [r.id, r]));
  if (ledger.quests.length) sources.push(`The game\u2019s quest files (${ledger.quests.length}).`);
  for (const q of ledger.quests) {
    const doc = docs.find((d) => d.id === q.questId), row = rows.get(rowId.quest(q.questId));
    const open = (row?.steps as { label: string; status: string; detail?: string }[] | undefined)?.find((s) => s.status !== 'done' && s.status !== 'n/a');
    const beats = doc?.beats ?? q.snapshot.plan.beats;
    const id = rowId.quest(q.questId);
    board.add(compact({
      id: q.questId, title: q.title, kind: 'quest' as const, from: 'files' as const,
      rows: [rowKey('quests', id), rowKey('acts', id), ...q.snapshot.plan.beats.flatMap((b) => [rowKey('quests', rowId.questBeat(q.questId, b.id)), rowKey('acts', rowId.questBeat(q.questId, b.id))])],
      act: doc?.act ?? (q.act || undefined), line: doc ? giver(game, doc) : undefined,
      place: doc?.beats.map((b) => b.objective.location?.trim()).find(Boolean),
      ...(doc ? storyNeeds(doc, docs) : {}),
      state: normalizeState(row?.coverage.quest),
      why: open ? trunc(`Its quest file: ${quoted(open.label)} is still open.${open.detail ? ` ${open.detail}` : ''}`, 600) : 'Its quest file passed every check of the quest ledger.',
      summary: trunc(doc?.logline ?? q.snapshot.plan.logline, SUMMARY_CHARS), steps: shortSteps(beats.map((b) => b.title)),
      page: doc ? { room: 'quests', kind: 'quest', key: q.questId } : undefined, tell: { room: 'quests', id, name: q.title },
      source: doc ? questSource(q.questId) : 'The quest ledger.',
    }));
  }
}

function addCatalogQuests(game: FloorGame, board: Board, sources: string[]): void {
  if (!gameCatalogs(game).has('quests')) return;
  const room = buildL1(game, 'quests');
  if (!room) return;
  // The room's own states: its owner facets, else its step facets (`indexRoom`).
  const owner = room.facets.filter((f) => f.group !== 'step');
  const facets = owner.length ? owner : room.facets.filter((f) => f.group === 'step');
  if (room.rows.length) sources.push(`The shared catalog\u2019s quests (${room.rows.length}).`);
  for (const r of room.rows) {
    board.add(compact({
      id: r.id, title: r.name, kind: 'quest' as const, from: 'catalog' as const, rows: [rowKey('quests', r.id)],
      state: rollupCoverage(facets.map((f) => normalizeState(r.coverage[f.key]))), why: 'How far its production steps are, as the Quests room shows them.',
      page: { room: 'quests', kind: 'questmap', key: r.id }, tell: { room: 'quests', id: r.id, name: r.name }, source: 'The shared catalog.',
    }));
  }
}
