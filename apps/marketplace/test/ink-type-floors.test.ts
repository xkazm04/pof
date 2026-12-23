// Readable labels on Ink to Life: no declared text size under 13 px (labels, status, tabs, thumbs), and the body copy
// (--i-body, the Start-chapter bullets) never under 14 px, on phones, landscape phones and the no-WebGL desktop.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/ink/ink.css', import.meta.url), 'utf8');

const px = (re: RegExp) => [...css.matchAll(re)].map((m) => Number(m[1]));

describe('ink type floors', () => {
  it('declares no font size under 13 px', () => {
    const sizes = [
      ...px(/font-size:\s*(\d+(?:\.\d+)?)px/g),
      ...px(/font-size:\s*(?:clamp|max)\(\s*(\d+(?:\.\d+)?)px/g),
      ...px(/--i-small:\s*clamp\(\s*(\d+(?:\.\d+)?)px/g),
    ];
    expect(sizes.length).toBeGreaterThan(20);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(13);
  });

  it('gives the two text buttons under the chapter strip a box a finger can hit', () => {
    // They are drawn 2.55svh high (15 to 21 px) in every portrait layout; an unseen box reaches into the gaps around them.
    const reach = css.match(/#guide:after,#inspect:after\{content:'';position:absolute;inset:-(\d+)px -\d+px -(\d+)px\}/);
    expect(reach).not.toBeNull();
    expect(15 + Number(reach![1]) + Number(reach![2])).toBeGreaterThanOrEqual(24);
  });

  it('keeps the body copy at 14 px or more', () => {
    const body = [...px(/--i-body:\s*(?:clamp\(\s*)?(\d+(?:\.\d+)?)px/g), ...px(/\.beat1 li\{[^}]*font-size:\s*(?:max\()?(\d+(?:\.\d+)?)px/g)];
    expect(body.length).toBeGreaterThan(4);
    expect(Math.min(...body)).toBeGreaterThanOrEqual(14);
  });
});
