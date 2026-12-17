// Page turns after prefetch: the router asks for a route's payload segments by one dotted name, the static export
// writes them in nested folders, and scripts/flatten-segments.mjs (run by `npm run build`) copies one to the other.
// Prefetching stays on (no per-link opt-out); a slow turn gets the waiting cue.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error - a plain .mjs build script without types
import { dottedName } from '../scripts/flatten-segments.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { scripts: Record<string, string> };

function* sources(dir: string): Generator<string> {
  for (const n of readdirSync(dir)) {
    const f = path.join(dir, n);
    if (statSync(f).isDirectory()) yield* sources(f);
    else if (/\.tsx?$/.test(n)) yield f;
  }
}

describe('segment names for prefetch', () => {
  it('maps the nested layout to the dotted name the router requests', () => {
    expect(dottedName('make/decision-story/__next.make/$d$framework/__PAGE__.txt')).toBe('make/decision-story/__next.make.$d$framework.__PAGE__.txt');
    expect(dottedName('make/web-action/crpg/__next.make/$d$framework/$d$genre/__PAGE__.txt')).toBe(
      'make/web-action/crpg/__next.make.$d$framework.$d$genre.__PAGE__.txt',
    );
    expect(dottedName('preview/browse/__next.preview/browse/__PAGE__.txt')).toBe('preview/browse/__next.preview.browse.__PAGE__.txt');
  });

  it('leaves already-flat files, route payloads and the segment folder itself alone', () => {
    expect(dottedName('__next.__PAGE__.txt')).toBeNull();
    expect(dottedName('make/decision-story/index.txt')).toBeNull();
    expect(dottedName('make/decision-story/__next.make')).toBeNull();
  });

  it('runs after the build', () => {
    expect(pkg.scripts.build).toMatch(/next build && node scripts\/flatten-segments\.mjs/);
  });
});

describe('shelf links', () => {
  it('shelf links never prefetch on sight: no next/link import outside ShelfLink', () => {
    for (const dir of ['src/shelf', 'app']) {
      for (const f of sources(path.join(root, dir))) {
        if (/ShelfLink\.tsx$/.test(f) || /not-found\.tsx$/.test(f)) continue;
        expect(readFileSync(f, 'utf8'), f).not.toMatch(/from 'next\/link'/);
      }
    }
    const link = readFileSync(path.join(root, 'src/shelf/runtime/ShelfLink.tsx'), 'utf8');
    expect(link).toMatch(/prefetch=\{false\}/);
    expect(link).toMatch(/onPointerEnter/);
    expect(link).toMatch(/onTouchStart/);
    expect(link).toMatch(/router\.prefetch/);
  });

  it('a slow turn shows the waiting cue after about 300 ms', () => {
    const nav = readFileSync(path.join(root, 'src/shelf/runtime/navigate.ts'), 'utf8');
    const cue = readFileSync(path.join(root, 'src/shelf/runtime/waitCue.ts'), 'utf8');
    expect(cue).toMatch(/WAIT_CUE_MS = 300/);
    expect(nav).toMatch(/showWaitCue\(\)/);
    expect(cue).toMatch(/prefersReducedMotion\(\)/);
  });
});
