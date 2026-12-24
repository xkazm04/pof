/** `/api/copies`: readable and restorable with a damaged database, and a restore only from the page on this computer. */
import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const DB = vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  const file = `${dir}/pof-vitest/copies-routes-${process.pid}-${Date.now()}/pof.db`;
  process.env.POF_DB_PATH = file;
  delete process.env.POF_OPERATOR_TOKEN;
  return file;
});

import fs from 'node:fs';
import path from 'node:path';
import { GET, POST } from '@/app/api/copies/route';
import { DELETE, GET as GATE, POST as RESTORE } from '@/app/api/copies/restore/route';
import { PEER_HEADER } from '@/lib/devices/peer';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import { corruptPages, write } from '../lib/copies/fixture';

const PAGE = { host: 'localhost:3000', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', [PEER_HEADER]: 'here' };
const req = (method: string, headers: Record<string, string>, body?: unknown) =>
  new NextRequest('http://localhost:3000/api/copies', { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
const read = async (r: Response) => (await r.json()) as { data: Record<string, never>; error?: string };

describe('the copies routes', () => {
  it('copy, then read and ask for a restore while the database is damaged', async () => {
    fs.mkdirSync(path.dirname(DB), { recursive: true });
    write(DB, 'kept', 50);
    expect((await read(await POST(req('POST', PAGE)))).data).toMatchObject({ made: true });
    corruptPages(DB);
    const status = (await read(await GET(req('GET', PAGE)))).data as unknown as { database: { state: string }; here: boolean; lastGood: { name: string } };
    expect(status).toMatchObject({ database: { state: 'damaged' }, here: true });
    const name = status.lastGood.name;

    const token = ((await read(await GATE(req('GET', PAGE)))).data as unknown as { token: string }).token;
    const gated = { ...PAGE, [STATUS_GATE_HEADER]: token };
    for (const headers of [PAGE, { ...gated, [PEER_HEADER]: 'away' }, { host: 'localhost:3000', [PEER_HEADER]: 'here', [STATUS_GATE_HEADER]: token }]) {
      expect((await RESTORE(req('POST', headers, { name }))).status).toBe(403);
      expect((await DELETE(req('DELETE', headers))).status).toBe(403);
    }
    expect((await GATE(req('GET', { ...PAGE, [PEER_HEADER]: 'away' }))).status).toBe(403);
    expect((await RESTORE(req('POST', gated, { name }))).status).toBe(200);
    expect((await read(await GET(req('GET', PAGE)))).data).toMatchObject({ pending: { name } });
    expect((await DELETE(req('DELETE', gated))).status).toBe(200);
  });
});
