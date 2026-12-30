/**
 * Export a quest's PROVEN lines into the game (lane pof-voice). Runs only on the owner's Export press or
 * `voice.mjs export`. Writes `<gameRoot>/project/assets/audio/voice/<quest>/<line>.ogg` and, in
 * `<gameRoot>/project/quests/<quest>/quest.json`, sets the line's `audio` to the `res://` path — a STRING,
 * because the game's `quest_voice.gd` plays `audio` only when it is a String — and its `audioTake` to
 * `{ takeId, voiceId, model }` (the model is recorded per line so the game's record says what rendered it).
 * A line is proven only by a CURRENT approved take (`staleReason` in `lineQueue.ts`: the text it spoke, a voice
 * of the line's speaker, the speaker's cast voice, and the voice's take profile). A model change is a re-cast
 * event (registry `game-dialogue-voice-pipeline`): changing the profile's model un-proves the lines rendered
 * with the old one, so what is exported always matches the voice's current recipe; a take that went stale is skipped with its reason. Unproven lines are not touched (a temp voice the audio lane set stays).
 * Nothing unproven is ever written: a line without a current approved take is skipped and listed. So is a proven line
 * the game's quest file does not have yet: no line would play the file, so none is written and it is not counted.
 * Every written file is MASTERED to the game's voice target (`mastering.ts`: mono, loudnorm to the
 * `audio_mix.json` loudness) and measured after, so the report shows each line's level against it. The file
 * is a copy of the room's as-game master (`asGame.ts`), so what ships is exactly what the owner heard.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { listLines, listTakes } from '@/lib/voice/voice-db';
import { lineState, staleReason, voiceCtx, whyNotProven } from '@/lib/voice/lineQueue';
import { convertToOgg, measureAudio } from '@/lib/voice/storage';
import { MASTER_TOLERANCE_LU, voiceMasterTarget, type VoiceMasterTarget } from '@/lib/voice/mastering';
import { asGameFile } from '@/lib/voice/asGame';
import { gameLines, gameQuestFile, readGameQuest } from '@/lib/voice/gameQuest';
import type { Result } from '@/types/result';

export type SkipCode = 'no-approval' | 'stale-approval' | 'not-in-game' | 'write-failed' | 'convert-failed';

export interface ExportReport {
  questId: string;
  /** `lufs`: the written file's measured level (null = unmeasured); `onLevel`: within MASTER_TOLERANCE_LU of the
   *  target; `treatment`: the filter chain the speaker is heard through in the game (`voice_treatments`), if any. */
  written: Array<{ lineId: string; path: string; takeId: string; lufs: number | null; onLevel: boolean | null; treatment?: string }>;
  /** The level every written file was mastered to, and where that target came from. */
  mastering: VoiceMasterTarget;
  /** `code`: the plain kind of `reason`, so a page can count and name the lines by it. */
  skipped: Array<{ lineId: string; reason: string; code: SkipCode }>;
  /** Lines the game still plays from an earlier export whose take is no longer proven here (a text edit or
   *  a re-cast). Reported, never deleted: what the game plays is the owner's call. */
  stale: Array<{ lineId: string; takeId: string; reason: string }>;
  questFile: string;
}

export interface ExportDeps {
  convert: (src: string, dst: string, target: VoiceMasterTarget, treatment?: string) => Promise<string | null>;
  measureLufs: (abs: string) => Promise<number | null>;
}

const DEFAULT_DEPS: ExportDeps = { convert: convertToOgg, measureLufs: async (abs) => (await measureAudio(abs)).loudnessLufs };

/** Quest files being exported now. One per server process, also across the dev server's module copies. */
const running = ((globalThis as typeof globalThis & { __pofVoiceExports?: Set<string> }).__pofVoiceExports ??= new Set<string>());

export async function exportQuest(
  db: Database.Database, gameId: string, questId: string, gameRoot: string, deps: ExportDeps = DEFAULT_DEPS,
): Promise<Result<ExportReport, string>> {
  if (!/^[a-z0-9-]+$/.test(questId)) return { ok: false, error: `bad quest id ${questId}` };
  const questFile = gameQuestFile(gameRoot, questId);
  if (!fs.existsSync(questFile)) return { ok: false, error: `the game has no ${path.relative(gameRoot, questFile)}` };
  if (running.has(questFile)) return { ok: false, error: `An export of ${questId} is already running. Wait for it to finish, then press Export again.` };
  running.add(questFile);
  try {
    return await writeQuestLines(db, gameId, questId, gameRoot, questFile, deps);
  } finally {
    running.delete(questFile);
  }
}

