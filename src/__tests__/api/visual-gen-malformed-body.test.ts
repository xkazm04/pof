/** A body that is not a JSON object is the caller's mistake: 400, never a 500 from a TypeError. */
import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as fbxConvert } from '@/app/api/visual-gen/fbx-convert/route';
import { POST as rigCheck } from '@/app/api/visual-gen/rig-check/route';
import { POST as recover } from '@/app/api/visual-gen/generate/recover/route';

describe.each([['fbx-convert', fbxConvert], ['rig-check', rigCheck], ['generate/recover', recover]] as const)('%s', (_name, handler) => {
  it.each(['{nope', 'null', '[1]', '"s"'])('answers 400 for %s', async (body) => {
    const res = await handler(new NextRequest('http://localhost/api/visual-gen/x', { method: 'POST', body }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON object/);
  });
});
