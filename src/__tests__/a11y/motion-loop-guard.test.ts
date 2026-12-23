/**
 * No framer-motion loop runs forever for a person who asked the system for less motion. The CSS rule for that
 * (`prefers-reduced-motion` in globals.css) does not reach framer-motion, which moves things from JavaScript, and
 * `AppMotionProvider` stops only what moves or scales: a pulse of opacity or colour goes on. So a component that writes
 * `repeat: Infinity` asks `useReducedMotion()` itself.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const LOOP = /\brepeat\s*:\s*Infinity\b/;
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const endless = (text: string) => LOOP.test(code(text)) && !code(text).includes('useReducedMotion(');

const sources = ['src/components', 'src/app'].flatMap((d) => readdirSync(d, { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.tsx?$/.test(f)).map((f) => join(d, f)));

describe('endless animations and reduced motion', () => {
  it('the pattern finds a loop that never asks, and leaves comments and guarded loops alone', () => {
    expect(endless('<motion.i animate={{ opacity: [0, 1] }} transition={{ repeat: Infinity }} />')).toBe(true);
    expect(endless('const r = useReducedMotion(); const t = r ? {} : { repeat: Infinity };')).toBe(false);
    expect(endless('/* `repeat: Infinity` is a loop */ // repeat: Infinity\nconst a = 1;')).toBe(false);
  });

  it('no component loops without asking', () => {
    expect(sources.length).toBeGreaterThan(200);
    expect(sources.filter((f) => endless(readFileSync(f, 'utf8')))).toEqual([]);
  });
});
