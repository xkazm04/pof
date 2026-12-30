// The numbers behind the public claims, against what is in the repository.
import { existsSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FACTS } from '@m/content/facts';
import { STATUS } from '@m/crate/copy';
import { CrateMarkup } from '@m/crate/CrateMarkup';
import { Copy } from '@m/ink/Copy';
import { SCENE_ROWS } from '@m/shelf/content/copy';
import { AGENT_STEPS } from '@m/shelf/agent/handoff';

const repo = (p: string) => new URL(`../../../${p}`, import.meta.url);

describe('the craft library', () => {
  it('is counted once: the know-how mode repeats the same figures', () => {
    const knowHow = FACTS.modes.find((m) => m.id === 'know-how')!;
    expect(knowHow.gives).toContain(`${FACTS.craftSubjects} subjects, ${FACTS.craftTechniques} techniques`);
  });

  // The library's own count reaches a checkout through a linked, git-ignored rule file, so a fresh clone has none.
  const rule = repo('.claude/rules/ai-registry-game-production.md');
  it.runIf(existsSync(rule))('never claims more than the library holds', () => {
    const [, subjects, techniques] = /(\d+) subjects, (\d+) techniques/.exec(readFileSync(rule, 'utf8'))!.map(Number);
    expect(FACTS.craftSubjects).toBeLessThanOrEqual(subjects!);
    expect(FACTS.craftTechniques).toBeLessThanOrEqual(techniques!);
  });
});

describe('the decisions a game is described by', () => {
  it('are counted from the Standard: the Floor Plan draws these areas and no others', async () => {
    const { DEFAULT_DIMENSIONS: set } = (await import(repo('standard/packages/contracts/src/dimensions.ts').href)) as {
      DEFAULT_DIMENSIONS: { areas: unknown[]; dimensions: unknown[] };
    };
    expect([FACTS.statusDecisions, FACTS.decisionAreaCount]).toEqual([set.dimensions.length, set.areas.length]);
  });
});

describe('the starters', () => {
  it('a genre page says its starter plays in a browser tab today, and every starter is ready', () => {
    const { starters } = JSON.parse(readFileSync(repo('standard/starters/index.json'), 'utf8')) as { starters: { genre: string; status: string }[] };
    expect(starters).toHaveLength(16);
    expect(starters.filter((s) => s.status !== 'ready')).toEqual([]);
    for (const rows of [SCENE_ROWS.story.ships, SCENE_ROWS.action.ships]) {
      expect(rows[0]).toEqual(['today', 'Its starter game plays in a browser tab, with nothing for players to install']);
      expect(rows.slice(1).every(([status]) => status === 'build')).toBe(true);
    }
  });

  it('both story pages say a new game from a starter works today, and that Poof is free today', () => {
    const { starters } = JSON.parse(readFileSync(repo('standard/starters/index.json'), 'utf8')) as { starters: { status: string }[] };
    expect(FACTS.onboarding.newGame).toEqual({ status: 'today', starters: starters.filter((s) => s.status === 'ready').length });
    expect(FACTS.pricing.status).toBe('today');
    expect(STATUS.pricing).toBe('today');
    const crate = renderToStaticMarkup(createElement(CrateMarkup, { stage: null }));
    const ink = renderToStaticMarkup(createElement(Copy));
    for (const page of [crate, ink]) {
      expect(page).toMatch(/one of 16 small games/);
      expect(page).toMatch(/plays in a browser/);
    }
    expect(crate).toMatch(/<em class="st now">Today<\/em>Tell your AI coding agent/);
    expect(ink.slice(0, ink.indexOf('<h2>'))).toContain('Today');
  });

  it('the hand-off names the same download and install sizes as START.md', () => {
    const start = readFileSync(repo('START.md'), 'utf8').replace(/\s+/g, ' ');
    const [, light] = /about (\d+) MB to download/.exec(start)!;
    const [, tools] = /about (\d+) MB of npm packages/.exec(start)!;
    expect(AGENT_STEPS[0]).toContain(`about ${light} MB`);
    expect(AGENT_STEPS[0]).toContain(`about ${tools} MB of tools`);
  });
});
