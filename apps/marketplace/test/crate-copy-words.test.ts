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

  it('names examples of an agent in the Start chapter', () => {
    expect(markup).toMatch(/AI coding agent \(such as Claude Code or OpenAI Codex\)/);
  });

  it('does not call a stage a module', () => {
    expect(markup).not.toMatch(/\bmodules?\b/i);
  });
});
