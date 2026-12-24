import { describe, it, expect, vi, afterAll } from 'vitest';

vi.hoisted(() => {
  const started = Date.now(); // process ids are reused: a pid alone can open an older run's files
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-vitest/audio-asset-route-${process.pid}-${started}/pof.db`;
});

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { AUDIO_DIR } from '@/lib/audio-dir';
import { GET } from '@/app/api/audio-asset/route';

const SET = `set-${process.pid}`;
mkdirSync(join(AUDIO_DIR, SET), { recursive: true });
writeFileSync(join(AUDIO_DIR, SET, 'a.mp3'), Buffer.from([1, 2, 3]));
afterAll(() => rmSync(join(AUDIO_DIR, SET), { recursive: true, force: true }));

const get = (relPath: string) => GET(new NextRequest(`http://localhost/api/audio-asset?relPath=${encodeURIComponent(relPath)}`));

describe('GET /api/audio-asset', () => {
  it('answers 404 for a folder instead of throwing', async () => {
    expect((await get(SET)).status).toBe(404);
  });
  it('serves a clip as audio and tells the browser not to guess', async () => {
    const res = await get(`${SET}/a.mp3`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
  it('still refuses a path outside the audio folder', async () => {
    expect((await get('../pof.db')).status).toBe(400);
  });
});
