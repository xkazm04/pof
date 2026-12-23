import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BridgeAiResponseSchema } from '@pof-std/contracts';
import {
  DeviceStore,
  NEUTRAL_SYSTEM,
  PairingCodes,
  Semaphore,
  SlidingWindowLimiter,
  claudeArgs,
  codexArgs,
  flattenMessages,
  isAdmittedPeer,
  jsonFile,
  memoryBackend,
  parseClaudeResult,
  parseCodexEvents,
  parseJsonAnswer,
  quoteWindowsArg,
  type DevicesFile,
} from '@pof-std/bridge';
import { aiRequest, tempDir } from './helpers.ts';

describe('PairingCodes', () => {
  it('mints a 6-digit code, accepts it once, rotates after max tries and on expiry', () => {
    let t = 0;
    const seen: string[] = [];
    const codes = new PairingCodes({ now: () => t, onCode: (c) => seen.push(c) });
    expect(seen[0]).toMatch(/^[0-9]{6}$/);
    expect(codes.attempt(seen[0])).toBe('ok');
    expect(seen).toHaveLength(2);
    const live = codes.current().code;
    const wrong = live === '999999' ? '000000' : '999999';
    expect([1, 2, 3, 4].map(() => codes.attempt(wrong))).toEqual(['bad-code', 'bad-code', 'bad-code', 'bad-code']);
    expect(codes.attempt(wrong)).toBe('too-many-tries');
    expect(seen).toHaveLength(3);
    t += 5 * 60_000;
    expect(codes.attempt(seen[seen.length - 1])).toBe('expired');
  });

  it('current() replaces an expired code', () => {
    let t = 0;
    let n = 0;
    const codes = new PairingCodes({ now: () => t, generate: () => String(++n).padStart(6, '0') });
    expect(codes.current().code).toBe('000001');
    t += 5 * 60_000;
    expect(codes.current().code).toBe('000002');
  });
});

describe('DeviceStore', () => {
  it('stores only a sha256 of the token, finds by token, revokes by id or name, expires', () => {
    const dir = tempDir();
    const file = join(dir, 'devices.json');
    let t = Date.parse('2026-12-18T00:00:00Z');
    const store = new DeviceStore(jsonFile<DevicesFile>(file), { now: () => t, ttlMs: 1000 });
    const { token, record } = store.add('My Phone');
    expect(token.length).toBeGreaterThanOrEqual(32);
    expect(record.id).toBe('my-phone');
    const raw = readFileSync(file, 'utf8');
    expect(raw).not.toContain(token);
    expect(raw).toContain(record.tokenSha256);
    expect(store.findByToken(token)?.id).toBe('my-phone');
    expect(store.findByToken(`${token}x`)).toBeUndefined();
    const second = store.add('My Phone');
    expect(second.record.id).toBe('my-phone-2');
    expect(store.revoke('my-phone-2').map((d) => d.id)).toEqual(['my-phone-2']);
    expect(store.findByToken(second.token)).toBeUndefined();
    t += 1000;
    expect(store.findByToken(token)).toBeUndefined();
  });

  it('caps the device count by dropping the oldest', () => {
    const store = new DeviceStore(memoryBackend<DevicesFile>(), { maxDevices: 2 });
    store.add('a');
    store.add('b');
    const { dropped } = store.add('c');
    expect(dropped.map((d) => d.id)).toEqual(['a']);
    expect(store.list().map((d) => d.id)).toEqual(['b', 'c']);
  });
});

describe('limits', () => {
  it('SlidingWindowLimiter admits limit per key per window', () => {
    let t = 0;
    const l = new SlidingWindowLimiter(2, 1000, () => t);
    expect(l.takeAll(['a', 'g']).ok).toBe(true);
    expect(l.takeAll(['a', 'g']).ok).toBe(true);
    const third = l.takeAll(['a', 'h']);
    expect(third).toEqual({ ok: false, retryAfterMs: 1000 });
    expect(l.takeAll(['b', 'h']).ok).toBe(true);
    t = 1000;
    expect(l.takeAll(['a', 'g']).ok).toBe(true);
  });

  it('a limit of 0 admits no call', () => {
    const l = new SlidingWindowLimiter(0, 1000, () => 5);
    expect(l.takeAll(['a'])).toEqual({ ok: false, retryAfterMs: 1000 });
  });

  it('Semaphore queues past its cap and drops aborted waiters', async () => {
    const s = new Semaphore(1);
    const r1 = await s.acquire(new AbortController().signal);
    const ac = new AbortController();
    const waiting = s.acquire(ac.signal);
    const third = s.acquire(new AbortController().signal);
    ac.abort();
    expect(await waiting).toBeUndefined();
    r1!();
    const r3 = await third;
    expect(typeof r3).toBe('function');
    expect(s.inUse).toBe(1);
  });
});

