/**
 * The motion check tells the model every file is image/png, but it sent whatever the paths named: a
 * settings file or a key left the machine as a "frame". verify/visual already refuses that.
 */
import { describe, it, expect, vi, afterAll } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';

const critique = vi.hoisted(() => vi.fn(async () => ({ gated: true, tier1: {}, tier2: {} })));
vi.mock('@/lib/anim-critique/critique', () => ({ critiqueAnimation: critique }));

import { POST } from '@/app/api/verify/animation/route';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const dir = mkdtempSync(join(tmpdir(), 'pof-anim-png-'));
writeFileSync(join(dir, 'frame_00.png'), PNG);
writeFileSync(join(dir, 'frame_01.png'), 'API_KEY=secret');
writeFileSync(join(dir, 'empty.png'), '');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const send = (body: object) => POST(new NextRequest('http://localhost/api/verify/animation', { method: 'POST', body: JSON.stringify({ name: 'walk', intent: 'a walk', ...body }) }));

describe('the motion check sends pictures only', () => {
  it('refuses a frame that is not a PNG, or is empty, and sends nothing', async () => {
    expect((await send({ framePaths: [join(dir, 'frame_00.png'), join(dir, 'frame_01.png')] })).status).toBe(422);
    expect((await send({ framePaths: [join(dir, 'empty.png')] })).status).toBe(422);
    expect((await send({ frameDir: dir })).status).toBe(422);
    expect(critique).not.toHaveBeenCalled();
  });

  it('answers 400 for a frame folder that is a file, and for a frame that is a folder', async () => {
    expect((await send({ frameDir: join(dir, 'frame_00.png') })).status).toBe(400);
    expect((await send({ framePaths: [dir] })).status).toBe(400);
    expect(critique).not.toHaveBeenCalled();
  });

  it('refuses more frames than one judgement needs before it is paid for', async () => {
    const one = join(dir, 'frame_00.png');
    expect((await send({ framePaths: Array(65).fill(one) })).status).toBe(400);
    expect((await send({ frameDir: dir, maxFrames: 65 })).status).toBe(400);
    expect(critique).not.toHaveBeenCalled();
  });

  it('sends real frames', async () => {
    expect((await send({ framePaths: [join(dir, 'frame_00.png')] })).status).toBe(200);
    expect(critique).toHaveBeenCalledTimes(1);
  });
});
