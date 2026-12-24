/** What /voice and /art are given: the id a room is kept under, the way back, the game's theme, or the reason there is no room. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { openWorkroom } from '@/lib/workroom/openWorkroom';
import StoryPage from '@/app/story/page';
import { GET as readCampaign } from '@/app/api/games/[gameId]/story/route';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const ID = 'workroom-game', ENV = 'POF_GAME_ROOT_GTAI', GAMES = 'POF_GAMES_ROOT';
const was: Record<string, string | undefined> = { [ENV]: process.env[ENV], [GAMES]: process.env[GAMES] };
let base = '', root = '';

beforeAll(() => {
  base = makeTempDir('pof-workroom-');
  root = path.join(base, 'rtai');
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: ID, title: 'Workroom Game', engine: { kind: 'godot', version: '4.7.2' }, framework: 'godot-action' }));
  const reg = registerGame(root);
  expect(reg.ok ? '' : reg.error).toBe('');
});
const env = (key: string, value: string | undefined) => { if (value === undefined) delete process.env[key]; else process.env[key] = value; };
beforeEach(() => { env(ENV, root); env(GAMES, was[GAMES]); });
afterAll(() => {
  fs.rmSync(base, { recursive: true, force: true });
  for (const key of [ENV, GAMES]) env(key, was[key]);
});

describe('openWorkroom', () => {
  it('a registered game bound to the folder of a built-in one opens the rooms kept under that id, under its own name', () => {
    expect(openWorkroom('voice', { g: ID, from: 'quests' })).toMatchObject({ dataId: 'gtai', reason: null, frame: { gameId: ID, title: 'Workroom Game', from: { layer: 'room', room: 'quests' } } });
    expect(openWorkroom('art', { g: ID }).dataId).toBe('gtai');
  });

  it('its story map is the campaign of that id, with the way back to the room it was opened from', async () => {
    const page = await StoryPage({ searchParams: Promise.resolve({ g: ID, from: 'acts' }) });
    const html = JSON.stringify(page);
    expect(html).toContain(`"campaign":"${ID}"`);
    expect(html).toContain(`"href":"/?g=${ID}&at=acts"`);
    const read = async (gameId: string) => (await readCampaign({} as never, { params: Promise.resolve({ gameId }) })).status;
    expect([await read(ID), await read('pof')]).toEqual([200, 404]);
  });

  it('needs no setting when the game sits beside Poof under its new name', () => {
    env(ENV, undefined);
    env(GAMES, path.join(base, 'pof'));
    expect(openWorkroom('voice', { g: ID })).toMatchObject({ dataId: 'gtai', reason: null });
  });

  it('in a folder of its own it has neither, and is told so', () => {
    process.env[ENV] = os.tmpdir();
    const r = openWorkroom('art', { g: ID });
    expect(r.dataId).toBeNull();
    expect(r.reason).toMatch(/^Workroom Game has no art rounds in Poof/);
  });

  it('carries the game\'s own theme; a broken one is left out and the page still opens', () => {
    expect(openWorkroom('voice', { g: ID }).frame.theme).toBeNull();
    const file = path.join(root, 'pof.theme.json');
    fs.writeFileSync(file, JSON.stringify({ schema: 'pof.theme/1', extends: 'universal', tokens: { ink: 'rebeccapurple' } }));
    expect(openWorkroom('voice', { g: ID }).frame.theme).toEqual({ '--ink': 'rebeccapurple' });
    fs.writeFileSync(file, 'not json');
    expect(openWorkroom('voice', { g: ID })).toMatchObject({ dataId: 'gtai', frame: { theme: null } });
  });
});
