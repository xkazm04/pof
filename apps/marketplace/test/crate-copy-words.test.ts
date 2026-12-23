// First-timer clarity: the Crate's words are for a reader who has never heard of Poof. The decision techniques are
// never named, "tokens" never stands without its plain meaning, and the Start chapter names real agents.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const markup = read('../src/crate/CrateMarkup.tsx');
const copy = read('../src/crate/copy.ts');
const page = read('../app/what-poof-does/page.tsx');
const all = [markup, copy, page].join('\n');

describe('crate copy for a first-time reader', () => {
  it.each([/one question at a time/i, /you click(?:,)? and the agent applies/i, /drafts? becomes? ink/i, /one question per/i])(
    'never names the decision technique: %s',
    (re) => { expect(all).not.toMatch(re); },
  );

  it('explains "tokens" wherever the word is used', () => {
    if (/tokens/i.test(all)) {
      expect(markup).toMatch(/Poof is free\. It runs on your computer, using your own AI subscription or key\./);
    }
    // the plain line may not itself lean on the jargon
    expect(markup).not.toMatch(/use your own tokens/i);
  });

  it('offers a way back to the site and to the finished games, as the phone page does', () => {
    const ink = read('../src/ink/InkPage.tsx') + read('../src/ink/Copy.tsx');
    for (const story of [markup, ink]) {
      expect(story).toMatch(/href="\/"/);
      expect(story).toMatch(/Poof home/);
      expect(story).toMatch(/href="\/showcase\/"[^>]*>\s*See ten finished games/);
    }
  });

  it('names examples of an agent in the Start chapter', () => {
    expect(markup).toMatch(/AI coding agent \(such as Claude Code or OpenAI Codex\)/);
  });

  // "Modules" is the owner's product word ("blueprint canvas and system of modules", 2026-12-17): it stays,
  // and the picture of the module row explains it.
  it('keeps the owner\'s word "modules" for the development canvas', () => {
    expect(markup).toMatch(/a row of modules on a canvas/);
  });
});
