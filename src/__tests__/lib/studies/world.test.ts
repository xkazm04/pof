import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { beforeAll, expect, it } from 'vitest';
import { GET } from '@/app/api/games/[gameId]/study/[study]/route';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { setRecords } from '@/lib/game-status/records';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { STUDIES, studyOf, studyRoom } from '@/lib/studies/list';
import { studyWorld } from '@/lib/studies/read';

const gameId = 'studies-fixture';
beforeAll(() => {
  const root = path.join(path.dirname(process.env.POF_DB_PATH!), gameId);
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: gameId, title: 'Studied', engine: { kind: 'other', name: 'Bevy' } }));
  expect(registerGame(root).ok).toBe(true);
  const written = setRecords(gameId, { collection: 'swords', label: 'Swords', records: [
    { id: 'gull', name: 'Gull', summary: 'Light.', data: { damage: 4, cost: { gold: 10 } }, links: [{ collection: 'swords', id: 'gone', why: 'made like it' }] },
    { id: 'heron', name: 'Heron' },
  ] }, { db: getStatusDb() });
  expect(written.ok).toBe(true);
});

it('gives a study the records whole, the net with addresses, and the history', () => {
  const read = studyWorld(gameId, { now: new Date('2026-12-29T08:00:00Z') });
  if (!read.ok) throw new Error(read.error.error);
  const w = read.data;
  expect(w).toMatchObject({ game: gameId, title: 'Studied', now: '2026-12-29T08:00:00.000Z', collections: [{ id: 'swords', label: 'Swords' }] });
  expect(w.records.map((r) => r.name)).toEqual(['Gull', 'Heron']);
  expect(w.records[0]).toMatchObject({ id: 'gull', node: 'record:swords/gull', collection: 'swords', summary: 'Light.', data: { damage: 4, cost: { gold: 10 } }, tags: [], parts: {} });
  expect(w.records[0].href).toContain('swords');
  expect(w.lost).toEqual([{ from: 'record:swords/gull', to: 'record:swords/gone', why: 'made like it' }]);
  expect(w.history[0]).toMatchObject({ kind: 'records-set', what: expect.stringContaining('Swords') });
});

it('answers each study and refuses one that is not there', async () => {
  const get = (study: string) => GET(new NextRequest(`http://localhost:3000/api/games/${gameId}/study/${study}`), { params: Promise.resolve({ gameId, study }) });
  for (const s of STUDIES) {
    expect((await get(s.id)).status).toBe(200);
    expect(studyOf(studyRoom(s.id))).toBe(s.id);
  }
  expect((await get('nothing')).status).toBe(404);
});
