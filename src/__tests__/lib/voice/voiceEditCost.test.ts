/** What a cast or a take profile would un-prove, said before it is made: the same count as after the real edit. */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const started = Date.now(); // process ids are reused: a pid alone can open an older run's files
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_VOICE_DIR = `${dir}/pof-vitest/voice-cost-${process.pid}-${started}/voice`;
});
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { castVoice, createVoiceDb, listVoices, setTakeProfile, setVerdict } from '@/lib/voice/voice-db';
import { queueEntries, syncQueue } from '@/lib/voice/lineQueue';
import { generateTakes, type TakeDeps } from '@/lib/voice/takes';
import { addStockCandidate } from '@/lib/voice/design';
import { castCosts, profileCost } from '@/lib/voice/editCost';
import { editTakeProfile } from '@/lib/voice/profileEdit';
import type { TakeProfile } from '@/lib/voice/types';
import { makeFixtureRoot } from './voiceFixture';

const deps: TakeDeps = {
  synth: async (r) => ({ bytes: Buffer.from('mp3'), format: 'mp3', sentText: r.text, chars: r.text.length }),
  createVoice: async () => 'made', measure: async () => ({ durationMs: 1000, loudnessLufs: -18, maxSilenceMs: 0 }), now: () => 1000,
};
const P = (over: Partial<TakeProfile> = {}): TakeProfile => ({ model: 'eleven_v3', speed: 1, stability: 0.5, style: 0, ...over });
let db: Database.Database;
let root: string;
let v: Record<'rivetA' | 'rivetB' | 'guard', string>;

const proven = (d: Database.Database) => queueEntries(d, 'gtai', syncQueue(d, 'gtai', root)).filter((e) => e.state === 'proven');
const approve = async (questId: string, lineId: string, voiceId: string, speed = 1) => {
  const r = await generateTakes(db, { gameId: 'gtai', questId, lineId, n: 1, direction: '', voiceId, settings: { speed } }, deps);
  if (!r.ok) throw new Error(r.error);
  setVerdict(db, r.data[0].id, 'approved', null);
};
/** The edit made for real, on a copy: which lines stopped being proven, which count again. */
function measured(edit: (d: Database.Database) => void) {
  const copy = new Database(db.serialize());
  const before = proven(copy);
  edit(copy);
  const after = proven(copy);
  const without = (a: typeof before, b: typeof before) => a.filter((x) => !b.some((y) => y.lineId === x.lineId));
  const lost = without(before, after);
  return { unproves: lost.length, proves: without(after, before).length, chars: lost.reduce((n, e) => n + e.text.length, 0) };
}

beforeEach(async () => {
  db = new Database(':memory:');
  createVoiceDb(db);
  root = makeFixtureRoot(); // rivet speaks a1 and z2, dock-guard a2 and z1
  syncQueue(db, 'gtai', root);
  const add = (who: string, name: string) => addStockCandidate(db, 'gtai', who, `stock-${name}`, name, null).id;
  v = { rivetA: add('rivet', 'A'), rivetB: add('rivet', 'B'), guard: add('dock-guard', 'G') };
  castVoice(db, v.rivetA);
  await approve('alpha', 'a1', v.rivetA);
  await approve('zulu', 'z2', v.rivetA, 1.1);
});
afterAll(() => fs.rmSync(String(process.env.POF_VOICE_DIR), { recursive: true, force: true }));

describe('what an edit un-proves, before it is made', () => {
  it('a cast: every voice that is not cast, against the real cast', () => {
    const said = castCosts(db, 'gtai', root);
    for (const voice of listVoices(db, 'gtai').filter((x) => x.status !== 'cast')) {
      expect(said[voice.id] ?? { unproves: 0, proves: 0, chars: 0 }).toEqual(measured((d) => castVoice(d, voice.id)));
    }
    const text = (id: string) => proven(db).find((e) => e.lineId === id)!.text.length;
    expect(said).toEqual({ [v.rivetB]: { unproves: 2, proves: 0, chars: text('a1') + text('z2') } });
  });

  it('casting back says which approvals count again', () => {
    castVoice(db, v.rivetB);
    expect(castCosts(db, 'gtai', root)).toEqual({ [v.rivetA]: { unproves: 0, proves: 2, chars: 0 } });
    expect(measured((d) => castVoice(d, v.rivetA))).toEqual({ unproves: 0, proves: 2, chars: 0 });
  });

  it('a take profile: against the edit the owner would save, and clearing it', () => {
    for (const from of [null, P()]) {
      setTakeProfile(db, v.rivetA, from);
      for (const to of [null, P(), P({ speed: 1.1 }), P({ model: 'eleven_multilingual_v2' })]) {
        let answered = -1;
        const real = measured((d) => { const r = editTakeProfile(d, 'gtai', root, v.rivetA, to); if (r.ok) answered = r.unproven; });
        const said = profileCost(db, 'gtai', root, v.rivetA, to);
        expect(said).toEqual(real);
        expect(said?.unproves).toBe(answered);
      }
    }
    setTakeProfile(db, v.rivetA, null);
    expect(profileCost(db, 'gtai', root, v.rivetA, P())).toMatchObject({ unproves: 1, proves: 0 }); // z2 was rendered at 1.1
    expect(profileCost(db, 'gtai', root, 'nobody', P())).toBeNull();
  });

  it('asking changes nothing', () => {
    const before = db.serialize();
    castCosts(db, 'gtai', root);
    profileCost(db, 'gtai', root, v.rivetA, P({ speed: 1.2 }));
    expect(db.serialize().equals(before)).toBe(true);
  });
});
