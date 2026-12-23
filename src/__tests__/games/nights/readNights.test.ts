import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getGame } from '@/lib/games/registry';
import { isNightId, nightRootFor, nightsConfigFor, studioNightRoot } from '@/lib/games/nights/nightsConfig';
import { listNights, readNightPage, resolveNightMedia } from '@/lib/games/nights/readNights';
import { makeNightsFixture, type NightsFixture } from '@/__tests__/games/nights/nightsFixture';

const NOW = new Date('2026-12-13T08:00:00.000Z');
const gtai = getGame('gtai');
let fx: NightsFixture;
let deps: { env: Record<string, string>; now: () => Date };

beforeEach(() => { fx = makeNightsFixture(); deps = { env: fx.env, now: () => NOW }; });
afterEach(() => fx.cleanup());

const verdictsFile = (night: string) => path.join(fx.page(night), 'verdicts.json');

describe('nightsConfigFor', () => {
  it('discovers roots from the glob, newest night first, ignoring folders the * does not match as a number', () => {
    const cfg = nightsConfigFor(gtai, { env: fx.env });
    expect(cfg?.ok && cfg.roots.map((r) => r.night)).toEqual(['n12', 'n7', 'n3']);
  });

  it('takes each root\'s page from the first of page/, page-draft/ holding a lanes.json (n40 wrote page/)', () => {
    fs.mkdirSync(path.join(fx.base, 'gtai-n13', 'page'), { recursive: true });
    fs.writeFileSync(path.join(fx.base, 'gtai-n13', 'page', 'lanes.json'), '{}');
    fs.mkdirSync(path.join(fx.base, 'gtai-n14', 'prev'), { recursive: true });
    const cfg = nightsConfigFor(gtai, { env: fx.env });
    const pageOf = (n: string) => (cfg?.ok ? cfg.roots.find((r) => r.night === n)?.pageDir : undefined);
    expect(pageOf('n13')).toBe(path.join(fx.base, 'gtai-n13', 'page'));
    expect(pageOf('n12')).toBe(fx.page('n12'));
    expect(pageOf('n14')).toBe(path.join(fx.base, 'gtai-n14', 'page'));
  });

  it('resolves the manifest glob against the repo root, and refuses a glob with two stars or none', () => {
    const repoRoot = path.join(fx.base, 'pof');
    const cfg = nightsConfigFor(gtai, { env: {}, repoRoot });
    expect(cfg?.ok && cfg.roots[0].root).toBe(path.join(fx.base, 'gtai-n12'));
    expect(nightsConfigFor(gtai, { env: { POF_GAME_NIGHTS_GTAI: path.join(fx.base, 'g*-n*') } })).toMatchObject({ ok: false });
    expect(nightsConfigFor(gtai, { env: { POF_GAME_NIGHTS_GTAI: path.join(fx.base, 'gtai-n7') } })).toMatchObject({ ok: false });
    expect(nightsConfigFor(getGame('pof'), { env: {} })).toBeNull();
  });
});

describe('listNights', () => {
  it('summarises every root: page or not, lanes, calls, open calls', () => {
    const list = listNights(gtai, deps);
    expect(list).toMatchObject({ gameId: 'gtai', configured: true, readAt: NOW.toISOString() });
    const [n12, n7, n3] = list.nights;
    expect(n7).toMatchObject({ night: 'n7', root: 'gtai-n7', hasPage: true, lanes: 2, calls: 4, openCalls: 4 });
    expect(n7.at).toMatch(/^\d{4}-/);
    expect(n12).toMatchObject({ hasPage: true, lanes: 2 });
    expect(n3).toEqual({ night: 'n3', root: 'gtai-n3', hasPage: false, lanes: 0, calls: 0, openCalls: 0 });
  });

  it('a game without nights, or a glob whose folder is gone, is configured:false with the reason', () => {
    expect(listNights(getGame('pof'), deps)).toMatchObject({ configured: false, nights: [], reason: expect.stringContaining('declares no night roots') });
    const gone = listNights(gtai, { env: { POF_GAME_NIGHTS_GTAI: path.join(fx.base, 'nope', 'gtai-n*') } });
    expect(gone).toMatchObject({ configured: false, reason: expect.stringContaining('not on disk') });
  });
});

