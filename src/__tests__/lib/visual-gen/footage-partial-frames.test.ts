// @vitest-environment node
/** A cut-off clip gives a few frames of its first second. They must not be graded as the whole clip. */
import { EventEmitter } from 'node:events';
import { writeFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ frames: 0 }));
vi.mock('node:child_process', () => ({
  spawn: (cmd: string, args: string[]) => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill: () => true });
    queueMicrotask(() => {
      if (cmd === 'ffprobe') child.stdout.emit('data', Buffer.from('4.0'));
      else {
        const pattern = args.find((a) => a.includes('frame_%02d.png'))!;
        for (let i = 1; i <= h.frames; i++) writeFileSync(pattern.replace('%02d', String(i).padStart(2, '0')), 'png');
      }
      child.emit('close', 0);
    });
    return child;
  },
}));

import { gateFootage } from '@/lib/visual-gen/footage-gate';

const vision = vi.fn(async () => 'SCORE=9; DEFECTS=none; VERDICT=ok');
beforeEach(() => vision.mockClear());

describe('gateFootage on a clip that gave few frames', () => {
  it('refuses 2 of 8 frames, says so and asks no model', async () => {
    h.frames = 2;
    const card = await gateFootage('clip.mp4', { vision });
    expect(card).toMatchObject({ ok: false, error: expect.stringMatching(/2 of 8 frames/) });
    expect(vision).not.toHaveBeenCalled();
  });

  it('still grades 7 of 8, which rounding can cause', async () => {
    h.frames = 7;
    expect(await gateFootage('clip.mp4', { vision })).toMatchObject({ ok: true, frames: 7 });
  });
});
