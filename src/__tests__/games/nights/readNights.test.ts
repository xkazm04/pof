import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getGame } from '@/lib/games/registry';
import { nightsConfigFor } from '@/lib/games/nights/nightsConfig';
import { listNights } from '@/lib/games/nights/readNights';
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
