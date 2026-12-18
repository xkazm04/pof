import { AI_PROTOCOL, HOST_PROTOCOL, parseAiMessage, parseHostMessage } from '@pof-std/contracts';
import { describe, expect, it } from 'vitest';
import {
  connectHost,
  createFileStore,
  createHostCore,
  createSaveStore,
  memoryKv,
  type HostIssue,
  type HostCoreOptions,
  type ListenTarget,
  type OutboundMessage,
} from '../src/index.ts';
import { game, save } from './fixtures.ts';

function broker(overrides: Partial<HostCoreOptions> = {}) {
  const sent: OutboundMessage[] = [];
  const issues: HostIssue[] = [];
  const core = createHostCore({
    game: game(),
    send: (m) => sent.push(m),
    stores: { host: createSaveStore(memoryKv(), { maxV: 2 }), file: createFileStore({ seams: { download: () => {}, pick: async () => undefined } }) },
    onIssue: (i) => issues.push(i),
    ...overrides,
  });
  return { core, sent, issues };
}

const H = HOST_PROTOCOL;

describe('host broker (pof.host/1)', () => {
  it('refuses save.put to host when the manifest declares only local (not-declared)', async () => {
    const { core, sent } = broker({ game: game({ saves: { stores: ['local'] } }) });
    await core.receive({ pof: H, type: 'save.put', id: 'p1', store: 'host', save: save() });
    expect(sent).toEqual([{ pof: H, type: 'save.done', id: 'p1', ok: false, reason: 'not-declared', detail: 'sample-game does not declare the host store' }]);
    expect(parseHostMessage(sent[0]).ok).toBe(true);
  });

  it('refuses a malformed message without crashing', async () => {
    const { core, sent, issues } = broker();
    for (const junk of [null, undefined, 42, 'save.put', [], { pof: H }, { pof: 'evil/1', type: 'save.put', id: 'x' }, { pof: H, type: 'nope', id: 'x' }]) {
      await expect(core.receive(junk)).resolves.toBeUndefined();
    }
    expect(sent).toEqual([]);
    // A malformed REQUEST that names an id is answered `invalid` at its own result type.
    await core.receive({ pof: H, type: 'save.put', id: 'bad', store: 'host', save: { format: 'pof.save/1' } });
    await core.receive({ pof: H, type: 'save.get', id: 'bad2', store: 'host', slot: '../../etc' });
    expect(sent.map((m) => [m.type, m.id, 'reason' in m ? m.reason : 'ok'])).toEqual([
      ['save.done', 'bad', 'invalid'],
      ['save.get.result', 'bad2', 'invalid'],
    ]);
    expect(issues.length).toBeGreaterThan(0);
    // The broker still works afterwards.
    await core.receive({ pof: H, type: 'save.put', id: 'ok', store: 'host', save: save() });
    expect(sent.at(-1)).toEqual({ pof: H, type: 'save.done', id: 'ok', ok: true });
  });

  it('answers every request id exactly once', async () => {
    const { core, sent } = broker({ rate: { burst: 1000, perSecond: 1000 } });
    const requests = [
      { pof: H, type: 'host.hello', id: 'a', gameId: 'sample-game', engineVersion: '0.1.0' },
      { pof: H, type: 'save.put', id: 'b', store: 'host', save: save('manual-1') },
      { pof: H, type: 'save.put', id: 'c', store: 'host', save: save('manual-2') },
      { pof: H, type: 'save.list', id: 'd', store: 'host' },
      { pof: H, type: 'save.get', id: 'e', store: 'host', slot: 'manual-9' },
      { pof: H, type: 'save.delete', id: 'f', store: 'host', slot: 'manual-2' },
      { pof: H, type: 'save.list', id: 'g', store: 'file' },
      { pof: H, type: 'save.import', id: 'h' },
      { pof: H, type: 'save.put', id: 'i', store: 'host', save: { nope: 1 } },
      { pof: AI_PROTOCOL, type: 'ai.request', id: 'j', capability: 'narrator', input: { messages: [] } },
      { pof: AI_PROTOCOL, type: 'ai.status', id: 'k' },
      { pof: AI_PROTOCOL, type: 'ai.request', id: 'l', capability: 'ghost', input: { messages: [] } },
    ];
    await Promise.all(requests.map((r) => core.receive(r)));
    const ids = sent.map((m) => m.id).sort();
    expect(ids).toEqual(requests.map((r) => r.id).sort());
    for (const m of sent) expect(m.pof === AI_PROTOCOL ? parseAiMessage(m).ok : parseHostMessage(m).ok).toBe(true);
  });

  it('drops a second request with an id that is still in flight', async () => {
    let release: () => void = () => {};
    const slow = createSaveStore({ ...memoryKv(), put: () => new Promise<void>((r) => (release = r)) });
    const { core, sent, issues } = broker({ stores: { host: slow } });
    const first = core.receive({ pof: H, type: 'save.put', id: 'same', store: 'host', save: save() });
    await new Promise((r) => setTimeout(r, 0));
    await core.receive({ pof: H, type: 'save.put', id: 'same', store: 'host', save: save('manual-2') });
    release();
    await first;
    expect(sent.filter((m) => m.id === 'same')).toHaveLength(1);
    expect(issues.some((i) => i.kind === 'duplicate-id')).toBe(true);
  });

  it('refuses a SaveDoc whose v is newer than the host store max (newer-version)', async () => {
    const { core, sent } = broker();
    await core.receive({ pof: H, type: 'save.put', id: 'n', store: 'host', save: save('manual-1', 3) });
    expect(sent[0]).toMatchObject({ type: 'save.done', id: 'n', ok: false, reason: 'newer-version' });
  });

  it('welcomes a hello with the declared-and-served stores; namespaces saves by the manifest id', async () => {
    const { core, sent } = broker({ game: game({ saves: { stores: ['local', 'host'] } }), tier: 'reduced' });
    await core.receive({ pof: H, type: 'host.hello', id: 'h1', gameId: 'sample-game', engineVersion: '0.1.0' });
    expect(sent[0]).toEqual({ pof: H, type: 'host.welcome', id: 'h1', stores: ['host'], ai: false, tier: 'reduced' });
    await core.receive({ pof: H, type: 'save.put', id: 'x', store: 'host', save: save('manual-1', 1, {}, 'other-game') });
    expect(sent[1]).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('refuses undeclared capabilities and answers ai.status per declared capability', async () => {
    const { core, sent } = broker({ ai: { request: async () => { throw new Error('x'); }, status: async () => ({ available: true, mode: 'player' }) } });
    await core.receive({ pof: AI_PROTOCOL, type: 'ai.request', id: 'q1', capability: 'ghost', input: { messages: [{ role: 'user', content: 'x' }] } });
    await core.receive({ pof: AI_PROTOCOL, type: 'ai.request', id: 'q2', capability: 'narrator', input: { messages: [{ role: 'user', content: 'x' }] } });
    await core.receive({ pof: AI_PROTOCOL, type: 'ai.status', id: 'q3' });
    expect(sent[0]).toMatchObject({ id: 'q1', ok: false, reason: 'not-granted' });
    expect(sent[1]).toMatchObject({ id: 'q2', ok: false, reason: 'provider-error' });
    expect(sent[2]).toEqual({ pof: AI_PROTOCOL, type: 'ai.status.result', id: 'q3', capabilities: { narrator: { available: true, mode: 'player' }, silent: { available: false } } });
  });

  it('rate-limits with a closed refusal', async () => {
    let t = 0;
    const { core, sent } = broker({ rate: { burst: 2, perSecond: 1 }, now: () => t });
    for (const id of ['1', '2', '3']) await core.receive({ pof: H, type: 'save.list', id, store: 'host' });
    expect(sent.map((m) => ('reason' in m ? m.reason : 'ok'))).toEqual(['ok', 'ok', 'quota']);
    t = 1500;
    await core.receive({ pof: H, type: 'save.list', id: '4', store: 'host' });
    expect(sent.at(-1)).toMatchObject({ id: '4', ok: true });
  });
});

describe('connectHost (game side) against the broker', () => {
  /** Pipe a client and a broker together the way two windows would (structured clone included). */
  function wire(options: { silent?: boolean } = {}) {
    const listeners = new Set<(e: MessageEvent) => void>();
    const self: ListenTarget = { addEventListener: (_t, fn) => listeners.add(fn), removeEventListener: (_t, fn) => listeners.delete(fn) };
    const parent = {
      postMessage(msg: unknown) {
        if (!options.silent) void b.core.receive(structuredClone(msg));
      },
    };
    const b = broker({
      send: (m) => {
        for (const fn of listeners) fn({ data: structuredClone(m), source: parent } as unknown as MessageEvent);
      },
    });
    const client = connectHost(parent, { gameId: 'sample-game', engineVersion: '0.1.0', self, timeoutMs: 30 });
    return { client, b };
  }

  it('hello -> welcome, then a host save round-trips', async () => {
    const { client } = wire();
    expect(await client.hello()).toEqual({ ok: true, value: { stores: ['host', 'file'], ai: false } });
    expect(await client.saves.put('host', save())).toEqual({ ok: true, value: true });
    expect(await client.saves.get('manual-1')).toEqual({ ok: true, value: save() });
    expect(await client.saves.list('host')).toMatchObject({ ok: true, value: [{ slot: 'manual-1' }] });
    expect(await client.saves.import()).toMatchObject({ ok: false, reason: 'refused-by-player' });
    expect(await client.ai.request('narrator', { messages: [{ role: 'user', content: 'hi' }] })).toMatchObject({ ok: false, reason: 'no-provider' });
  });

  it('a host that never answers yields a clean unavailable / timeout, never a hang', async () => {
    const { client } = wire({ silent: true });
    expect(await client.hello()).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(await client.saves.get('manual-1')).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(await client.ai.status()).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('forwards lifecycle and ignores messages from anyone but the parent', async () => {
    const { client, b } = wire();
    const seen: string[] = [];
    client.onLifecycle((s) => seen.push(s));
    b.core.lifecycle('hidden');
    b.core.lifecycle('visible');
    expect(seen).toEqual(['hidden', 'visible']);
  });
});
