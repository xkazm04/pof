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
