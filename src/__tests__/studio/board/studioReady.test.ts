import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ThreadRow } from '@/lib/studio/threadStore';

const threads = vi.hoisted(() => new Map<string, ThreadRow>());
vi.mock('@/lib/studio/threadStore', () => ({
  getThreadRow: (g: string, s: string) => threads.get(`${g}/${s}`),
  ensureInboxThread: () => { throw new Error('not in this suite'); },
}));
vi.mock('@/lib/studio/board/bindings', () => ({ GIT_TIMEOUT_MS: 10_000, realBindings: () => { throw new Error('unused'); } }));

import { getGame } from '@/lib/games/registry';
import { listNights, readNightPage, resolveNightMedia } from '@/lib/games/nights/readNights';
import { writeNightVerdicts } from '@/lib/games/nights/writeNightVerdicts';
import { readBoard } from '@/lib/studio/boardStore';
import { fileStudioReady, READY_TITLE } from '@/lib/studio/studioReady';
import { makeNightsFixture, type NightsFixture } from '@/__tests__/games/nights/nightsFixture';
import { insertThread, makeGitSandbox, PNG, uniqueSlug, type GitSandbox } from '@/__tests__/studio/board/studioFixture';

const gtai = getGame('gtai');
let sb: GitSandbox;
let nights: NightsFixture;
let t: ThreadRow;
let env: Record<string, string>;
let pageDir: string;

const track = (row: ThreadRow) => { threads.set(`${row.gameId}/${row.slug}`, row); return row; };
const ready = (over: Record<string, unknown> = {}) => fileStudioReady(gtai, t.slug, {
  verdict: 'the boss intro reads', got: ['a walk-in with a beat'], weak: ['the camera clips'],
  calls: [{ question: 'Keep the walk-in?', recommendation: 'Keep.' }], media: ['shots/a.png', 'docs/design.md'], ...over,
}, { env });

beforeEach(() => {
  const slug = uniqueSlug('r');
  sb = makeGitSandbox(slug, 3);
  fs.mkdirSync(path.join(sb.repo, 'shots'));
  fs.writeFileSync(path.join(sb.repo, 'shots', 'a.png'), PNG);
  nights = makeNightsFixture();
  env = { ...nights.env, POF_GAME_STUDIO_PAGE_GTAI: path.join(sb.base, 'gtai-studio') };
  pageDir = path.join(sb.base, 'gtai-studio', 'page-draft');
  t = track(insertThread({ slug, title: 'Boss intro', worktree: sb.repo, branch: `studio/${slug}` }));
});
afterEach(() => { sb.cleanup(); nights.cleanup(); });

