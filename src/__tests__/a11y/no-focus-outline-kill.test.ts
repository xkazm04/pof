/**
 * No component takes the keyboard focus mark away in its markup. `:focus-visible { outline }` (src/app/globals.css) and
 * the `.focus-ring*` classes draw it; an inline `outline: 'none'` or the `outline-none` class beats that rule, and a
 * person who moves with the keyboard no longer sees where they are. A control that wants its own mark uses a
 * `.focus-ring*` class, or a stylesheet rule that paints another one.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const KILL = /outline\s*:\s*(?:['"]none['"]|0(?![.\d]))|\boutline-none\b/;
/** `file: reason`. Shrink only. */
const ALLOWED: Record<string, string> = {
  'src/components/ui/Button.tsx': 'paints its own ring on :focus-visible',
  'src/components/ui/Modal.tsx': 'the dialog itself takes focus once when it opens; it is not a control',
};
const sources = ['src/components', 'src/app'].flatMap((d) => readdirSync(d, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.tsx')).map((f) => join(d, f)));

describe('the keyboard focus mark', () => {
  it('the pattern knows every way to take it away', () => {
    for (const s of ["outline: 'none'", 'outline:"none"', 'outline: 0,', 'className="outline-none"']) expect(KILL.test(s), s).toBe(true);
    for (const s of ["outline: '2px solid red'", 'outlineOffset: 0', 'className="focus-ring-outline"']) expect(KILL.test(s), s).toBe(false);
  });
  it('no component takes it away', () => {
    expect(sources.length).toBeGreaterThan(100);
    const found = sources.filter((f) => KILL.test(readFileSync(f, 'utf8'))).map((f) => f.replace(/\\/g, '/'));
    expect(found.sort()).toEqual(Object.keys(ALLOWED).sort());
  });
});
