/** A written line says what its approved take is worth, and opens the Voice page when that page can help. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import { Line } from '@/components/floor/l2/quest/story';
import type { StoryLine } from '@/lib/floor/model/l2/beat';

afterEach(cleanup);
const ctx = { gameId: 'gtai', room: 'quests', page: { key: 'dock', item: { kind: 'quest' } }, media: (p: string) => p } as unknown as DeskContext;
const show = (l: Partial<StoryLine>) => render(<ul><Line ctx={ctx} l={{ id: 'a', speaker: 'Rivet', text: 'Hi.', takes: 1, voice: 'approved', ...l }} /></ul>).container;

describe('a line\u2019s voice', () => {
  it('is said in the reader\u2019s words, with the way to the Voice page and back', () => {
    const c = show({ voice: 'outdated', voiceNote: 'Needs a new recording: the text changed', voiceFix: true });
    expect(c.textContent).toContain('Needs a new recording: the text changed');
    expect(c.querySelector('a')?.getAttribute('href')).toBe('/voice?g=gtai&from=quests/quest:dock');
  });
  it('has no link when nothing is to be done', () => {
    const c = show({ voice: 'final', voiceNote: 'Final voice, in the game' });
    expect(c.textContent).toContain('Final voice, in the game');
    expect(c.querySelector('a')).toBeNull();
  });
});