describe('fileStudioReady', () => {
  it('creates the Studio page, which the Night room lists first and reads back as night studio', async () => {
    const r = await ready();
    expect(r).toMatchObject({ ok: true, lane: { id: t.slug, name: 'Boss intro', commits: 3 }, op: { ok: true, op: { kind: 'ready' } } });
    const doc = JSON.parse(fs.readFileSync(path.join(pageDir, 'lanes.json'), 'utf8')) as Record<string, unknown>;
    expect(doc).toMatchObject({ schema: 'gtai.night-page/1', night: 'studio', title: READY_TITLE });
    expect(fs.readdirSync(path.join(pageDir, 'v')).sort()).toEqual([`${t.slug}-1.png`, `${t.slug}-2.md`]);

    const page = readNightPage(gtai, 'studio', { env });
    expect(page).toMatchObject({ night: 'studio', title: READY_TITLE, problems: [] });
    expect(page?.lanes).toEqual([expect.objectContaining({
      id: t.slug, name: 'Boss intro', commits: 3, verdict: 'the boss intro reads', got: ['a walk-in with a beat'], weak: ['the camera clips'],
      calls: [{ key: `${t.slug}#0`, question: 'Keep the walk-in?', recommendation: 'Keep.' }],
    })]);
    expect(page?.lanes[0].media.map((m) => [m.kind, m.caption, Boolean(m.url)])).toEqual([['image', 'shots/a.png', true], ['text', 'docs/design.md', true]]);
    expect(resolveNightMedia(gtai, 'studio', t.slug, 0, { env })).toMatchObject({ ok: true, file: path.join(pageDir, 'v', `${t.slug}-1.png`) });

    const list = listNights(gtai, { env });
    expect(list.nights.map((n) => n.night)).toEqual(['studio', 'n12', 'n7', 'n3']);
    expect(list.nights[0]).toMatchObject({ root: 'gtai-studio', hasPage: true, lanes: 1, calls: 1, openCalls: 1 });
    expect(readBoard('gtai', t.slug).ops[0]).toMatchObject({ kind: 'ready', line: 'Filed "Boss intro" on the Studio page for review.' });
  });

  it('merges: other lanes and unknown keys stay, a re-ready replaces its own lane and copies, verdicts stay untouched', async () => {
    fs.mkdirSync(pageDir, { recursive: true });
    fs.writeFileSync(path.join(pageDir, 'lanes.json'), JSON.stringify({ schema: 'gtai.night-page/1', night: 'studio', title: 'Mine', lede: 'kept', lanes: [{ id: 'other', name: 'Other', verdict: 'x', got: [], weak: [], calls: [['Q?', 'A']], media: [] }] }));
    await ready();
    const v = await writeNightVerdicts(gtai, 'studio', [{ key: `${t.slug}#0`, choice: 'yes' }], new Date(), { env });
    expect(v.ok).toBe(true);
    const verdicts = fs.readFileSync(path.join(pageDir, 'verdicts.json'), 'utf8');

    const again = await ready({ verdict: 'second pass', calls: [], media: ['shots/a.png'] });
    expect(again.ok).toBe(true);
    const page = readNightPage(gtai, 'studio', { env });
    expect(page).toMatchObject({ title: 'Mine', lede: 'kept' });
    expect(page?.lanes.map((l) => [l.id, l.verdict])).toEqual([['other', 'x'], [t.slug, 'second pass']]);
    expect(fs.readdirSync(path.join(pageDir, 'v'))).toEqual([`${t.slug}-1.png`]);
    expect(fs.readFileSync(path.join(pageDir, 'verdicts.json'), 'utf8')).toBe(verdicts);
  });

  it('a refile whose copy fails leaves the page as it was, pictures included', async () => {
    expect((await ready()).ok).toBe(true);
    const files = () => fs.readdirSync(path.join(pageDir, 'v')).sort();
    const page = fs.readFileSync(path.join(pageDir, 'lanes.json'), 'utf8');
    const real = fs.copyFileSync;
    let copies = 0;
    const copy = vi.spyOn(fs, 'copyFileSync').mockImplementation((...a) => {
      if (++copies === 2) throw new Error('ENOSPC: no space left on device');
      real(...a);
    });
    const r = await ready({ verdict: 'second look' });
    copy.mockRestore();
    expect(r).toMatchObject({ ok: false, status: 500, reason: expect.stringContaining('ENOSPC') });
    expect(fs.readFileSync(path.join(pageDir, 'lanes.json'), 'utf8')).toBe(page);
    expect(files()).toEqual([`${t.slug}-1.png`, `${t.slug}-2.md`]);
  });

  it('refuses bad bodies, media outside the worktree, a thread with no turn running, and an unreadable page', async () => {
    expect(await ready({ verdict: ' ' })).toMatchObject({ ok: false, status: 400 });
    expect(await ready({ got: Array.from({ length: 13 }, () => 'x') })).toMatchObject({ ok: false, status: 400 });
    expect(await ready({ calls: Array.from({ length: 9 }, () => ({ question: 'q', recommendation: '' })) })).toMatchObject({ ok: false, status: 400 });
    expect(await ready({ media: ['../escape.png'] })).toMatchObject({ ok: false, status: 400 });
    expect(await ready({ media: ['README.md', 'docs'] })).toMatchObject({ ok: false, status: 400 });
    t = track({ ...t, state: 'idle' });
    expect(await ready()).toMatchObject({ ok: false, status: 409, refusal: 'thread-not-running' });
    expect(fs.existsSync(pageDir)).toBe(false);
    t = track({ ...t, state: 'running' });
    fs.mkdirSync(pageDir, { recursive: true });
    fs.writeFileSync(path.join(pageDir, 'lanes.json'), '{ not json');
    expect(await ready()).toMatchObject({ ok: false, status: 409 });
    expect(fs.readFileSync(path.join(pageDir, 'lanes.json'), 'utf8')).toBe('{ not json');
  });
});
