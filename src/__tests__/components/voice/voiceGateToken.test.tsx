// @vitest-environment jsdom
/** The page token survives a failed renewal and a slept timer, and a write refused for it alone is sent once more. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { gatedPost, useGateToken } from '@/components/workroom/gate';
import { useVoiceApi, VoiceGame } from '@/components/voice/voiceApi';
import { GATE_TOKEN_REFUSED, OPERATOR_TOKEN_REFUSED, VOICE_GATE_HEADER, VOICE_GATE_RETRY_MS, VOICE_GATE_TTL_MS } from '@/lib/voice/gateHeader';
import { requireOperator } from '@/lib/api-auth';
import { gateRefusal } from '@/lib/voice/gate';
import { DEVICE_NOT_ALLOWED } from '@/lib/devices/wire';

const reply = (body: unknown) => Promise.resolve({ json: () => Promise.resolve(body) });
const good = (data: unknown) => reply({ success: true, data });
const bad = (error: string) => reply({ success: false, error });

let minted = 0;
let mintFails: string | null = null;
let writes: Array<{ token: string | undefined }> = [];
let answers: string[] = [];
/** A gate address of its own per case: a token in hand is kept per address. */
let gate = '';
let cases = 0;

beforeEach(() => {
  vi.useFakeTimers();
  minted = 0; mintFails = null; writes = []; answers = []; gate = `/x/${++cases}/gate`;
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    if (url.endsWith('/gate')) return mintFails ? bad(mintFails) : good({ token: `T${++minted}` });
    writes.push({ token: (init!.headers as Record<string, string>)[VOICE_GATE_HEADER] });
    const refusal = answers.shift();
    return refusal ? bad(refusal) : good({ done: true });
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function Page() {
  const g = useGateToken('/x/gate');
  return <span data-testid="s">{`${g.token}|${g.error}`}</span>;
}
const shown = () => screen.getByTestId('s').textContent;
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('the page token', () => {
  it('keeps a good token when a renewal fails, asks again soon, and drops it only when it ran out', async () => {
    render(<Page />);
    await wait(0);
    mintFails = 'Failed to fetch';
    await wait(VOICE_GATE_TTL_MS / 2);
    expect(shown()).toBe('T1|Failed to fetch');
    mintFails = null;
    await wait(VOICE_GATE_RETRY_MS);
    expect(shown()).toBe('T2|null');
    mintFails = 'down';
    await wait(VOICE_GATE_TTL_MS + VOICE_GATE_RETRY_MS);
    expect(shown()).toBe('null|down');
  });

  it('is renewed when the page is focused or seen again', async () => {
    render(<Page />);
    await wait(0);
    await act(async () => { window.dispatchEvent(new Event('focus')); await vi.advanceTimersByTimeAsync(0); });
    expect(shown()).toBe('T2|null');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0); });
    expect(shown()).toBe('T3|null');
  });
});

describe('a refused write', () => {
  it.each([GATE_TOKEN_REFUSED, OPERATOR_TOKEN_REFUSED])('is sent once more with a new token: %s', async (refusal) => {
    answers = [refusal];
    expect(await gatedPost('/x/w', {}, gate, 'old')).toEqual({ ok: true, data: { done: true } });
    expect(writes).toEqual([{ token: 'old' }, { token: 'T1' }]);
  });

  it('is never sent a third time', async () => {
    answers = [GATE_TOKEN_REFUSED, GATE_TOKEN_REFUSED, GATE_TOKEN_REFUSED];
    expect(await gatedPost('/x/w', {}, gate, 'old')).toEqual({ ok: false, error: GATE_TOKEN_REFUSED });
    expect(writes).toHaveLength(2);
  });

  it.each([DEVICE_NOT_ALLOWED, 'Human gate: verdicts are set only by a click', 'audition', 'Failed to fetch'])('is not sent again for: %s', async (refusal) => {
    answers = [refusal];
    expect(await gatedPost('/x/w', {}, gate, 'old')).toEqual({ ok: false, error: refusal });
    expect([writes.length, minted]).toEqual([1, 0]);
  });

  it('the words the page matches are the ones the server sends, and an agent is still refused', async () => {
    const headers = (h: Record<string, string>) => ({ get: (n: string) => h[n.toLowerCase()] ?? null });
    const page = { host: 'localhost:3000', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' };
    expect(gateRefusal(headers(page))).toBe(GATE_TOKEN_REFUSED);
    expect(gateRefusal(headers({ host: 'localhost:3000' }))).not.toBe(GATE_TOKEN_REFUSED);
    vi.stubEnv('POF_OPERATOR_TOKEN', 'secret');
    const denied = requireOperator({ headers: headers(page) })!;
    expect([denied.status, (await denied.json()).error]).toEqual([401, OPERATOR_TOKEN_REFUSED]);
  });
});

describe('the writes that have no gate of their own', () => {
  it.each(['/export', '/takes', '/voices'])('%s carries the page token', async (path) => {
    function Sender() {
      const api = useVoiceApi();
      useGateToken(`${api.base}/gate`);
      return <button type="button" onClick={() => void api.post(path, {})}>send</button>;
    }
    render(<VoiceGame gameId="gtai"><Sender /></VoiceGame>);
    await wait(0);
    await act(async () => { screen.getByText('send').click(); await vi.advanceTimersByTimeAsync(0); });
    expect(writes).toEqual([{ token: 'T1' }]);
  });
});
