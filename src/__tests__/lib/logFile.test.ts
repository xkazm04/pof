/** Warnings and errors reach `logs/poof.log`, and every failed answer leaves one line. */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { apiError, withRoute } from '@/lib/api-utils';
import { logger } from '@/lib/logger';
import { scrub, startLogFile, stopLogFile } from '@/lib/logFile';

let file: string;
const lines = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean) : []);
const call = () => new Request('http://localhost/api/games/x/thoughts?token=abc', { method: 'POST' });

beforeEach(() => {
  file = path.join(makeTempDir('pof-log-'), 'logs', 'poof.log');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => { stopLogFile(); vi.restoreAllMocks(); });

describe('the log file', () => {
  it('is off in tests unless one asks', () => {
    startLogFile(file);
    logger.error('boom');
    expect(lines()).toEqual([]);
  });

  it('keeps warnings and errors, one timed line each, and nothing else', () => {
    startLogFile(file, { force: true });
    logger.info('quiet');
    logger.warn('first\nsecond');
    logger.error('failed:', new Error('disk full'));
    expect(lines()).toEqual([
      expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z WARN first second$/),
      expect.stringMatching(/ ERROR failed: Error: disk full$/),
    ]);
  });

  it('withholds secrets and quoted input', () => {
    startLogFile(file, { force: true });
    logger.warn('x', { token: 't0k3n', cookie: 'c=1', body: 'my words', note: 'mine', status: 500 });
    logger.warn('Authorization: Bearer abcdef123456 and ?token=zzz999');
    let parsed = '';
    try { JSON.parse('my private thought'); } catch (e) { parsed = (e as Error).message; }
    logger.warn(parsed);
    const all = lines().join('\n');
    for (const secret of ['t0k3n', 'c=1', 'my words', 'mine', 'abcdef123456', 'zzz999', 'private']) expect(all).not.toContain(secret);
    expect(all).toContain('"status":500');
    expect(all).toContain('not valid JSON');
    expect(scrub('a'.repeat(5000)).length).toBe(2000);
  });

  it('keeps the size it is given, with one older file', () => {
    startLogFile(file, { force: true, maxBytes: 400 });
    for (let i = 0; i < 40; i++) logger.warn(`line ${i}`);
    expect(fs.statSync(file).size).toBeLessThanOrEqual(400);
    expect(fs.statSync(`${file}.1`).size).toBeLessThanOrEqual(400);
    expect(lines().at(-1)).toContain('line 39');
    expect(fs.readdirSync(path.dirname(file)).sort()).toEqual(['poof.log', 'poof.log.1']);
  });

  it('never throws when it cannot be written', () => {
    startLogFile(path.join(makeTempDir('pof-log-'), 'taken'), { force: true });
    startLogFile(__filename + '/no/poof.log', { force: true });
    expect(() => logger.error('boom')).not.toThrow();
  });
});

describe('a failed answer', () => {
  beforeEach(() => startLogFile(file, { force: true }));

  it('a returned 500 leaves a line; a refusal below 500 leaves none', () => {
    apiError('the reader failed', 500);
    apiError('no such game', 404);
    expect(lines()).toEqual([expect.stringMatching(/ ERROR \[api\] 500: the reader failed$/)]);
  });

  it('under withRoute it names the call, without the query', async () => {
    await withRoute(async (_r: Request) => { await null; return apiError('no key', 503); }, 'x')(call());
    expect(lines()).toEqual([expect.stringMatching(/ \[api\] 503 POST \/api\/games\/x\/thoughts: no key$/)]);
  });

  it('a thrown error is said once', async () => {
    await withRoute(async (_r: Request) => { throw new Error('boom'); }, 'Unable to send')(call());
    expect(lines()).toEqual([expect.stringMatching(/ Unable to send \(POST \/api\/games\/x\/thoughts\): Error: boom$/)]);
  });

  it('a cause the route logged just before is not said again; a later one is', async () => {
    logger.error('[floor] l2 for x: broken');
    apiError('broken', 500);
    expect(lines()).toHaveLength(1);
    await Promise.resolve();
    apiError('broken', 500);
    expect(lines()).toHaveLength(2);
  });
});
