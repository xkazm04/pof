// First-timer clarity for Ink to Life (the phone "What Poof does"): the same plain words as the Crate. "tokens" never
// stands without its plain meaning, an agent is named once and early, and the setup modes read For you if / You get / You need.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { detailRows, mixLabels } from '@m/ink/runtime/copy';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const copy = read('../src/ink/Copy.tsx');
const runtime = read('../src/ink/runtime/copy.ts');
const page = read('../src/ink/InkPage.tsx');
const words = [copy, runtime].join('\n');

describe('ink copy for a first-time reader', () => {
  it.each([/one question at a time/i, /click\w*,? and the agent appl/i, /drafts? becomes? ink/i, /one question per/i, /command line only/i, /local server/i])(
    'never names the decision technique or a technical setup: %s',
    (re) => { expect(words).not.toMatch(re); },
  );

  it('takes who works today, and the number words, from one place', () => {
    expect(words).not.toMatch(/(?:Higgsfield|Leonardo AI|Codex|ElevenLabs)(?: audio)? (?:is|are|works) (?:planned|today)/);
    expect(words + read('../src/crate/copy.ts')).not.toMatch(/'eleven', 'twelve'/);
    const row = (n: number) => JSON.stringify(detailRows(n, { beast: 'dragon', relic: 'crown', tool: 'bolt', mode: 'full' }, []));
    expect(row(4)).toContain('Poof uses Leonardo AI and Codex for images. Higgsfield is planned.');
    expect(row(5)).toContain('Compare versions of the same alarm. Codex audio is planned.');
    expect([...mixLabels('mech', 'horn'), ...mixLabels('wings', 'bells')]).toEqual(['Higgsfield · Planned', 'Codex · Planned', 'Leonardo AI', 'ElevenLabs']);
  });

  it('does not call the live setup a preview, or its address a placeholder', () => {
    expect(words).not.toMatch(/placeholder|setup preview|preview the instructions/i);
  });

  it('explains "tokens" wherever the word is used', () => {
    if (/\btokens?\b/i.test(words)) {
      expect(copy).toMatch(/Poof is free\. It runs on your computer, using your own AI subscription or key\./);
    }
    expect(words).not.toMatch(/(?:your own|you supply the) (?:model )?tokens/i);
  });

  it('prices Poof in plain words on the pricing scene and in its close reading', () => {
    const plain = /Poof is free\. It runs on your computer, using your own AI subscription or key\./;
    expect(copy).toMatch(plain);
    expect(runtime).toMatch(plain);
  });

  it('names examples of an agent, in the first scene and its close reading', () => {
    const named = /AI coding agent \(such as Claude Code or OpenAI Codex\)/;
    expect(copy).toMatch(named);
    expect(runtime).toMatch(named);
  });

  it('writes each setup mode as For you if / You get / You need', () => {
    expect(copy.match(/<i>For you if<\/i>/g)).toHaveLength(3);
    expect(copy.match(/<i>You get<\/i>/g)).toHaveLength(3);
    expect(copy.match(/<i>You need<\/i>/g)).toHaveLength(3);
  });

  it('explains the Floor Plan in a few words, and does not assume a game already exists', () => {
    expect(copy).toMatch(/Floor Plan, a drawn map of your whole project/);
    expect(runtime).toMatch(/drawn map of your whole project/);
    expect(copy).toMatch(/Start your own game/);
    expect(copy).not.toMatch(/Bring my game into Poof/);
  });

  it("keeps the owner's words", () => {
    expect(words).toMatch(/Know-how/);
    expect(words).toMatch(/Project hub/);
    expect(words).toMatch(/Full studio/);
    expect(words).toMatch(/Decision story/);
  });

  it('prefetches no other page on load', () => {
    for (const src of [copy, page, read('../src/crate/CrateMarkup.tsx')]) {
      const links = src.match(/<Link\b[^>]*>/g) ?? [];
      expect(links.length).toBeGreaterThan(0);
      expect(links.filter((l) => !l.includes('prefetch={false}'))).toEqual([]);
    }
  });

  it('offers a visible way back to the shelf', () => {
    expect(page).toMatch(/<Link prefetch=\{false\} className="shelf-link" href="\/">/);
    expect(page).toMatch(/Poof home/);
  });
});
