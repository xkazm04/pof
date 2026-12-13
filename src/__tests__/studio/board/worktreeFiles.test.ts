import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { ThreadRow } from '@/lib/studio/threadStore';

const threads = vi.hoisted(() => new Map<string, ThreadRow>());
vi.mock('@/lib/studio/threadStore', () => ({
  getThreadRow: (g: string, s: string) => threads.get(`${g}/${s}`),
  ensureInboxThread: () => { throw new Error('not in this suite'); },
}));

import { GET as fileGET } from '@/app/api/studio/[gameId]/threads/[slug]/file/route';
import { GET as boardGET } from '@/app/api/studio/[gameId]/threads/[slug]/board/route';
import { POST as cardsPOST } from '@/app/api/studio/[gameId]/threads/[slug]/cards/route';
import { allCatalogPipelines } from '@/lib/catalog/pipeline-registry';
import { seededEntities } from '@/lib/catalog/seed';
import { realBindings } from '@/lib/studio/board/bindings';
import { FILE_MAX_BYTES, readWorktreeText, worktreeDiff } from '@/lib/studio/board/fileRead';
import { lexicalWorktreePath } from '@/lib/studio/board/worktreePath';
import { insertThread, makeGitSandbox, uniqueSlug, type GitSandbox } from '@/__tests__/studio/board/studioFixture';

let sb: GitSandbox;
let t: ThreadRow;
const track = (row: ThreadRow) => { threads.set(`${row.gameId}/${row.slug}`, row); return row; };

beforeEach(() => {
  const slug = uniqueSlug('f');
  sb = makeGitSandbox(slug, 2);
  t = track(insertThread({ slug, worktree: sb.repo, branch: `studio/${slug}` }));
});
afterEach(() => sb.cleanup());

describe('the worktree path door', () => {
  it('refuses absolute paths, .. segments, .git and the root itself', () => {
    for (const bad of ['/etc/passwd', 'C:\\Windows\\win.ini', '..\\x', 'docs/../../x', '.git/config', '.', '']) {
      expect(typeof lexicalWorktreePath(sb.repo, bad)).toBe('object');
    }
    expect(lexicalWorktreePath(sb.repo, 'docs/design.md')).toBe(path.join(sb.repo, 'docs', 'design.md'));
  });

  it('reads text, cuts long files, refuses binary and missing files', () => {
    expect(readWorktreeText(sb.repo, 'docs/design.md')).toEqual({ ok: true, file: { path: 'docs/design.md', text: '# design\n\nrevision 2\n', truncated: false } });
    fs.writeFileSync(path.join(sb.repo, 'big.txt'), 'a'.repeat(FILE_MAX_BYTES + 10));
    const big = readWorktreeText(sb.repo, 'big.txt');
    expect(big.ok && [big.file.text.length, big.file.truncated]).toEqual([FILE_MAX_BYTES, true]);
    fs.writeFileSync(path.join(sb.repo, 'bin.dat'), Buffer.from([1, 0, 2]));
    expect(readWorktreeText(sb.repo, 'bin.dat')).toMatchObject({ ok: false, status: 415 });
    expect(readWorktreeText(sb.repo, 'nope.md')).toMatchObject({ ok: false, status: 404 });
    expect(readWorktreeText(sb.repo, '../outside.md')).toMatchObject({ ok: false, status: 400 });
  });

  it('diffs the branch against the merge-base with the base, optionally one path', async () => {
    const all = await worktreeDiff(sb.repo, 'main');
    expect(all.ok && all.file.text).toContain('+revision 2');
    const one = await worktreeDiff(sb.repo, 'main', 'README.md');
    expect(one).toEqual({ ok: true, file: { path: 'README.md', text: '', truncated: false } });
    expect(await worktreeDiff(sb.repo, '--output=x')).toMatchObject({ ok: false, status: 400 });
    expect(await worktreeDiff(sb.repo, 'main', '../x')).toMatchObject({ ok: false, status: 400 });
    expect(await worktreeDiff(sb.repo, 'no-such-branch')).toMatchObject({ ok: false, status: 500 });
  });
});

