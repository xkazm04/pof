/** Export names why each line was not written, and runs one export of a quest at a time. */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const started = Date.now(); // process ids are reused: a pid alone can open an older run's files
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_VOICE_DIR = `${dir}/pof-vitest/voice-export-reason-${process.pid}-${started}/voice`;
});
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { castVoice, createVoiceDb, setVerdict } from '@/lib/voice/voice-db';
import { syncQueue } from '@/lib/voice/lineQueue';
import { generateTakes, type TakeDeps } from '@/lib/voice/takes';
import { addStockCandidate } from '@/lib/voice/design';
import { exportQuest, type ExportDeps } from '@/lib/voice/exportQuest';
import { exportNoteText } from '@/components/voice/exportNote';
import { makeFixtureRoot, makeGameRoot, writeQuest } from './voiceFixture';

const takeDeps: TakeDeps = {
  synth: async () => ({ bytes: Buffer.from('mp3'), format: 'mp3', sentText: 's', chars: 1 }),
  createVoice: async () => 'created-voice',
  measure: async () => ({ durationMs: 1, loudnessLufs: -18, maxSilenceMs: 0 }),
  now: () => 1000,
};
const writes: ExportDeps = { convert: async (_s, d) => { fs.writeFileSync(d, 'ogg'); return null; }, measureLufs: async () => null };

let db: Database.Database;

async function approved(): Promise<string> {
  castVoice(db, addStockCandidate(db, 'gtai', 'dock-guard', `stock-${Math.random()}`, 'Chris', null).id);
  const r = await generateTakes(db, { gameId: 'gtai', questId: 'zulu', lineId: 'z1', n: 1, direction: '' }, takeDeps);
  if (!r.ok) throw new Error(r.error);
  setVerdict(db, r.data[0].id, 'approved', null);
  return r.data[0].id;
}

beforeEach(() => {
  db = new Database(':memory:');
  createVoiceDb(db);
  syncQueue(db, 'gtai', makeFixtureRoot());
});
afterAll(() => fs.rmSync(String(process.env.POF_VOICE_DIR), { recursive: true, force: true }));

