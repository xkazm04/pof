/**
 * A path in a request must name a folder on this computer. On Windows, looking at `\\\\host\\share`
 * opens a network session and offers the user's sign-in hash to that host, so these seven routes
 * refuse network, device, relative and drive-less paths before they touch the disk.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-vitest/shared-path-guard-${process.pid}/pof.db`;
});

const touched = vi.hoisted(() => [] as string[]);
vi.mock('fs', async (original) => {
  const real = await original<typeof import('fs')>();
  const spy = <F extends (...a: never[]) => unknown>(f: F) => ((...a: Parameters<F>) => {
    if (typeof a[0] === 'string' && /evil/.test(a[0])) { touched.push(a[0]); throw new Error('the disk was touched'); }
    return f(...a);
  }) as F;
  const patched = { ...real, existsSync: spy(real.existsSync as never), readFileSync: spy(real.readFileSync as never), readdirSync: spy(real.readdirSync as never), statSync: spy(real.statSync as never) };
  return { ...patched, default: patched };
});
vi.mock('@/lib/ue5-source-parser', () => ({ parseUE5AbilitySystem: async (p: string) => { touched.push(p); return {}; } }));
vi.mock('@/lib/blueprint-transpiler-write', async (original) => ({
  ...(await original<typeof import('@/lib/blueprint-transpiler-write')>()),
  planWrite: async (i: { projectPath: string }) => { touched.push(i.projectPath); return {}; },
}));

import { NextRequest } from 'next/server';
import { POST as importReview } from '@/app/api/feature-matrix/import/route';
import { GET as progress } from '@/app/api/feature-matrix/progress/route';
import { GET as ledger } from '@/app/api/animation-ledger/route';
import { POST as parseSource } from '@/app/api/ue5-source/parse/route';
import { POST as transpilerWrite } from '@/app/api/blueprint-transpiler/write/route';
import { POST as visual } from '@/app/api/verify/visual/route';
import { POST as animation } from '@/app/api/verify/animation/route';

vi.spyOn(console, 'error').mockImplementation(() => {});
beforeEach(() => { touched.length = 0; });

const post = (body: unknown) => new NextRequest('http://localhost/api/x', { method: 'POST', body: JSON.stringify(body) });
const get = (q: Record<string, string>) => new NextRequest(`http://localhost/api/x?${new URLSearchParams(q)}`);
const anim = { name: 'walk', intent: 'a walk' };

const CASES: [string, (p: string) => Promise<Response>][] = [
  ['feature-matrix/import', (p) => importReview(post({ moduleId: 'arpg-combat', projectPath: p }))],
  ['feature-matrix/progress', (p) => progress(get({ moduleId: 'arpg-combat', projectPath: p }))],
  ['animation-ledger', (p) => ledger(get({ projectPath: p }))],
  ['ue5-source/parse', (p) => parseSource(post({ projectPath: p }))],
  ['blueprint-transpiler/write', (p) => transpilerWrite(post({ projectPath: p, moduleName: 'PoF', className: 'UFoo' }))],
  ['verify/visual', (p) => visual(post({ moduleId: 'arpg-ui', itemId: 'hud', screenshotPath: `${p}/shot.png` }))],
  ['verify/animation frameDir', (p) => animation(post({ ...anim, frameDir: p }))],
  ['verify/animation framePaths', (p) => animation(post({ ...anim, framePaths: [`${p}/frame_00.png`] }))],
  ['verify/animation motionPath', (p) => animation(post({ ...anim, frameDir: 'C:/frames', motionPath: `${p}/clip.npz` }))],
];

describe('a path in a request names a folder on this computer', () => {
  it.each(CASES)('%s refuses a network, device, relative or drive-less path unread', async (_name, call) => {
    for (const p of ['\\\\evil\\share', '//evil/share', '\\\\?\\C:\\evil', 'evil/project', '/evil', 'C:evil']) {
      const res = await call(p);
      expect([p, res.status]).toEqual([p, 400]);
    }
    expect(touched).toEqual([]);
  });
});
