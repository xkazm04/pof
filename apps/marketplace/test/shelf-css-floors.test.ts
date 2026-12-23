// Readable labels on the shelf: no declared text size under 13 px in the shelf stylesheets, the --small token
// (eyebrows, stamps, kickers, marks) floors at 13 px, and the one full sentence on a genre scene reads at 14 px.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const dir = new URL('../src/shelf/styles/', import.meta.url);
const files = [
  ...readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => new URL(f, dir)),
  new URL('../src/shelf/agent/AgentDialog.module.css', import.meta.url),
];
const css = files.map((f) => readFileSync(f, 'utf8')).join('\n');
const tokens = readFileSync(new URL('../src/tokens.css', import.meta.url), 'utf8');

const px = (re: RegExp, src = css) => [...src.matchAll(re)].map((m) => Number(m[1]));

/** The rules of every `@media(pointer:coarse)` block, as text. */
const coarse = [...css.matchAll(/@media\s*\((?:min-width:\d+px\) and \()?pointer:\s*coarse\)\s*\{((?:[^{}]*\{[^{}]*\})*)/g)].map((m) => m[1]).join('\n');

describe('shelf focus ring', () => {
  // `main` and the showcase titles take the focus from a script when a page or a game changes; the panel and the search
  // field draw a ring of their own.
  const ALLOWED = ['main', '.panel:focus-visible', '.sc-cap h2', '.sc-bar h2', '.search input:focus'];

  it('is taken away nowhere else', () => {
    const bare = [...css.matchAll(/([^{}]+)\{[^{}]*outline:\s*(?:none|0)\b[^{}]*\}/g)].map((m) => m[1]!.replace(/\/\*[\s\S]*?\*\//g, '').trim());
    expect(bare).toContain('main');
    expect(bare.filter((sel) => !ALLOWED.includes(sel))).toEqual([]);
  });
});

describe('shelf touch floors', () => {
  it('gives every control drawn under 40 px a finger-sized box on a touch screen', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    const small = rules
      .filter(([, , body]) => /(?:^|;)\s*(?:min-height|width|height):\s*(?:clamp\()?(?:2\d|3\d)px/.test(body!))
      .flatMap(([, selector]) => selector!.replace(/\/\*[\s\S]*?\*\//g, '').trim().split(/,(?![^(]*\))/))
      .map((sel) => sel.trim())
      .filter((sel) => /button|select|link|switch|nav-cta/.test(sel) && !/svg|img|:/.test(sel));
    expect(small.length).toBeGreaterThan(5);
    expect([...new Set(small)].filter((sel) => !coarse.includes(sel))).toEqual([]);
  });
});

describe('shelf type floors', () => {
  it('declares no font size under 13 px', () => {
    const sizes = [
      ...px(/font-size:\s*(\d+(?:\.\d+)?)px/g),
      ...px(/font-size:\s*(?:clamp|max)\(\s*(\d+(?:\.\d+)?)px/g),
      ...px(/font:\s*\d+\s+(\d+(?:\.\d+)?)px/g),
    ];
    expect(sizes.length).toBeGreaterThan(40);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(13);
  });

  it('floors the --small token at 13 px', () => {
    const small = px(/--small:\s*clamp\(\s*(\d+(?:\.\d+)?)px/g, tokens);
    expect(small).toHaveLength(1);
    expect(small[0]).toBeGreaterThanOrEqual(13);
  });

  it('keeps the narrator sentence at 14 px or more', () => {
    expect(css).toMatch(/\.narr-knows\{font-size:max\(14px,var\(--small\)\)/);
  });
});
