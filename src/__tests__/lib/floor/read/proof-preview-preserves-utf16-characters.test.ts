import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/games/[gameId]/floor/proof/route';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { HEAD_BYTES, TAIL_BYTES, WHOLE_BYTES } from '@/lib/floor/read/proof/text';
import { setRecords } from '@/lib/game-status/records';

afterEach(() => vi.unstubAllEnvs());

it.each(['UTF-16LE', 'UTF-16BE'])('shows a long %s proof log without breaking characters at the cut', async (encoding) => {
  const gameId = 'gtai';
  const root = makeTempDir('proof-log-');
  const file = 'build.log';
  vi.stubEnv('POF_GAME_ROOT_GTAI', root);

  const start = 'Build started\r\n';
  const end = '\r\nBuild passed\r\n';
  const emoji = '\u{1F680}';
  // Put the first half of a UTF-16 surrogate pair at the end of the head read.
  const padding = 'a'.repeat(HEAD_BYTES / 2 - start.length - 2);
  // Put the second half of another pair at the start of the tail read.
  const tailPadding = 'c'.repeat(TAIL_BYTES / 2 - end.length - 1);
  const log = start + padding + emoji + 'b'.repeat(WHOLE_BYTES / 2) + emoji + tailPadding + end;
  const bytes = Buffer.from('\uFEFF' + log, 'utf16le');
  fs.writeFileSync(path.join(root, file), encoding === 'UTF-16BE' ? bytes.swap16() : bytes);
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
