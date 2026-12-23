/** A paid audio call that is never answered ends with a plain reason; it used to hold its request open for ever. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ElevenLabsProvider } from '@/lib/audio-gen/providers/elevenlabs';
import { synthesizeSpeech } from '@/lib/audio-gen/providers/elevenlabs-speech';

const sound = () => ElevenLabsProvider.generate({ kind: 'sfx', prompt: 'door' } as never);
const speech = () => synthesizeSpeech({ text: 'hi', direction: '', providerVoiceId: 'v', settings: { model: 'eleven_v3', stability: 0.5, similarityBoost: 0.5, style: 0, speed: 1 } } as never);

beforeEach(() => vi.stubEnv('ELEVENLABS_API_KEY', 'test-key'));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe.each([['sound', sound], ['speech', speech]])('ElevenLabs %s', (_name, call) => {
  it('sends a time limit, and names it when the provider does not answer', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); });
    vi.stubGlobal('fetch', fetchMock);
    await expect(call()).rejects.toThrow('ElevenLabs did not answer within 5 minutes');
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('any other failure keeps its own words', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
    await expect(call()).rejects.toThrow('fetch failed');
  });
});
