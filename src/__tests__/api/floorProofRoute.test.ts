// @vitest-environment node
/** The proof reader opens a file only when the game names it, and only as plain text. The server is open to the network. */
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const TMP = vi.hoisted(() => {
  const dir = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-proofroute-${process.pid}-${Date.now()}`;
  process.env.POF_DB_PATH = `${dir}/db/pof.db`;
  return dir;
});

import { GET } from '@/app/api/games/[gameId]/floor/proof/route';
import { floorGame } from '@/lib/floor/read/game';
import { buildL2Page } from '@/lib/floor/read/l2';
import { pofGameDir } from '@/lib/floor/read/places';
import { isSecretName } from '@/lib/floor/read/proof/secret';
import { HEAD_BYTES, TAIL_BYTES } from '@/lib/floor/read/proof/text';
import type { ProofTextMeta } from '@/lib/floor/doorProof';
import { FloorL2Schema } from '@/lib/floor/types';
import type { PipelineItem } from '@/lib/floor/model/l2/pipeline';
import type { DimensionItem } from '@/lib/floor/model/l2/dimension';
import { setRecords } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { addEvidence, setMeta, writeDecision } from '@/lib/game-status/writes';
import { registerGame } from '@/lib/games/registered/registeredGames';

const G = 'peat-bog', ROOT = path.join(TMP, 'games', G);
const put = (rel: string, data: string | Buffer = 'x', root = ROOT) => { const at = path.join(root, rel); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, data); };
const ok = (r: { ok: boolean }) => { if (!r.ok) throw new Error(JSON.stringify(r)); };
const get = (file: string | null) => GET(new NextRequest(`http://localhost/api/games/${G}/floor/proof${file === null ? '' : `?path=${encodeURIComponent(file)}`}`), { params: Promise.resolve({ gameId: G }) });
const meta = (r: Response) => JSON.parse(decodeURIComponent(r.headers.get('X-Poof-File')!)) as ProofTextMeta;
const refused = async (file: string | null, status: number, words: RegExp) => {
  const r = await get(file);
  expect([file, r.status]).toEqual([file, status]);
  expect((await r.json() as { error: string }).error).toMatch(words);
};

const SECRETS = ['.env', 'config/.env.local', 'keys/server.pem', 'keys/signing.key', '.ssh/id_rsa', 'credentials.json', 'secrets.yaml', '.git/config'];
const BIG = `FIRST LINE\n${'middle line of the log\n'.repeat(30_000)}LAST LINE\n`;

beforeAll(() => {
  put('logs/run.log', 'ok: 12 passed\n');
  put('logs/big.log', BIG);
  put('logs/utf16.log', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Build ran', 'utf16le')]));
  put('logs/core.dat', Buffer.from([1, 2, 0, 3, 4]));
  put('logs/unnamed.log', 'nobody names me');
  put('logs/a page.html', '<script>alert(1)</script>');
  put('logs/check.json', '{"passed":true}');
  put('notes/source.md', '# where the facts were read');
  put('captures/kept.txt', 'kept by Poof', pofGameDir(G));
  for (const s of SECRETS) put(s, 'SECRET');
  fs.writeFileSync(path.join(TMP, 'outside.txt'), 'outside');
  fs.writeFileSync(path.join(ROOT, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: G, title: 'Peat Bog', engine: { kind: 'unity' } }));
  ok(registerGame(ROOT));
  ok(setMeta(G, { pitch: 'A bog.' }));
  const proofs = ['logs/run.log', 'logs/big.log', 'logs/utf16.log', 'logs/core.dat', 'logs/a page.html', 'captures/kept.txt', 'logs', ...SECRETS];
  ok(setRecords(G, {
    collection: 'peat', label: 'Peat', parts: proofs.map((_, i) => `Part ${i}`), by: 'agent',
    records: [{ id: 'r', name: 'R', source: 'notes/source.md:1', parts: Object.fromEntries(proofs.map((proof, i) => [`Part ${i}`, { state: 'done', proof }])) }],
  }));
  ok(writeDecision(G, { dimension: 'vision.pitch', action: 'propose', proposal: 'A bog at dawn.' }));
  ok(addEvidence(G, { dimension: 'vision.pitch', name: 'Pitch check', passed: true, runRef: 'logs/check.json' }));
});
afterAll(() => { getStatusDb().close(); fs.rmSync(TMP, { recursive: true, force: true }); });

describe('a named file', () => {
  it('is served as plain text that a browser can not run', async () => {
    const r = await get('logs/run.log');
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(await r.text()).toBe('ok: 12 passed\n');
    expect(meta(r)).toMatchObject({ name: 'run.log', home: 'game', size: 14 });
    const html = await get('logs/a page.html');
    expect(html.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(await html.text()).toBe('<script>alert(1)</script>');
  });
  it('is found in Poof\u2019s folder, named by a check or by a record\u2019s source', async () => {
    expect(meta(await get('captures/kept.txt')).home).toBe('poof');
    expect(await (await get('logs/check.json')).text()).toBe('{"passed":true}');
    expect((await get('notes/source.md')).status).toBe(200);
    expect(await (await get('logs/utf16.log')).text()).toBe('Build ran');
  });
  it('that is long shows its beginning and its end and says how much is left out', async () => {
    const r = await get('logs/big.log'), text = await r.text(), { cut, size } = meta(r);
    expect(size).toBe(BIG.length);
    expect(cut!.omitted).toBe(BIG.length - text.length);
    expect(text.startsWith('FIRST LINE\n')).toBe(true);
    expect(text.endsWith('LAST LINE\n')).toBe(true);
    expect(cut!.at).toBeLessThanOrEqual(HEAD_BYTES);
    expect(text.length - cut!.at).toBeLessThanOrEqual(TAIL_BYTES);
    expect(text[cut!.at - 1]).toBe('\n');
  });
  it('says when it is no longer what the check was about', async () => {
    put('logs/check.json', '{"passed":false,"note":"ran again"}');
    expect(meta(await get('logs/check.json')).changed).toMatch(/changed/i);
  });
});

describe('a refusal', () => {
  it('for a file that is there and nobody named', () => refused('logs/unnamed.log', 404, /No proof or record/));
  it('for a file that was never there', () => refused('logs/never.log', 404, /No proof or record/));
  it('for no path, a step up, an absolute path, a drive letter and a stream', async () => {
    await refused(null, 400, /not a path/);
    await refused('../outside.txt', 400, /not a path/);
    await refused('logs/../../outside.txt', 400, /not a path/);
    await refused(path.join(TMP, 'outside.txt'), 400, /not a path/);
    await refused('/etc/passwd', 400, /not a path/);
    await refused('logs/run.log::$DATA', 400, /not a path/);
  });
  it('for a folder, even one a proof names', () => refused('logs', 404, /No proof or record/));
  it('for a file that is not text', () => refused('logs/core.dat', 415, /not text/));
  it('for a name that holds secrets, even when a proof names it', async () => {
    for (const s of SECRETS) await refused(s, 403, /passwords or keys/);
    for (const s of ['.ENV', 'prod.env', '.env. ', 'a/id_ed25519.pub', 'x/client_secret_1.json', 'app/aws-credentials.json', '.npmrc']) expect([s, isSecretName(s)]).toEqual([s, true]);
    for (const s of ['logs/run.log', 'docs/secret-level.md', 'env/readme.md', 'keys.md', 'monkey.json']) expect([s, isSecretName(s)]).toEqual([s, false]);
  });
  it('for a link that leaves the game\u2019s folder', async () => {
    fs.mkdirSync(path.join(TMP, 'far'), { recursive: true });
    fs.writeFileSync(path.join(TMP, 'far', 'far.log'), 'far away');
    fs.symlinkSync(path.join(TMP, 'far'), path.join(ROOT, 'linked'), 'junction');
    ok(setRecords(G, { collection: 'peat', records: [{ id: 'l', name: 'L', files: ['linked/far.log'] }], by: 'agent' }));
    const r = await get('linked/far.log');
    expect(r.status).not.toBe(200);
  });
  it('for a link into a folder that holds secrets', async () => {
    fs.symlinkSync(path.join(ROOT, '.ssh'), path.join(ROOT, 'handy'), 'junction');
    put('.ssh/known_hosts', 'SECRET');
    ok(setRecords(G, { collection: 'peat', records: [{ id: 'm', name: 'M', files: ['handy/known_hosts'] }], by: 'agent' }));
    await refused('handy/known_hosts', 403, /passwords or keys/);
  });
  it('says a named file that is gone is gone', async () => {
    fs.rmSync(path.join(ROOT, 'logs', 'run.log'));
    await refused('logs/run.log', 404, /no longer there/);
  });
});

describe('the pages', () => {
  const item = (kind: string, key: string) => { const g = floorGame(G); if (!g.ok) throw new Error(g.error.error); return FloorL2Schema.parse(buildL2Page(g.data, kind, key)).item as unknown; };
  it('put the file beside a done step and a check, and never a secret one', () => {
    const steps = (item('pipeline', 'peat.r') as PipelineItem).steps;
    expect(steps.find((s) => s.name === 'Part 5')?.open).toMatchObject({ kind: 'text', path: 'captures/kept.txt', home: 'poof' });
    for (const s of steps.slice(7)) expect(s.open).toBeUndefined();
    expect((item('dimension', 'vision.pitch') as DimensionItem).checks[0].open).toMatchObject({ kind: 'text', path: 'logs/check.json' });
  });
});
