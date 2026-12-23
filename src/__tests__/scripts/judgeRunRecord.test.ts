/** judge-run: a verdict the app refused to store is not "judged", and the run says so to its caller. The judge itself never runs here. */
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { runOutcome, storeVerdict, tallyOutcomes } from '../../../scripts/judge/recordVerdict';

let server: Server | undefined;
afterEach(() => new Promise<void>((done) => { if (server) server.close(() => done()); else done(); server = undefined; }));

function app(status: number, body: string): Promise<string> {
  return new Promise((ready) => {
    server = createServer((req, res) => { req.resume(); res.writeHead(status, { 'content-type': 'application/json' }); res.end(body); });
    server.listen(0, '127.0.0.1', () => ready(`http://127.0.0.1:${(server!.address() as AddressInfo).port}`));
  });
}

describe('storeVerdict', () => {
  it('is null when the app stored the verdict', async () => {
    expect(await storeVerdict(await app(200, '{"success":true,"data":{"id":1}}'), {}, {})).toBeNull();
  });
  it('carries the reason of a refusal', async () => {
    expect(await storeVerdict(await app(401, '{"success":false,"error":"operator token required"}'), {}, {})).toContain('operator token required');
  });
  it('is a reason, not a crash of the run, when the answer is not the app envelope', async () => {
    expect(await storeVerdict(await app(500, '<html>'), {}, {})).toContain('500');
  });
});

describe('the end of a run', () => {
  it('counts a refused verdict and a target without a verdict apart from the judged ones, and does not exit 0', () => {
    const t = tallyOutcomes([{ verdict: 'PASS 92' }, { error: 'PASS 95 (NOT STORED: 401)' }, { error: 'no parseable verdict' }, { skipped: 'x' }, undefined]);
    expect(t).toEqual({ judged: 1, notRecorded: 2 });
    expect(runOutcome(t)).toEqual({ line: '1 judged, 2 without a verdict on record', exitCode: 5 });
  });
  it('exits 0 when every verdict is on record', () => {
    expect(runOutcome({ judged: 3, notRecorded: 0 })).toEqual({ line: '3 judged', exitCode: 0 });
  });
  it('a sweep pair with nothing on record reads as 0 judged, which sweep-v4 retries', () => {
    expect(`done — ${runOutcome({ judged: 0, notRecorded: 1 }).line}`).toMatch(/— 0 judged/);
  });
  it('judge-run stores and exits through these', () => {
    const src = readFileSync('scripts/judge-run.ts', 'utf8');
    expect(src).not.toContain('(POST FAIL)');
    expect(src).toMatch(/await storeVerdict\(/);
    expect(src).toMatch(/process\.exit\(outcome\.exitCode\)/);
  });
});
