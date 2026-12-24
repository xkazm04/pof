/**
 * Two presses at once are one paid call: a second generate for a line, or design for a character, is refused 409
 * before the provider is asked, and the next one is taken after success, failure or throw. The provider is a fake.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const started = Date.now(); // process ids are reused: a pid alone can open an older run's files
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-vitest/voice-once-${process.pid}-${started}/pof.db`;
  process.env.POF_VOICE_DIR = `${dir}/pof-vitest/voice-once-${process.pid}-${started}/voice`;
});
const provider = vi.hoisted(() => ({ synth: vi.fn(), design: vi.fn(), create: vi.fn(async () => 'saved') }));
vi.mock('@/lib/audio-gen/providers/elevenlabs-speech', async (actual) => ({
  ...(await actual<Record<string, unknown>>()), synthesizeSpeech: provider.synth, designVoice: provider.design, createDesignedVoice: provider.create,
}));
import { NextRequest } from 'next/server';
import { POST as takesPOST } from '@/app/api/games/[gameId]/voice/takes/route';
import { POST as voicesPOST } from '@/app/api/games/[gameId]/voice/voices/route';
import { makeFixtureRoot } from '@/__tests__/lib/voice/voiceFixture';

const ctx = { params: Promise.resolve({ gameId: 'gtai' }) };
const post = (url: string, body: unknown) => new NextRequest(`http://localhost/api/games/gtai/voice${url}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const takes = () => takesPOST(post('/takes', { questId: 'zulu', lineId: 'z1', n: 1, direction: '' }), ctx);
const design = () => voicesPOST(post('/voices', { action: 'design', characterId: 'dock-guard', description: 'A tired guard with a rasp' }), ctx);
const speech = { bytes: Buffer.from('mp3'), format: 'mp3', sentText: 's', chars: 1 };

/** The provider answers only when told to. */
function held(fake: ReturnType<typeof vi.fn>) {
  let answer: (v: unknown) => void = () => {};
  let fail: (e: unknown) => void = () => {};
  fake.mockReset().mockImplementation(() => new Promise((res, rej) => { answer = res; fail = rej; }));
  return { answer: (v: unknown) => answer(v), fail: (e: unknown) => fail(e) };
}
const asked = (fake: ReturnType<typeof vi.fn>, n: number) => vi.waitFor(() => expect(fake).toHaveBeenCalledTimes(n));

const prevRoot = process.env.POF_GAMES_ROOT;
beforeAll(async () => {
  process.env.POF_GAMES_ROOT = makeFixtureRoot();
  process.env.ELEVENLABS_API_KEY = 'sk-test';
  await voicesPOST(post('/voices', { action: 'stock', characterId: 'dock-guard', providerVoiceId: 'stock-g', name: 'Chris' }), ctx);
});
afterAll(() => {
  if (prevRoot === undefined) delete process.env.POF_GAMES_ROOT; else process.env.POF_GAMES_ROOT = prevRoot;
  delete process.env.ELEVENLABS_API_KEY;
});

describe.each([
  ['generate', takes, provider.synth, speech, /Takes for z1 are already being generated; nothing was sent/],
  ['design', design, provider.design, { previews: [], chars: 1 }, /Voices for dock-guard are already being designed; nothing was sent/],
] as const)('%s', (_name, press, fake, good, words) => {
  it('two at once make one paid call, and the next is taken after success and after a failure', async () => {
    const call = held(fake);
    const first = press();
    await asked(fake, 1);
    const second = await press();
    expect(second.status).toBe(409);
    expect((await second.json()).error).toMatch(words);
    expect(fake).toHaveBeenCalledTimes(1);
    call.answer(good);
    expect((await first).status).toBe(200);
    const third = press();
    await asked(fake, 2);
    call.fail(new Error('provider 500'));
    expect((await third).status).toBe(422);
    const fourth = press();
    await asked(fake, 3);
    call.answer(good);
    expect((await fourth).status).toBe(200);
  });
});
