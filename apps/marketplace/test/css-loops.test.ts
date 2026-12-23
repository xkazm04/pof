// Endless animations on the two story pages: the phone page's pause with the picture (`.viewport.idle`), and the desk
// page's run only inside the caption that is showing. A new `infinite` rule has to join one of the two.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** The selector of every rule that sets an endless animation. */
const endless = (css: string) => [...css.matchAll(/([^{}]+)\{[^{}]*animation:[^;{}]*\binfinite\b/g)].map((m) => m[1]!.trim());

describe('endless animations', () => {
  it('the phone page pauses every one when the picture rests', () => {
    const css = read('../src/ink/ink.css');
    const idle = /\.viewport\.idle :is\(([^)]*)\)\{animation-play-state:paused\}/.exec(css)?.[1]?.split(',') ?? [];
    const loops = endless(css).flatMap((s) => s.split(/,(?![^(]*\))/));
    expect(loops.length).toBeGreaterThan(8);
    // an entry covers a selector that names all of its parts
    const covered = (sel: string) => idle.some((e) => e.split(' ').every((part) => new RegExp(part.replace(/[.[\]"]/g, '\\$&') + '(?![\\w-])').test(sel)));
    expect(loops.filter((s) => !covered(s))).toEqual([]);
  });

  it('the desk page runs one only in the caption that shows', () => {
    const loops = endless(read('../src/crate/crate.css'));
    expect(loops.length).toBeGreaterThan(0);
    expect(loops.filter((s) => !/\.on /.test(s))).toEqual([]);
  });
});
