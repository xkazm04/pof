/**
 * A game's own Floor Plan theme (`readGameTheme`, `GET .../floor/theme`): `pof.theme.json` in the game root parsed as
 * `pof.theme/1`, null when absent, an error (never half a theme) when broken, and `art.dir` confined to the game root.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { readGameTheme, THEME_FILE } from '@/lib/floor/read/theme';
import { rtaiThemeFixture } from '@/lib/floor/fixtures';
import { GET as themeGET } from '@/app/api/games/[gameId]/floor/theme/route';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

let tmp: string;
let root: string;
beforeAll(() => { tmp = makeTempDir('floor-theme-'); });
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }); });
beforeEach(() => {
  root = fs.mkdtempSync(path.join(tmp, 'game-'));
  fs.mkdirSync(path.join(root, 'poof', 'floor-art'), { recursive: true });
});

const theme = () => ({ ...rtaiThemeFixture(), art: { ...rtaiThemeFixture().art!, dir: 'poof/floor-art' } });
const write = (v: unknown) => fs.writeFileSync(path.join(root, THEME_FILE), typeof v === 'string' ? v : JSON.stringify(v));

describe('readGameTheme', () => {
  it('is null with no root or no file', () => {
    expect(readGameTheme(null)).toEqual({ ok: true, data: null });
    expect(readGameTheme(root)).toEqual({ ok: true, data: null });
  });

  it('parses a pof.theme/1 file (a BOM is tolerated)', () => {
    write(`\uFEFF${JSON.stringify(theme())}`);
    const r = readGameTheme(root);
    expect(r.ok && r.data?.art?.dir).toBe('poof/floor-art');
  });

  it('refuses a broken file with its issues', () => {
    write('{ not json');
    const a = readGameTheme(root);
    expect(a.ok).toBe(false);
    write({ ...theme(), tokens: { 'no-such-token': 'red' } });
    const b = readGameTheme(root);
    expect(!b.ok && b.error).toMatch(/unknown token "no-such-token"/);
  });

  it('refuses an art.dir that leaves or is missing from the game root', () => {
    write({ ...theme(), art: { ...theme().art, dir: '../elsewhere' } });
    expect(readGameTheme(root).ok).toBe(false);
    write({ ...theme(), art: { ...theme().art, dir: 'poof/missing' } });
    const r = readGameTheme(root);
    expect(!r.ok && r.error).toMatch(/not in the game folder/);
  });

  it('refuses an art.dir that names a file, with the reason', () => {
    fs.writeFileSync(path.join(root, 'poof', 'art.webp'), 'x');
    write({ ...theme(), art: { ...theme().art, dir: 'poof/art.webp' } });
    const r = readGameTheme(root);
    expect(!r.ok && r.error).toMatch(/is not a folder/);
  });
});

describe('GET /api/games/[gameId]/floor/theme', () => {
  const prev = process.env.POF_GAME_ROOT_GTAI;
  afterAll(() => { if (prev === undefined) delete process.env.POF_GAME_ROOT_GTAI; else process.env.POF_GAME_ROOT_GTAI = prev; });
  const get = async (gameId: string) => {
    const r = await themeGET(new NextRequest(`http://localhost/api/games/${gameId}/floor/theme`), { params: Promise.resolve({ gameId }) });
    return { status: r.status, body: (await r.json()) as { success: boolean; data?: unknown; error?: string } };
  };

  it('answers the theme, null when absent, 500 when broken, 404 for no game', async () => {
    process.env.POF_GAME_ROOT_GTAI = root;
    expect(await get('gtai')).toEqual({ status: 200, body: { success: true, data: null } });
    write(theme());
    const ok = await get('gtai');
    expect(ok.status).toBe(200);
    expect((ok.body.data as { schema: string }).schema).toBe('pof.theme/1');
    write({ schema: 'pof.theme/1' });
    const bad = await get('gtai');
    expect(bad.status).toBe(500);
    expect(bad.body.error).toMatch(/pof\.theme\/1/);
    expect((await get('no-such-game-xyz')).status).toBe(404);
  });
});
