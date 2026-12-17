import { describe, it, expect } from 'vitest';
import { formatGenrePlaybook, getGenrePlaybook, GENRE_IDS } from '@/lib/knowledge/genre-playbook';
import { buildProjectContextHeader } from '@/lib/prompt-context';

describe('genre playbook reader', () => {
  it('ships all ten showcase genres', () => {
    expect(GENRE_IDS.length).toBe(10);
    expect(GENRE_IDS).toContain('browser-arpg');
    expect(GENRE_IDS).toContain('battle-chess');
  });

  it('every genre has at least 4 rules and no empty rule', () => {
    for (const id of GENRE_IDS) {
      const g = getGenrePlaybook(id)!;
      expect(g.rules.length).toBeGreaterThanOrEqual(4);
      expect(g.rules.every((r) => r.trim().length > 20)).toBe(true);
    }
  });

  it('renders a scoped block and is empty for omitted or unknown genres', () => {
    const block = formatGenrePlaybook('browser-strategy');
    expect(block.startsWith('## Genre Playbook: ')).toBe(true);
    expect(block.split('\n').length).toBeGreaterThan(4);
    expect(formatGenrePlaybook(undefined)).toBe('');
    expect(formatGenrePlaybook('no-such-genre')).toBe('');
  });
});

describe('buildProjectContextHeader genre option', () => {
  const base = { projectName: 'Demo', projectPath: 'C:/demo', ueVersion: '5.8' } as never;
  it('injects the playbook only when a genre is named', () => {
    const without = buildProjectContextHeader(base, {} as never);
    const withGenre = buildProjectContextHeader(base, { genre: 'browser-arpg' } as never);
    expect(without).not.toContain('## Genre Playbook');
    expect(withGenre).toContain('## Genre Playbook:');
  });

  it('also injects it into the web-app header (browser games are nextjs/generic projects)', () => {
    const web = { projectName: 'Demo', projectPath: 'C:/demo', ueVersion: '', dynamicContext: { projectType: 'nextjs', scannedAt: 'x' } } as never;
    expect(buildProjectContextHeader(web, {} as never)).not.toContain('## Genre Playbook');
    expect(buildProjectContextHeader(web, { genre: 'browser-strategy' } as never)).toContain('## Genre Playbook: ');
  });
});
