import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { combatLabGameId } from '@/lib/games/combatLab/combatLabGame';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const ENV = ['POF_GAME_ROOT_GTAI', 'POF_GAME_ROOT_RTAI', 'POF_GAME_ROOT_CASTRA_CLAUSA', 'POF_GAME_ROOT_POF'] as const;
const prev = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
let base = '';

beforeEach(() => {
  base = makeTempDir('pof-combat-game-');
  for (const d of ['gtai', 'castra']) fs.mkdirSync(path.join(base, d));
  process.env.POF_GAME_ROOT_GTAI = path.join(base, 'gtai');
  process.env.POF_GAME_ROOT_POF = path.join(base, 'castra');
});
afterEach(() => {
  fs.rmSync(base, { recursive: true, force: true });
  for (const k of ENV) { if (prev[k] === undefined) delete process.env[k]; else process.env[k] = prev[k]; }
});

describe('combatLabGameId', () => {
  it('a built-in game with a lab reads its own; one without reads none', () => {
    expect(combatLabGameId('gtai')).toBe('gtai');
    expect(combatLabGameId('pof')).toBeNull();
  });

  it('a registered game in the same folder as a built-in game reads that lab (the roots decide)', () => {
    process.env.POF_GAME_ROOT_RTAI = path.join(base, 'gtai', '.');
    expect(combatLabGameId('rtai')).toBe('gtai');
  });

  it('a game in a folder of its own has no lab, even when a lab-less built-in game shares it', () => {
    process.env.POF_GAME_ROOT_CASTRA_CLAUSA = path.join(base, 'castra');
    expect(combatLabGameId('castra-clausa')).toBeNull();
  });
});