async function writeQuestLines(
  db: Database.Database, gameId: string, questId: string, gameRoot: string, questFile: string, deps: ExportDeps,
): Promise<Result<ExportReport, string>> {
  const lines = listLines(db, gameId).filter((l) => l.questId === questId);
  if (lines.length === 0) return { ok: false, error: `no queue lines for quest ${questId}` };
  const takes = listTakes(db, gameId, questId);
  const takesByLine = new Map<string, typeof takes>();
  for (const take of takes) {
    const mine = takesByLine.get(take.lineId);
    if (mine) mine.push(take);
    else takesByLine.set(take.lineId, [take]);
  }
  const mastering = voiceMasterTarget(gameRoot);
  const report: ExportReport = { questId, written: [], skipped: [], stale: [], mastering, questFile };
  const before = readGameQuest(questFile);
  if (!before.ok) return { ok: false, error: `Nothing was exported: the game's quest.json can not be read. ${before.error} Repair it, then press Export again.` };
  const inGame = gameLines(before.data.doc);
  const audioByLine = new Map<string, { path: string; takeId: string; voiceId: string; model: string }>();
  const ctx = voiceCtx(db, gameId);
  for (const line of lines) {
    const mine = takesByLine.get(line.lineId) ?? [];
    const st = lineState(line, mine, ctx);
    const take = st.approvedTakeId ? mine.find((t) => t.id === st.approvedTakeId) : undefined;
    if (!take) {
      const why = whyNotProven(line, mine, ctx);
      const outOfDate = mine.some((t) => t.verdict === 'approved' && staleReason(t, line, ctx) !== null);
      report.skipped.push({ lineId: line.lineId, code: outOfDate ? 'stale-approval' : 'no-approval', reason: `not proven (${st.state})${why ? `: ${why}` : ''}` });
      continue;
    }
    if (!inGame.has(line.lineId)) {
      report.skipped.push({ lineId: line.lineId, code: 'not-in-game', reason: `proven, but the game's quest.json has no line ${line.lineId} yet: wire the line into the game, then export again` });
      continue;
    }
    const rel = `assets/audio/voice/${questId}/${line.lineId}.ogg`;
    const dst = path.join(gameRoot, 'project', ...rel.split('/'));
    // The SAME master the room played (as=game cache): the game gets byte-for-byte what the owner approved.
    const m = await asGameFile(db, take.id, gameRoot, { convert: deps.convert })
      .catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) }));
    if (!m.ok) { report.skipped.push({ lineId: line.lineId, code: 'convert-failed', reason: m.error }); continue; }
    const treatment = m.data.treatment ?? undefined;
    const staged = `${dst}.${process.pid}.${randomUUID()}.tmp`;
    try {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(m.data.file, staged);
      fs.renameSync(staged, dst);
    } catch (e) { // e.g. the running game holds the file: this line waits, the others and the record go on
      try { fs.rmSync(staged, { force: true }); } catch { /* report the write failure even if cleanup also fails */ }
      report.skipped.push({ lineId: line.lineId, code: 'write-failed', reason: `could not write ${rel}: ${e instanceof Error ? e.message : String(e)}` });
      continue;
    }
    const lufs = await deps.measureLufs(dst);
    audioByLine.set(line.lineId, { path: `res://${rel}`, takeId: take.id, voiceId: take.providerVoiceId, model: take.settings.model });
    const onLevel = lufs === null ? null : Math.abs(lufs - mastering.lufs) <= MASTER_TOLERANCE_LU;
    report.written.push({ lineId: line.lineId, path: `res://${rel}`, takeId: take.id, lufs, onLevel, ...(treatment ? { treatment } : {}) });
  }
  for (const line of lines) {
    const played = inGame.get(line.lineId);
    if (!played || audioByLine.has(line.lineId)) continue;
    const mine = takesByLine.get(line.lineId) ?? [];
    const take = mine.find((t) => t.id === played);
    const why = take ? staleReason(take, line, ctx) : 'take missing from this line';
    if (!why && take?.verdict === 'approved') continue;
    const { state } = lineState(line, mine, ctx);
    const detail = why ?? 'take is not approved';
    const reason = state === 'proven' ? detail : `${state}: ${detail}`;
    report.stale.push({ lineId: line.lineId, takeId: played, reason: `the game still plays take ${played.slice(0, 8)}, no longer proven here (${reason})` });
  }
  if (audioByLine.size > 0) {
    // Read again: the lines took a while, and what the game's own side wrote meanwhile stays.
    const now = readGameQuest(questFile);
    const unsaved = (why: string) => ({ ok: false as const, error: `${report.written.length} line files were written, but quest.json could not be updated. ${why} Press Export again.` });
    if (!now.ok) return unsaved(now.error);
    const { doc: q, eol } = now.data;
    for (const l of q.lines) {
      const a = audioByLine.get(l.id);
      if (!a) continue;
      l.audio = a.path;
      l.audioTake = { takeId: a.takeId, voiceId: a.voiceId, model: a.model };
    }
    const tmp = `${questFile}.${process.pid}.${randomUUID()}.tmp`; // the game's own file: replaced whole, never left half-written
    try {
      fs.writeFileSync(tmp, JSON.stringify(q, null, 2).replace(/\n/g, eol) + eol);
      fs.renameSync(tmp, questFile);
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      return unsaved(`The game may hold it (${e instanceof Error ? e.message : String(e)}).`);
    }
  }
  return { ok: true, data: report };
}
