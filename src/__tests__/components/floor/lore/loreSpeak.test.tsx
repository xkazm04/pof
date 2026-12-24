/** Speaking about a hole or an entry where it stands: a thought where the page can send one, else a request to copy. */
import { createRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import LoreBoard, { type LoreBoardProps } from '@/components/floor/lore/LoreBoard';
import { fixtureSource } from '@/components/floor/data/floorSource';
import { forgetViews } from '@/components/floor/lore/session';
import { Thoughts, type ThoughtsHandle } from '@/components/floor/thoughts/Thoughts';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';
import { floorFixture } from '@/lib/floor/fixtures';

afterEach(() => { cleanup(); forgetViews(); thoughtMemory.forget(); });
const lore = floorFixture('rtai').lore!;

async function room(selection: LoreBoardProps['selection'], composer = true) {
  const r = render(<>
    {composer && <Thoughts handle={createRef<ThoughtsHandle>()} gameId="rtai" title="RTAI" demo={false} />}
    <LoreBoard source={fixtureSource} gameId="rtai" room="codex" onOpen={() => {}} selection={selection} onSelect={() => {}} />
  </>);
  await waitFor(() => expect(r.container.querySelector('[data-board]')).not.toBeNull(), { timeout: 5000 });
  await act(async () => {});
  return r.container;
}
const tells = (c: HTMLElement) => [...c.querySelectorAll('[data-role="lore-tell"] button')].map((x) => x.textContent?.trim());

describe('speaking about the lore', () => {
  it('a hole that needs the owner says "Answer this", any other "Tell an agent about this"', async () => {
    const mine = lore.gaps.find((g) => g.kind === 'open-decision')!, other = lore.gaps.find((g) => g.kind === 'unwritten')!;
    expect(tells(await room({ kind: 'hole', key: mine.id }))).toEqual(['Answer this']);
    cleanup();
    const c = await room({ kind: 'hole', key: other.id });
    expect(tells(c)).toEqual(['Tell an agent about this']);
    expect(c.querySelector('[data-copy]')).toBeNull();
  });

  it('stands on a chosen row and on an event', async () => {
    expect(tells(await room({ kind: 'cast', key: 'rivet' }))).toHaveLength(1);
    cleanup();
    expect(tells(await room({ kind: 'event', key: lore.timeline[0].id }))).toHaveLength(1);
  });

  it('a full record carries it once, and the reader under it none', async () => {
    const c = await room({ kind: 'cast', key: 'rivet/record' });
    expect(c.querySelectorAll('[data-role="lore-tell"]').length).toBe(1);
    expect(c.querySelector('[data-role="lore-record"] [data-role="lore-tell"]')).not.toBeNull();
  });

  it('without a composer the request to copy stays', async () => {
    await room({ kind: 'hole', key: lore.gaps[0].id }, false);
    expect(screen.queryByRole('button', { name: 'Answer this' })).toBeNull();
    expect(screen.getByText('Copy a request for your agent')).toBeTruthy();
  });
});