describe('the Studio page (night studio)', () => {
  const studioPage = () => path.join(fx.env.POF_GAME_STUDIO_PAGE_GTAI, 'page-draft');
  const writeStudio = (doc: unknown) => {
    fs.mkdirSync(studioPage(), { recursive: true });
    fs.writeFileSync(path.join(studioPage(), 'lanes.json'), JSON.stringify(doc));
  };

  it('is an accepted id that resolves to GameDef.studio.pageRoot (env override), page folder page-draft', () => {
    expect(isNightId('studio')).toBe(true);
    expect(isNightId('n39')).toBe(true);
    expect(isNightId('studios')).toBe(false);
    expect(nightRootFor(gtai, 'studio', { env: fx.env })).toMatchObject({ night: 'studio', root: fx.env.POF_GAME_STUDIO_PAGE_GTAI, pageDir: studioPage() });
    expect(studioNightRoot(gtai, { env: {}, repoRoot: path.join(fx.base, 'pof') })?.root).toBe(path.join(fx.base, 'gtai-studio'));
    expect(nightRootFor(getGame('pof'), 'studio', { env: {} })).toBeUndefined();
  });

  it('is listed first only once its lanes.json exists, also when the numbered nights are not configured', () => {
    expect(listNights(gtai, deps).nights.map((n) => n.night)).toEqual(['n12', 'n7', 'n3']);
    writeStudio({ schema: 'gtai.night-page/1', night: 'studio', title: 'Studio: ready for review', lanes: [{ id: 'boss-intro', name: 'Boss intro', verdict: 'v', got: [], weak: [], calls: [['Q?', 'A']], media: [] }] });
    expect(listNights(gtai, deps).nights.map((n) => n.night)).toEqual(['studio', 'n12', 'n7', 'n3']);
    const gone = listNights(gtai, { ...deps, env: { ...fx.env, POF_GAME_NIGHTS_GTAI: path.join(fx.base, 'nope', 'gtai-n*') } });
    expect(gone).toMatchObject({ configured: true, nights: [{ night: 'studio', hasPage: true, lanes: 1, openCalls: 1 }] });
    expect(readNightPage(gtai, 'studio', deps)).toMatchObject({ night: 'studio', title: 'Studio: ready for review', problems: [] });
  });
});

