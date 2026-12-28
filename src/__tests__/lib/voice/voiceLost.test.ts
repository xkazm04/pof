/** An approval that no longer counts is said, with why, by the queue, the status and the open line (`QueueEntry.lost`). */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_VOICE_DIR = `${dir}/pof-vitest/voice-lost-${process.pid}-${Date.now()}/voice`;
});
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { castVoice, createVoiceDb, setTakeProfile, setVerdict } from '@/lib/voice/voice-db';
import { createCastingDb } from '@/lib/voice/castingDb';
import { lineDetail, roomState } from '@/lib/voice/room';
import { syncQueue } from '@/lib/voice/lineQueue';
import { generateTakes, type TakeDeps } from '@/lib/voice/takes';
import { addStockCandidate } from '@/lib/voice/design';
import { speechText } from '@/lib/audio-gen/providers/elevenlabs-speech';
import { makeFixtureRoot, writeQuest } from './voiceFixture';

let db: Database.Database;
let root: string;
const deps: TakeDeps = {
  synth: async (r) => ({ bytes: Buffer.from('mp3'), format: 'mp3', sentText: speechText(r.text, r.direction, r.settings.model), chars: r.text.length }),
  createVoice: async () => 'created-voice',
  measure: async () => ({ durationMs: 1000, loudnessLufs: -18, maxSilenceMs: 100 }),
  now: () => 1000,
};
const zulu = (text: string, speaker = 'rivet') => writeQuest(root, 'zulu', 'act1', '2026-11-02T00:00:00Z', [
  { id: 'z1', speaker, text }, { id: 'z2', speaker: 'rivet', text: 'Never recorded.' },
]);
const room = () => roomState(db, 'gtai', root);
const z = (id: string) => room().queue.find((e) => e.lineId === id)!;
const detail = () => lineDetail(db, 'gtai', root, 'zulu', 'z1')!;
const take = async (verdict: 'approved' | 'rejected' | null) => {
  syncQueue(db, 'gtai', root);
  const r = await generateTakes(db, { gameId: 'gtai', questId: 'zulu', lineId: 'z1', n: 1, direction: 'whispered, fast' }, deps);
  if (!r.ok) throw new Error(r.error);
  if (verdict) setVerdict(db, r.data[0].id, verdict, null, 5000);
  return r.data[0].id;
};
let voice: string;

beforeEach(async () => {
  db = new Database(':memory:');
  createVoiceDb(db);
  createCastingDb(db);
  root = makeFixtureRoot();
  zulu('Okay. The old words.');
  syncQueue(db, 'gtai', root);
  voice = addStockCandidate(db, 'gtai', 'rivet', 'stock-r', 'Clicks', null).id;
  castVoice(db, voice);
});
afterAll(() => fs.rmSync(String(process.env.POF_VOICE_DIR), { recursive: true, force: true }));

describe('a lost approval', () => {
  it('is not claimed for a proven line, a line never recorded, or a line whose takes were only rejected', async () => {
    await take('rejected');
    expect([z('z1').lost, z('z2').lost]).toEqual([null, null]);
    await take('approved');
    expect(z('z1')).toMatchObject({ state: 'proven', lost: null });
    expect(room().status.lostLines).toBe(0);
    expect(detail().lost).toBeNull();
  });

  it('names the changed text, when it was approved and the words the take speaks, without its audio tags', async () => {
    const id = await take('approved');
    zulu('Okay. The new words.');
    expect(z('z1')).toMatchObject({ state: 'no-takes', lost: 'text-edited' });
    expect(room().status.lostLines).toBe(1);
    expect(detail().lost).toEqual({ reason: 'text-edited', takeId: id, approvedAt: 5000, said: 'Okay. The old words.' });
  });

  it('names a re-cast, a changed profile and another speaker', async () => {
    await take('approved');
    setTakeProfile(db, voice, { model: 'eleven_v3', speed: 1.2, stability: 0.5, style: 0 });
    expect(z('z1').lost).toBe('profile-changed');
    castVoice(db, addStockCandidate(db, 'gtai', 'rivet', 'stock-2', 'Hum', null).id);
    expect(z('z1').lost).toBe('recast');
    zulu('Okay. The old words.', 'nurse');
    expect(z('z1').lost).toBe('wrong-speaker');
  });

  it('stays said while a new take waits, and goes with the new approval', async () => {
    await take('approved');
    zulu('Okay. The new words.');
    const again = await take(null);
    expect(z('z1')).toMatchObject({ state: 'awaiting-verdict', lost: 'text-edited' });
    setVerdict(db, again, 'approved', null);
    expect(z('z1')).toMatchObject({ state: 'proven', lost: null });
  });
});