describe('real bindings', () => {
  it('worktree files and paths, git refs, presets, entity steps', () => {
    const b = realBindings({ id: 'gtai' } as never, { slug: t.slug, worktree: sb.repo });
    expect(b.worktreeFile('docs/design.md')).toBeNull();
    expect(b.worktreeFile('docs')).toMatch(/not a file/);
    expect(b.worktreePath('deleted/later.md')).toBeNull();
    expect(b.gitRef('main')).toBeNull();
    expect(b.gitRef('nope')).toMatch(/no commit/);
    expect(b.simPreset('combat', 'boss-fight')).toBeNull();
    expect(b.simPreset('combat', 'nope')).toMatch(/known:/);
    const pipeline = allCatalogPipelines().find((p) => seededEntities(p.catalogId).length > 0)!;
    const entity = seededEntities(pipeline.catalogId)[0].id;
    expect(b.entityStep(pipeline.catalogId, entity, pipeline.steps[0].label)).toBeNull();
    expect(b.entityStep(pipeline.catalogId, entity, 'No Such Step')).toMatch(/no step/);
    expect(b.entityStep('not-a-catalog', entity, 'x')).toMatch(/not a registered/);
    const inbox = realBindings({ id: 'gtai' } as never, { slug: 'inbox' });
    expect(inbox.worktreeFile('docs/design.md')).toMatch(/no worktree/);
  });
});

describe('routes', () => {
  const ctx = (slug: string, gameId = 'gtai') => ({ params: Promise.resolve({ gameId, slug }) });
  const get = (url: string) => new NextRequest(`http://localhost${url}`);
  const json = async (r: Response) => (await r.json()) as { success: boolean; data?: Record<string, unknown>; error?: string; details?: { refusal?: string } };

  it('file: text, diff, guards; unknown game, game without Studio, bad slug, unknown thread', async () => {
    expect(await json(await fileGET(get(`/x?path=docs/design.md`), ctx(t.slug)))).toMatchObject({ success: true, data: { path: 'docs/design.md', truncated: false } });
    expect((await json(await fileGET(get(`/x?diff=1`), ctx(t.slug)))).data?.text).toContain('+revision 2');
    expect((await fileGET(get(`/x?path=..%2Fx`), ctx(t.slug))).status).toBe(400);
    expect((await fileGET(get(`/x`), ctx(t.slug))).status).toBe(400);
    expect((await fileGET(get(`/x?path=a`), ctx(t.slug, 'nope'))).status).toBe(404);
    expect((await json(await fileGET(get(`/x?path=a`), ctx(t.slug, 'pof')))).error).toMatch(/no Studio/);
    expect((await fileGET(get(`/x?path=a`), ctx('Bad_Slug'))).status).toBe(400);
    expect((await fileGET(get(`/x?path=a`), ctx('no-such-thread'))).status).toBe(404);
  });

  it('board GET and cards POST: applied, refused with the refusal code, non-object body', async () => {
    const post = (b: unknown) => cardsPOST(new NextRequest('http://localhost/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), ctx(t.slug));
    const ok = await json(await post({ view: 'doc', params: { path: 'docs/design.md' } }));
    expect(ok).toMatchObject({ success: true, data: { op: { kind: 'show', line: 'Showing the document docs/design.md.' }, card: { view: 'doc', span: 6 } } });
    const refused = await post({ view: 'doc', params: { path: 'docs/missing.md' } });
    expect(refused.status).toBe(409);
    expect(await json(refused)).toMatchObject({ success: false, details: { refusal: 'unknown-binding' } });
    expect((await post([1, 2])).status).toBe(400);
    const board = await json(await boardGET(get('/x'), ctx(t.slug)));
    expect((board.data?.cards as unknown[]).length).toBe(1);
    expect(await json(await boardGET(get('/x'), ctx('inbox')))).toMatchObject({ success: true, data: { cards: [], ops: [] } });
  });
});