describe('readNightPage', () => {
  it('maps lanes.json to the wire: keys, empty recommendations, named problems', () => {
    const p = readNightPage(gtai, 'n7', deps);
    expect(p).toMatchObject({ gameId: 'gtai', night: 'n7', title: 'Night n7: 2 lanes', lede: '2 lanes, 9 commits.' });
    expect(p?.howToPlay).toEqual(['# The arena', '& godot.exe --path x']);
    expect(p?.sharedCalls).toEqual([{ key: 'shared#0', question: 'Merge the night?', recommendation: 'Yes, all of it.' }]);
    const alpha = p?.lanes[0];
    expect(alpha).toMatchObject({ id: 'alpha', name: 'Alpha', commits: 7, verdict: 'the boss reads', got: ['a parry throws him'] });
    expect(alpha?.calls).toEqual([
      { key: 'alpha#0', question: 'Keep the crown gag?', recommendation: 'Keep.' },
      { key: 'alpha#1', question: 'How far is he thrown?', recommendation: '' },
    ]);
    expect(p?.lanes[1].calls.map((c) => c.key)).toEqual(['beta#1']);
    expect(p?.problems).toEqual(expect.arrayContaining(['alpha: no takes ranked', 'call beta#0 has no question']));
    expect(p?.verdicts).toBeUndefined();
  });

  it('serves the v/ copy first, falls back to src, and names why the rest are unservable', () => {
    const [m1, m2, m3] = readNightPage(gtai, 'n7', deps)?.lanes[0].media ?? [];
    expect(m1).toEqual({ kind: 'image', name: 'gone.png', url: '/api/games/gtai/nights/n7/media?lane=alpha&n=0', caption: 'before | after' });
    expect(m2).toMatchObject({ kind: 'video', name: 'clip.mp4', url: '/api/games/gtai/nights/n7/media?lane=alpha&n=1' });
    expect(m3).toMatchObject({ kind: 'text', unservable: expect.stringContaining('file not found') });
    expect(m3.url).toBeUndefined();
    expect(readNightPage(gtai, 'n7', deps)?.lanes[1].media[0]).toMatchObject({ unservable: expect.stringContaining('not an absolute path') });
    const one = resolveNightMedia(gtai, 'n7', 'alpha', 0, { env: fx.env });
    expect(one).toEqual({ ok: true, file: path.join(fx.page('n7'), 'v', 'alpha-1.jpg'), mime: 'image/jpeg' });
    expect(resolveNightMedia(gtai, 'n7', 'alpha', 1, { env: fx.env })).toMatchObject({ ok: true, mime: 'video/mp4' });
  });

  it('refuses a path-like night or lane, an unlisted index and an unservable entry', () => {
    expect(resolveNightMedia(gtai, '../n7', 'alpha', 0, { env: fx.env })).toMatchObject({ ok: false, status: 400 });
    expect(resolveNightMedia(gtai, 'n7', '../x', 0, { env: fx.env })).toMatchObject({ ok: false, status: 400 });
    expect(resolveNightMedia(gtai, 'n7', 'alpha', -1, { env: fx.env })).toMatchObject({ ok: false, status: 400 });
    expect(resolveNightMedia(gtai, 'n7', 'alpha', 9, { env: fx.env })).toMatchObject({ ok: false, status: 404 });
    expect(resolveNightMedia(gtai, 'n7', 'alpha', 2, { env: fx.env })).toMatchObject({ ok: false, status: 404 });
    expect(resolveNightMedia(gtai, 'n99', 'alpha', 0, { env: fx.env })).toMatchObject({ ok: false, status: 404 });
  });

  it('a wrong schema is a problem, not a crash; a root without a page says so; an unknown night is null', () => {
    const bad = readNightPage(gtai, 'n12', deps);
    expect(bad?.problems[0]).toContain('schema is "gtai.night-page/0"');
    expect(bad?.lanes).toHaveLength(2);
    const none = readNightPage(gtai, 'n3', deps);
    expect(none).toMatchObject({ lanes: [], sharedCalls: [], problems: [expect.stringContaining('no page')] });
    expect(readNightPage(gtai, 'n99', deps)).toBeNull();
    expect(readNightPage(gtai, 'n7/..', deps)).toBeNull();
  });
});

describe('listNights when a file can not be read', () => {
  it('names a damaged lanes.json or verdicts.json, and stays quiet about a night that has no page', () => {
    fs.mkdirSync(fx.page('n3'), { recursive: true });
    fs.writeFileSync(path.join(fx.page('n3'), 'lanes.json'), '{ nope');
    fs.writeFileSync(verdictsFile('n7'), '{ nope');
    const by = Object.fromEntries(listNights(gtai, deps).nights.map((n) => [n.night, n]));
    expect(by.n3).toMatchObject({ hasPage: false, problem: expect.stringContaining('lanes.json is unreadable') });
    expect(by.n7).toMatchObject({ hasPage: true, problem: expect.stringContaining('verdicts.json is unreadable') });
    expect(by.n12.problem).toBeUndefined();
    fs.rmSync(fx.page('n3'), { recursive: true });
    expect(listNights(gtai, deps).nights.find((n) => n.night === 'n3')?.problem).toBeUndefined();
  });
});
