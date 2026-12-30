/**
 * Server-only: what an agent hears about the owner's voice work (`gs_inbox`, kind `voice`, `VoiceClickSchema`).
 * Queue inside the transaction of the write it reports.
 *
 * WHICH game gets the item: voices are kept under a built-in id (`gtai`), and a game registered from the same folder
 * is the same game, whose agent reads the inbox of ITS id. So the item goes to the registered game bound to that
 * folder, else to the store's id. Only a registration whose `pof.game.json` still names it resolves, so two
 * registrations of one folder leave one; if several ever resolve, the newest registration gets it.
 *
 * One pending item per character and kind of news (per quest for take verdicts): the newest replaces the older. A
 * submitted round also replaces an unread request for that character, which it has answered.
 */
import type Database from 'better-sqlite3';
import { VoiceClickSchema, type VoiceClick, type VoiceEvent } from '@pof-std/contracts';
import { readJsonCell } from '@/lib/db-utils';
import { publishStatusChanged } from '@/lib/game-status/events';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { queueClick, touchMeta } from '@/lib/game-status/writes';
import { rootKey } from '@/lib/games/registered/gameFolder';
import { listRegisteredGames, type RegisteredEntry } from '@/lib/games/registered/registeredGames';
import { gameRootFor } from '@/lib/games/gameRoot';

export interface InboxGameDeps {
  rootOf?: (id: string) => string | null;
  games?: () => readonly RegisteredEntry[];
}

export function inboxGameFor(store: string, deps: InboxGameDeps = {}): string {
  const root = (deps.rootOf ?? gameRootFor)(store);
  if (!root) return store;
  const key = rootKey(root);
  const same = (deps.games ?? listRegisteredGames)().filter((g) => g.ok && g.id !== store && rootKey(g.root) === key);
  return same.at(-1)?.id ?? store;
}

/** Where one owner write reports to. Made BEFORE its transaction: it reads the registration and may create tables. */
export interface VoiceInbox { store: string; game: string }

export function voiceInbox(db: Database.Database, store: string): VoiceInbox {
  ensureStatusTables(db);
  return { store, game: inboxGameFor(store) };
}

/** After the commit: the open pages of the inbox's game read again (the store's own pages are told by `announceVoice`). */
export function announceInbox(to: VoiceInbox, at: number): void {
  if (to.game !== to.store) publishStatusChanged(to.game, new Date(at).toISOString());
}

const REPLACES: Record<VoiceEvent, readonly VoiceEvent[]> = {
  asked: ['asked', 'taken-back'],
  'taken-back': ['asked', 'taken-back'],
  'round-submitted': ['round-submitted', 'asked', 'taken-back'],
  cast: ['cast'],
  'takes-judged': ['takes-judged'],
};

/** The unread items this news replaces, oldest first. */
export function pendingVoiceItems(db: Database.Database, to: VoiceInbox, event: VoiceEvent, about: string): Array<{ id: string; payload: VoiceClick }> {
  const field = event === 'takes-judged' ? '$.quest' : '$.character';
  const events = REPLACES[event];
  const rows = db.prepare(`SELECT id, payload_json FROM gs_inbox WHERE game_id = ? AND state = 'pending' AND kind = 'voice'
    AND CASE WHEN json_valid(payload_json) THEN json_extract(payload_json, '${field}') = ? AND json_extract(payload_json, '$.store') = ?
      AND json_extract(payload_json, '$.event') IN (${events.map(() => '?').join(',')}) END ORDER BY created_at, rowid`)
    .all(to.game, about, to.store, ...events) as Array<{ id: string; payload_json: string }>;
  return rows.map((r) => ({ id: r.id, payload: readJsonCell(r.payload_json, false) as VoiceClick }));
}

export function queueVoice(db: Database.Database, to: VoiceInbox, at: number, click: Omit<VoiceClick, 'store'>): void {
  const payload = VoiceClickSchema.parse({ ...click, store: to.store });
  const iso = new Date(at).toISOString();
  const superseded = pendingVoiceItems(db, to, payload.event, (payload.quest ?? payload.character)!).map((i) => i.id);
  queueClick(db, to.game, iso, { kind: 'voice', payload: { ...payload }, superseded });
  // A click must not onboard a game that has no project status.
  if (db.prepare('SELECT 1 FROM gs_meta WHERE game_id = ?').get(to.game)) touchMeta(db, to.game, iso);
}

/** A character or quest id as the owner reads it. */
export const nameOf = (id: string): string => id.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
