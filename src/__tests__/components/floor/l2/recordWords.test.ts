/** Words and numbers the record pages print: times, dates, names and sizes. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { absence } from '@/components/floor/l2/asset/words';
import { lengthWords, silence, takeFacts } from '@/components/floor/l2/audio/words';
import { longDate, person } from '@/components/floor/l2/dimension/words';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import SourcesBody from '@/components/floor/l2/SourcesDialog';
import { basis, fileSize } from '@/components/floor/l2/media';
import { growthWords } from '@/components/floor/l2/StoryPagesShared';
import { figure } from '@/components/floor/l2/units';
import { rankWords } from '@/components/floor/l2/enemy/geometry';
import { clockText, familyWords } from '@/components/floor/l2/pipeline/layout';
import { clock } from '@/components/floor/media/format';
import { pickerOf, pickerWords } from '@/lib/floor/provenance';
import type { AssetItem } from '@/lib/floor/model/l2/asset';
import type { AudioItem, Take } from '@/lib/floor/model/l2/audio';
import type { FloorL2, MediaItem } from '@/lib/floor/types';

describe('a length in minutes', () => {
  it('never shows sixty seconds, and is the time the player shows for the same file', () => {
    for (const t of [59.96, 60, 84.6, 119.6, 179.5, 3599.9]) {
      expect(lengthWords(t)).toBe(clock(Math.max(60, t)));
      expect(clockText(t, 300)).toBe(clock(t));
    }
    expect([lengthWords(0.8), lengthWords(19.64), lengthWords(59.9)]).toEqual(['0.8 s', '19.6 s', '59.9 s']);
    expect(lengthWords(119.6)).toBe('1:59');
  });
});

describe('the date of a decision', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('takes the year of the day it prints, on both sides of New Year', () => {
    vi.stubEnv('TZ', 'Europe/Prague');
    expect(longDate('2025-12-31T23:30:00Z')).toBe('1 Jan 2026');
    expect(longDate('2025-12-31 23:30:00')).toBe('1 Jan 2026');
    vi.stubEnv('TZ', 'America/New_York');
    expect(longDate('2026-01-01T02:00:00Z')).toBe('31 Dec 2025');
    expect([longDate(undefined), longDate('soon')]).toEqual(['', '']);
  });
});

describe('what a recording is', () => {
  const audio = (over: Partial<MediaItem>): MediaItem => ({ type: 'audio', label: 'In-game line rivet-line-stopped', path: 'a.ogg', from: 'gtai/project/assets/audio/voice/rivet-line-stopped.ogg', bytes: 1000, ...over }) as MediaItem;
  it('tells a casting preview, a stand-in and a line of the game apart', () => {
    expect(basis(audio({ label: 'Cast voice "R2 Glitch" (casting round 2 preview)', from: '~/.pof/voice/gtai/previews/rivet/x.mp3' }))).toBe('Casting preview');
    expect(basis(audio({ temp: true }))).toBe('TEMP · In-game line');
    expect(basis(audio({}))).toBe('Recorded line');
  });
});

describe('who did it, in the history', () => {
  it('names a person or an agent as the stamp on the same page does', () => {
    expect(['owner', 'You', 'ui'].map(person)).toEqual(['You', 'You', 'You']);
    for (const who of ['cc', 'claude code', 'codex', 'gemini', 'cursor', 'Ana']) expect(pickerWords(pickerOf(who))).toContain(person(who));
    expect([person('cc'), person('agent'), person(undefined), person(' ')]).toEqual(['Claude Code', 'The agent', undefined, undefined]);
  });
});

describe('a record with nothing to show', () => {
  const sound = (state?: string) => silence({ state } as AudioItem).text;
  const picture = (state?: string, named?: string) => absence({ state, named } as AssetItem).text;
  it('says what its own state says: only missing work reads as work to do', () => {
    for (const text of [sound, picture]) {
      expect(text('missing')).toContain('work still to do');
      for (const state of ['done', 'partial', 'unknown', undefined, 'n/a']) expect(text(state)).not.toContain('still to do');
      for (const state of ['unknown', undefined]) expect(text(state)).toContain('Nothing says whether');
      expect(text('n/a')).toContain('not needed');
    }
    expect(picture('partial')).toContain('partly done');
    expect(picture('missing', 'art/x.png')).toContain('no longer in the game folder');
  });
});

describe('the size of a file', () => {
  it('is one number wherever the file is listed', () => {
    expect([0, 512, 999, 1000, 31_400, 999_600, 1_440_000].map(fileSize)).toEqual(['0 B', '512 B', '999 B', '1 KB', '31 KB', '1.0 MB', '1.4 MB']);
    expect(takeFacts({ bytes: 512 } as Take)).toBe('512 B');
  });
  it('is the same under Sources', () => {
    const m = { type: 'image', label: 'Icon', path: 'i.png', from: 'game/i.png', bytes: 512 };
    const ctx = { media: (p: string) => p, dialog: () => {} } as unknown as DeskContext;
    const page = { gameId: 'g', key: 'k', item: { kind: 'item', media: [m] } } as unknown as FloorL2;
    expect(renderToStaticMarkup(createElement(SourcesBody, { ctx, page }))).toContain('512 B');
  });
});

describe('a figure of one', () => {
  it('has its unit in the singular', () => {
    expect([figure('magazine', 1)?.unit, figure('magazine', '1')?.unit, figure('magazine', 30)?.unit]).toEqual(['round', 'round', 'rounds']);
    expect([figure('windup_ticks', 1)?.note, figure('windup_ticks', 6)?.note]).toEqual(['1 step of the game\u2019s clock, 60 to a second', '6 steps of the game\u2019s clock, 60 to a second']);
  });
});

describe('the stages under Sources', () => {
  it('have the names the page gives them', () => {
    const stage = (key: string, label: string) => ({ key, label, state: 'missing' });
    const names = (kind: string) => {
      const page = { gameId: 'g', key: 'k', item: { kind, pipeline: [stage('ingame', 'Look in game'), stage('attack', 'Attack animation (GIF)'), stage('other', 'Something else')] } } as unknown as FloorL2;
      const html = renderToStaticMarkup(createElement(SourcesBody, { ctx: { media: (p: string) => p, dialog: () => {} } as unknown as DeskContext, page }));
      return [...html.matchAll(/<div><b>([^<]+)<\/b>/g)].map((x) => x[1]);
    };
    expect(names('weapon')).toEqual(['In game', 'Attack', 'Something else']);
    expect(names('spell')).toEqual(['In game', 'Cast', 'Something else']);
  });
});

describe('a sound that is designed but not made', () => {
  it('counts one part and one mix as one', () => {
    const design = (parts: number, layers: number) => silence({ design: { parts: Array(parts).fill({}), layers: Array(layers).fill({}) } } as unknown as AudioItem).text;
    expect([design(1, 1), design(1, 0), design(3, 2)].map((t) => /written: (.*?)\./.exec(t)?.[1])).toEqual(['1 part in 1 mix', '1 sound', '3 parts in 2 mixes']);
  });
});

describe('a sentence with a part missing', () => {
  it('says how a flow of money changes with the level in whole sentences, or not at all', () => {
    expect(growthWords({ levelScaling: 5, minLevel: 3 })).toBe('It starts at level 3 and grows by 5 gold with each level.');
    expect(growthWords({ levelScaling: 5 })).toBe('It grows by 5 gold with each level.');
    expect(growthWords({ minLevel: 3 })).toBe('It starts at level 3.');
    expect(growthWords({ levelScaling: 0 })).toBe('It does not grow with the level.');
    expect(growthWords({})).toBeUndefined();
  });
  it('ranks an enemy that has no other to compare with as the only one', () => {
    expect(rankWords(10, [{ value: 10 }])).toBe('The only enemy that states it');
    expect(rankWords(10, [{ value: 10 }, { value: 10 }])).toBe('The same for every enemy');
  });
  it('joins what is said about a family of icons with one stop between the parts', () => {
    const say = (g: { text?: string; rgb?: [number, number, number]; names?: string[] }) => familyWords({ name: 'Fire', count: 2, ...g });
    expect(say({ rgb: [1, 2, 3], names: ['Bolt', 'Wall'] })).toBe('Bolt, Wall');
    expect(say({ text: 'Marked with a flame.', names: ['Bolt'] })).toBe('Marked with a flame. No colour of its own. Bolt');
    expect(say({ rgb: [1, 2, 3] })).toBe('');
  });
});