describe('prompt shaping', () => {
  it('a lone user turn is the prompt; no system message gives the neutral system', () => {
    expect(flattenMessages(aiRequest())).toEqual({ system: NEUTRAL_SYSTEM, prompt: 'Reply with the single word: ok' });
  });

  it('a conversation becomes a transcript; system messages join; a schema asks for JSON only', () => {
    const f = flattenMessages(aiRequest({
      input: {
        messages: [
          { role: 'system', content: 'You are Rivet.' },
          { role: 'user', content: 'Hi' },
          { role: 'assistant', content: 'Hey.' },
          { role: 'user', content: 'Name?' },
        ],
        schema: { type: 'object' },
      },
    }));
    expect(f.system).toBe('You are Rivet.');
    expect(f.prompt).toContain('User: Hi\n\nAssistant: Hey.\n\nUser: Name?');
    expect(f.prompt).toContain('{"type":"object"}');
  });

  it('parseJsonAnswer tolerates one code fence and reports non-JSON', () => {
    expect(parseJsonAnswer('```json\n{"a":1}\n```')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseJsonAnswer('nope').ok).toBe(false);
  });
});

describe('provider parsing and stance', () => {
  it('claude args carry no tools, restricted mode, one turn, and no prompt text', () => {
    const args = claudeArgs('C:/tmp/system.txt');
    expect(args).toEqual(expect.arrayContaining(['-p', '--tools', '', '--restricted', '--strict-mcp-config', '--max-turns', '1']));
    expect(args).not.toContain('--dangerously-skip-permissions');
  });

  it('codex args are read-only with tool features disabled and the prompt on stdin', () => {
    const args = codexArgs('/w', '/w/last.txt');
    expect(args.slice(0, 4)).toEqual(['exec', '--skip-git-repo-check', '-s', 'read-only']);
    expect(args).toEqual(expect.arrayContaining(['--disable', 'shell_tool', '--ignore-user-config']));
    expect(args[args.length - 1]).toBe('-');
  });

  it('parseClaudeResult reads text, model and usage', () => {
    const out = JSON.stringify({
      type: 'result', subtype: 'success', is_error: false, result: 'ok',
      usage: { input_tokens: 4, cache_creation_input_tokens: 10, cache_read_input_tokens: 0, output_tokens: 2 },
      modelUsage: { 'claude-opus-5-5': {} },
    });
    const r = parseClaudeResult(out, false);
    expect(BridgeAiResponseSchema.safeParse(r).success).toBe(true);
    expect(r).toMatchObject({ ok: true, model: 'claude-opus-5-5', output: { text: 'ok' }, usage: { inputTokens: 14, outputTokens: 2 } });
    expect(parseClaudeResult(JSON.stringify({ type: 'result', subtype: 'error_max_turns', is_error: true }), false)).toMatchObject({ ok: false, reason: 'provider-error' });
    expect(parseClaudeResult('not json', false)).toMatchObject({ ok: false, reason: 'provider-error' });
    expect(parseClaudeResult(out, true)).toMatchObject({ ok: false, reason: 'provider-error' });
  });

  it('parseCodexEvents reads usage and the last agent message', () => {
    const lines = [
      { type: 'thread.started', thread_id: 't' },
      { type: 'item.completed', item: { id: 'i', type: 'agent_message', text: 'ok' } },
      { type: 'turn.completed', usage: { input_tokens: 100, cached_input_tokens: 0, output_tokens: 5 } },
    ].map((l) => JSON.stringify(l)).join('\n');
    expect(parseCodexEvents(lines)).toMatchObject({ lastMessage: 'ok', inputTokens: 100, outputTokens: 5 });
  });

  it('quoteWindowsArg quotes empty and shell-significant arguments', () => {
    expect(quoteWindowsArg('')).toBe('""');
    expect(quoteWindowsArg('-p')).toBe('-p');
    expect(quoteWindowsArg('C:\\Program Files\\x')).toBe('"C:\\Program Files\\x"');
  });
});

describe('admission', () => {
  it('admits loopback and private ranges only', () => {
    for (const a of ['127.0.0.1', '::1', '::ffff:127.0.0.1', '192.168.1.5', '10.0.0.2', '172.20.1.1', 'fe80::1', 'fd12::3']) {
      expect(isAdmittedPeer(a), a).toBe(true);
    }
    for (const a of ['8.8.8.8', '172.32.0.1', '2001:db8::1', undefined]) expect(isAdmittedPeer(a), String(a)).toBe(false);
  });
});
