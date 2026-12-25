/**
 * Server-only: every text of a game that names a file as proof or reference right now: the proof of a part, a beat, a
 * coverage item, an inventory item or an achievement; the report a check names; the files, picture and source of a
 * record. The text reader opens nothing else (`./text`).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { EvidenceRow } from '@/lib/game-status/statusDb';
import { hasTable, type FloorGame } from '../game';
import { ownRecords, ownRooms } from '../ownRecords';
import { fileCandidates, proofFile, type ProofFile } from '../proofFile';
import { placesOf, type PlacesDeps } from '../places';
import { realDirsOf } from '../once';
import { storeRead } from '../storeRead';

export interface NamedRef { ref: string; check?: EvidenceRow }

function claimRefs(game: FloorGame): (string | undefined)[] {
  const p = game.snapshot?.production;
  if (!p) return [];
  return [
    ...p.inventory.flatMap((g) => g.items.map((i) => i.proof)),
    ...p.characters.flatMap((c) => Object.values(c.facets).flatMap((f) => (f?.items ?? []).map((i) => i.proof))),
    ...p.acts.flatMap((a) => (a.beats ?? []).map((b) => b.proof)),
    ...(p.achievements?.items ?? []).map((a) => a.proof),
  ];
}

function recordRefs(game: FloorGame): (string | undefined)[] {
  return ownRooms(game).flatMap(({ collection }) => ownRecords(game, collection.id).flatMap((r) => [
    ...Object.values(r.parts ?? {}).map((p) => p.proof), ...(r.files ?? []).map((f) => f.path),
    r.image && 'path' in r.image ? r.image.path : undefined, r.source,
  ]));
}

/** The stored checks of decisions and tests of quests: each names a file. */
const checkRows = (game: FloorGame): EvidenceRow[] => storeRead<EvidenceRow[]>('the checks of the game', [], () => [
  ...(hasTable(game.db, 'gs_evidence') ? game.db.prepare('SELECT * FROM gs_evidence WHERE game_id = ? ORDER BY rowid').all(game.id) as EvidenceRow[] : []),
  ...(hasTable(game.db, 'gs_quest_evidence') ? game.db.prepare('SELECT *, quest AS dimension FROM gs_quest_evidence WHERE game_id = ? ORDER BY rowid').all(game.id) as EvidenceRow[] : []),
]);

export function namedRefs(game: FloorGame): NamedRef[] {
  const plain = [...claimRefs(game), ...recordRefs(game)].flatMap((ref) => (ref ? [{ ref }] : []));
  return [...plain, ...checkRows(game).flatMap((check) => (check.run_ref ? [{ ref: check.run_ref, check }] : []))];
}

export const gamePlaces = (game: FloorGame): PlacesDeps => ({ ...placesOf(game.id), gameRoot: game.root, realDirs: realDirsOf(game) });

/** Whether the game names `rel`: the file it resolves to and the checks that name it, or `gone` when it is not there. */
export function namedAs(game: FloorGame, rel: string): { file?: ProofFile & { ok: true }; checks: EvidenceRow[]; gone: boolean } {
  const places = gamePlaces(game), base = rel.split('/').pop() ?? rel, checks: EvidenceRow[] = [];
  let file: (ProofFile & { ok: true }) | undefined, gone = false;
  for (const { ref, check } of namedRefs(game)) {
    // Only a text that holds the file's name can mean it; the rest are not looked up on disk.
    if (!ref.includes(base)) continue;
    const found = proofFile(game.id, ref, places);
    if (found.ok && found.path === rel) {
      file = found;
      if (check) checks.push(check);
    } else if (!found.ok && fileCandidates(ref).some((c) => c.replace(/\\/g, '/') === rel)) gone = true;
  }
  // A folder, or anything else that stands at the path, was never a file that went away.
  const stands = [places.gameRoot, places.pofDir].some((root) => root && fs.existsSync(path.join(root, rel)));
  return { file, checks, gone: gone && !file && !stands };
}
