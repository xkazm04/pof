import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { expect, it } from 'vitest';
import { GET } from '@/app/api/games/[gameId]/floor/proof/route';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { HEAD_BYTES, TAIL_BYTES, WHOLE_BYTES } from '@/lib/floor/read/proof/text';
import { setRecords } from '@/lib/game-status/records';
import { registerGame } from '@/lib/games/registered/registeredGames';

it('shows a long PowerShell proof log without introducing broken characters at the cut', async () => {
  const gameId = 'proof-log-game';
  const root = makeTempDir('proof-log-');
  const file = 'build.log';
  fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({
    format: 'pof.game/1', id: gameId, title: 'Proof Log Game', engine: { kind: 'unity' },
  }));
  expect(registerGame(root)).toMatchObject({ ok: true });

  const start = 'Build started\r\n';
  const end = '\r\nBuild passed\r\n';
  const emoji = '\u{1F680}';
  // Put the first half of a UTF-16 surrogate pair at the end of the head read.
  const padding = 'a'.repeat(HEAD_BYTES / 2 - start.length - 2);
  // Put the second half of another pair at the start of the tail read.
  const tailPadding = 'c'.repeat(TAIL_BYTES / 2 - end.length - 1);
  const log = start + padding + emoji + 'b'.repeat(WHOLE_BYTES / 2) + emoji + tailPadding + end;
  fs.writeFileSync(path.join(root, file), Buffer.from('\uFEFF' + log, 'utf16le'));
  expect(setRecords(gameId, {
    collection: 'builds', label: 'Builds', by: 'agent',
    records: [{ id: 'nightly', name: 'Nightly', files: [file] }],
  })).toMatchObject({ ok: true });

  const response = await GET(
    new NextRequest(`http://localhost/api/games/${gameId}/floor/proof?path=${file}`),
    { params: Promise.resolve({ gameId }) },
  );
  expect(response.status).toBe(200);
  const text = await response.text();
  expect(text).toContain(start.trim());
  expect(text).toContain(end.trim());
  expect(text.indexOf('\uFFFD'), 'replacement character position in the served log').toBe(-1);
});
