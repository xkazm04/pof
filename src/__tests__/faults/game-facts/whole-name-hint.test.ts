import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/games/[gameId]/net/affects/route';
import { POST } from '@/app/api/games/[gameId]/status/write/route';
import { registerGame } from '@/lib/games/registered/registeredGames';

it('only reports hints for the whole Hindi name, including its word boundaries', async () => {
  const gameId = 'whole-name-hint';
  const context = { params: Promise.resolve({ gameId }) };
  const root = path.join(path.dirname(process.env.POF_DB_PATH!), gameId);
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({
    format: 'pof.game/1', id: gameId, title: 'Hindi game net', engine: { kind: 'other', name: 'Bevy' },
  }));
  expect(registerGame(root).ok).toBe(true);

  const base = 'http://localhost/api/games/' + gameId;
  // सरकार (government) is a whole word in the treaty, but only a prefix of सरकारी (governmental) in the notice.
  const write = await POST(new NextRequest(base + '/status/write', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      op: 'setRecords', collection: 'notes', label: 'Notes',
      records: [
        { id: 'government', name: 'सरकार' },
        { id: 'treaty', name: 'संधि', summary: 'नई सरकार ने संधि की।' },
        { id: 'notice', name: 'सूचना', summary: 'एक सरकारी सूचना आई।' },
      ],
    }),
  }), context);
  expect(write.status).toBe(200);

  const response = await GET(new NextRequest(base + '/net/affects?of=notes/government'), context);
  expect(response.status).toBe(200);
  const { data } = await response.json();
  const affected = data.affected.map(({ node }: { node: string }) => node);
  expect(affected).toContain('record:notes/treaty');
  expect(affected).not.toContain('record:notes/notice');
});