describe('export reasons', () => {
  it('a conversion that fails is not a missing approval', async () => {
    await approved();
    const ex = await exportQuest(db, 'gtai', 'zulu', makeGameRoot('zulu', ['z1', 'z2']), { convert: async () => 'ffmpeg could not master it', measureLufs: async () => null });
    if (!ex.ok) throw new Error(ex.error);
    expect(ex.data.stale).toEqual([]);
    expect(ex.data.skipped.map((s) => [s.lineId, s.code])).toEqual([['z1', 'convert-failed'], ['z2', 'no-approval']]);
  });

  it.each(['convert-failed', 'write-failed'] as const)('reports the old take still played after a replacement is skipped (%s)', async (code) => {
    const oldTakeId = await approved();
    const game = makeGameRoot('zulu', ['z1', 'z2']);
    const first = await exportQuest(db, 'gtai', 'zulu', game, writes);
    if (!first.ok) throw new Error(first.error);

    const shippedPath = first.data.written[0].path;
    const liveFile = path.join(game, 'project', shippedPath.slice('res://'.length));
    const replacement: ExportDeps = {
      ...writes,
      convert: async (_s, d) => { fs.writeFileSync(d, 'replacement ogg'); return null; },
    };
    const deps = code === 'write-failed' ? replacement : { ...writes, convert: async () => 'mastering failed' };
    const replacementId = await approved();
    const copy = code === 'write-failed' ? vi.spyOn(fs, 'copyFileSync').mockImplementationOnce((_source, destination) => {
      fs.writeFileSync(destination, 'partial copy');
      throw new Error('copy failed after opening the destination');
    }) : undefined;
    const retry = await exportQuest(db, 'gtai', 'zulu', game, deps).finally(() => copy?.mockRestore());
    if (!retry.ok) throw new Error(retry.error);
    expect(retry.data.skipped).toContainEqual(expect.objectContaining({ lineId: 'z1', code }));
    expect(retry.data.stale).toEqual([{ lineId: 'z1', takeId: oldTakeId, reason: expect.stringContaining('recast') }]);
    const quest = JSON.parse(fs.readFileSync(first.data.questFile, 'utf8'));
    expect(quest.lines[0]).toMatchObject({ audio: shippedPath, audioTake: { takeId: oldTakeId } });
    expect(fs.readFileSync(liveFile, 'utf8')).toBe('ogg');
    expect(fs.readdirSync(path.dirname(liveFile))).toEqual([path.basename(liveFile)]);

    const recovered = await exportQuest(db, 'gtai', 'zulu', game, replacement);
    if (!recovered.ok) throw new Error(recovered.error);
    expect(recovered.data.written[0]).toMatchObject({ lineId: 'z1', takeId: replacementId });
    expect(recovered.data.stale).toEqual([]);
    expect(fs.readFileSync(liveFile, 'utf8')).toBe('replacement ogg');
  });

  it('keeps a still-approved take out of the stale report when rewriting it fails', async () => {
    await approved();
    const game = makeGameRoot('zulu', ['z1']);
    const first = await exportQuest(db, 'gtai', 'zulu', game, writes);
    if (!first.ok) throw new Error(first.error);
    const dst = path.join(game, 'project', first.data.written[0].path.slice('res://'.length));
    fs.unlinkSync(dst);
    fs.mkdirSync(dst);
    const retry = await exportQuest(db, 'gtai', 'zulu', game, writes);
    if (!retry.ok) throw new Error(retry.error);
    expect(retry.data.skipped).toContainEqual(expect.objectContaining({ lineId: 'z1', code: 'write-failed' }));
    expect(retry.data.stale).toEqual([]);
  });

  it('reports each playable unresolved take reference across many lines', async () => {
    const lines = Array.from({ length: 40 }, (_, i) => ({ id: `line-${i}`, speaker: 'dock-guard', text: `Line ${i}.` }));
    const fixture = makeFixtureRoot();
    writeQuest(fixture, 'zulu', 'act1', '2026-11-02T00:00:00Z', lines);
    syncQueue(db, 'gtai', fixture);
    const game = makeGameRoot('zulu', lines.map(({ id }) => id));
    const questFile = path.join(game, 'project', 'quests', 'zulu', 'quest.json');
    fs.writeFileSync(questFile, JSON.stringify({
      lines: lines.map(({ id }, i) => ({
        id, audio: i === 0 ? null : `res://voice/${id}.ogg`, audioTake: { takeId: id },
      })),
    }));

    const result = await exportQuest(db, 'gtai', 'zulu', game, writes);
    if (!result.ok) throw new Error(result.error);
    expect(result.data.written).toEqual([]);
    expect(result.data.stale.map(({ lineId, takeId }) => [lineId, takeId])).toEqual(
      lines.slice(1).map(({ id }) => [id, id]),
    );
  });

  it('an approval whose text changed is out of date', async () => {
    await approved();
    const root = makeFixtureRoot();
    writeQuest(root, 'zulu', 'act1', '2026-11-02T00:00:00Z', [{ id: 'z1', speaker: 'dock-guard', text: 'Rewritten.' }]);
    syncQueue(db, 'gtai', root);
    const ex = await exportQuest(db, 'gtai', 'zulu', makeGameRoot('zulu', ['z1']), writes);
    if (!ex.ok) throw new Error(ex.error);
    expect(ex.data.skipped.map((s) => s.code)).toEqual(['stale-approval']);
  });

  it('a line the game does not have yet is not written: no file, no count, and the reason names it', async () => {
    await approved();
    const game = makeGameRoot('zulu', ['z2']);
    const questFile = path.join(game, 'project', 'quests', 'zulu', 'quest.json');
    const before = fs.readFileSync(questFile, 'utf8');
    const ex = await exportQuest(db, 'gtai', 'zulu', game, writes);
    if (!ex.ok) throw new Error(ex.error);
    expect(ex.data.written).toEqual([]);
    expect(ex.data.skipped.map((s) => [s.lineId, s.code])).toEqual([['z1', 'not-in-game'], ['z2', 'no-approval']]);
    expect(fs.existsSync(path.join(game, 'project', 'assets', 'audio', 'voice', 'zulu', 'z1.ogg'))).toBe(false);
    expect(fs.readFileSync(questFile, 'utf8')).toBe(before);
    expect(exportNoteText(ex.data)).toContain('1 not written, the game\'s quest file has no such line yet: z1');
  });

  it('a quest file that can not be read stops the export before anything is written', async () => {
    await approved();
    const game = makeGameRoot('zulu', ['z1']);
    fs.writeFileSync(path.join(game, 'project', 'quests', 'zulu', 'quest.json'), '{ half');
    expect(await exportQuest(db, 'gtai', 'zulu', game, writes)).toEqual({ ok: false, error: expect.stringContaining('quest.json can not be read') });
    expect(fs.existsSync(path.join(game, 'project', 'assets', 'audio', 'voice', 'zulu', 'z1.ogg'))).toBe(false);
  });

  it('a byte order mark is no damage, and the file keeps its line endings', async () => {
    const take = await approved();
    const game = makeGameRoot('zulu', ['z1', 'z2']);
    const questFile = path.join(game, 'project', 'quests', 'zulu', 'quest.json');
    fs.writeFileSync(questFile, `\uFEFF${fs.readFileSync(questFile, 'utf8').replace(/\r?\n/g, '\r\n')}`);
    const ex = await exportQuest(db, 'gtai', 'zulu', game, writes);
    expect(ex.ok && ex.data.written.map((w) => w.lineId)).toEqual(['z1']);
    const after = fs.readFileSync(questFile, 'utf8');
    expect(JSON.parse(after).lines[0].audioTake.takeId).toBe(take);
    expect(after.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('a file without a list of lines is refused in plain words, before anything is written', async () => {
    await approved();
    const game = makeGameRoot('zulu', ['z1']);
    fs.writeFileSync(path.join(game, 'project', 'quests', 'zulu', 'quest.json'), '{"id":"zulu"}');
    expect(await exportQuest(db, 'gtai', 'zulu', game, writes)).toEqual({ ok: false, error: expect.stringContaining('Something is missing or written wrongly in a line.') });
    expect(fs.existsSync(path.join(game, 'project', 'assets', 'audio', 'voice', 'zulu', 'z1.ogg'))).toBe(false);
  });

  it('keeps what the game wrote into the file while the lines were made', async () => {
    await approved();
    const game = makeGameRoot('zulu', ['z1']);
    const questFile = path.join(game, 'project', 'quests', 'zulu', 'quest.json');
    const ex = await exportQuest(db, 'gtai', 'zulu', game, { convert: async (s, d, t) => {
      fs.writeFileSync(questFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(questFile, 'utf8')), note: 'mine' }));
      return writes.convert(s, d, t);
    }, measureLufs: async () => null });
    expect(ex.ok).toBe(true);
    const after = JSON.parse(fs.readFileSync(questFile, 'utf8'));
    expect([after.note, after.lines[0].audio]).toEqual(['mine', 'res://assets/audio/voice/zulu/z1.ogg']);
  });

  it('refuses a second export of the quest while one runs, and takes the next one after it', async () => {
    await approved();
    const game = makeGameRoot('zulu', ['z1']);
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const first = exportQuest(db, 'gtai', 'zulu', game, { convert: async (s, d, t) => { await gate; return writes.convert(s, d, t); }, measureLufs: async () => null });
    const second = await exportQuest(db, 'gtai', 'zulu', game, writes);
    expect(second).toEqual({ ok: false, error: expect.stringContaining('already running') });
    release();
    expect((await first).ok).toBe(true);
    expect((await exportQuest(db, 'gtai', 'zulu', game, writes)).ok).toBe(true);
    expect(fs.readdirSync(path.join(game, 'project', 'quests', 'zulu')).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });
});

describe('the note', () => {
  it('counts and names the lines by reason, and cuts a long list with its number', () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ lineId: `n${i}`, code: 'no-approval' as const }));
    const text = exportNoteText({
      written: [], stale: [], mastering: { lufs: -18, truePeakDb: -2, source: 'x' },
      skipped: [...many, { lineId: 'w1', code: 'write-failed' }, { lineId: 's1', code: 'stale-approval' }],
    });
    expect(text).toBe('0 written · 11 skipped, no approved take: n0, n1, n2, n3, n4, n5, n6, n7 and 3 more · '
      + '1 not written, the game holds the file or it can not be written: w1 · 1 skipped, the approval is out of date: s1');
  });
});
