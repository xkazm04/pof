import { ENGINE_GAME_FORMAT, type EngineGame, type SaveDoc, type SaveSlot } from '@pof-std/contracts';
import { makeSave } from '../src/index.ts';

export function game(overrides: Partial<EngineGame> = {}): EngineGame {
  return {
    format: ENGINE_GAME_FORMAT,
    id: 'sample-game',
    title: 'Sample',
    version: '0.1.0',
    data: ['data/hello.json'],
    saves: { stores: ['local', 'host', 'file'] },
    ai: {
      capabilities: [
        { id: 'narrator', kind: 'text', modes: ['player'], fallback: 'authored', purpose: 'Flavour lines', maxOutputTokens: 200 },
        { id: 'silent', kind: 'text', modes: ['none'], fallback: 'authored', purpose: 'Authored only' },
      ],
    },
    playerProviders: { narrator: ['bridge', 'key'] },
    ...overrides,
  };
}

export function save(slot: SaveSlot = 'manual-1', v = 1, payload: unknown = { gold: 12, party: ['a', 'b'] }, gameId = 'sample-game'): SaveDoc {
  return makeSave({ gameId, gameRev: '0.1.0', slot, v, playMs: 1234, payload, at: '2026-12-18T10:00:00.000Z' });
}
