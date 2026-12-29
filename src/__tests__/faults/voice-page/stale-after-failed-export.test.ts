import fs from 'node:fs';
import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import { addStockCandidate } from '@/lib/voice/design';
import { exportQuest, type ExportDeps } from '@/lib/voice/exportQuest';
import { syncQueue } from '@/lib/voice/lineQueue';
import { generateTakes, type TakeDeps } from '@/lib/voice/takes';
import { castVoice, createVoiceDb, setVerdict } from '@/lib/voice/voice-db';
import { makeFixtureRoot, makeGameRoot } from '@/__tests__/lib/voice/voiceFixture';

const takeDeps: TakeDeps = {
  synth: async ({ text }) => ({ bytes: Buffer.from(text), format: 'mp3', sentText: text, chars: text.length }),
  createVoice: async () => 'provider-voice',
  measure: async () => ({ durationMs: 1000, loudnessLufs: -18, maxSilenceMs: 0 }),
  now: () => 1000,
};
const mastering: ExportDeps = {
  convert: async (_source, output) => { fs.writeFileSync(output, 'mastered take'); return null; },
  measureLufs: async () => -18,
};

it('reports the old take as stale when mastering its approved replacement fails', async () => {
  const db = new Database(':memory:');
  try {
    createVoiceDb(db);
    syncQueue(db, 'gtai', makeFixtureRoot());
    const root = makeGameRoot('zulu', ['z1', 'z2']);
    const approveTakeInNewCast = async (providerId: string) => {
      castVoice(db, addStockCandidate(db, 'gtai', 'dock-guard', providerId, providerId, null).id);
      const generated = await generateTakes(db, { gameId: 'gtai', questId: 'zulu', lineId: 'z1', n: 1, direction: '' }, takeDeps);
      if (!generated.ok) throw new Error(generated.error);
      const take = generated.data[0];
      setVerdict(db, take.id, 'approved', null);
      return take.id;
    };
    const oldTakeId = await approveTakeInNewCast('original-guard');
    const first = await exportQuest(db, 'gtai', 'zulu', root, mastering);
    if (!first.ok) throw new Error(first.error);
    expect(first.data.written).toContainEqual(expect.objectContaining({ lineId: 'z1', takeId: oldTakeId }));

    await approveTakeInNewCast('replacement-guard');
    const retry = await exportQuest(db, 'gtai', 'zulu', root, {
      ...mastering,
      convert: async () => 'mastering failed',
    });
    if (!retry.ok) throw new Error(retry.error);
    expect(retry.data.skipped).toContainEqual(expect.objectContaining({ lineId: 'z1', code: 'convert-failed' }));
    const quest = JSON.parse(fs.readFileSync(first.data.questFile, 'utf8'));
    expect(quest.lines).toContainEqual(expect.objectContaining({
      id: 'z1',
      audioTake: expect.objectContaining({ takeId: oldTakeId }),
    }));
    expect(retry.data.stale).toContainEqual(expect.objectContaining({ lineId: 'z1', takeId: oldTakeId }));
  } finally {
    db.close();
  }
});
