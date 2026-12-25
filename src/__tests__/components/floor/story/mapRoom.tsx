/** The Story map as the shell holds it (the address carries the chosen quest), over an invented story. */
import { expect } from 'vitest';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import StoryRoom from '@/components/floor/story/StoryRoom';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { useFloorAt } from '@/components/floor/shell/route';
import type { FloorStory } from '@/lib/floor/model/story';
import { ok } from '@/types/result';

export const sourceOf = (story: FloorStory | null): FloorSource => ({ ...fixtureSource, story: async () => ok(story), peek: undefined });

export function Room({ source, gameId = 'smoke-run', onBack = () => {} }: { source: FloorSource; gameId?: string; onBack?: () => void }) {
  const at = useFloorAt();
  return <StoryRoom source={source} gameId={gameId} chosen={at.layer === 'item' ? at.key : null} onBack={onBack} />;
}

export const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 25)); });

export async function mountMap(story: FloorStory, onBack?: () => void) {
  const r = render(<Room source={sourceOf(story)} onBack={onBack} />);
  await waitFor(() => expect(r.container.querySelector('[data-role="story-board"]')).not.toBeNull(), { timeout: 10000 });
  // Drawn is not yet listening: the keys are attached in an effect that runs after the drawing.
  await settle();
  return r.container;
}

export const mark = (c: Element, id: string) => c.querySelector<HTMLButtonElement>(`[data-role="story-board"] [data-q="${id}"]`) as HTMLButtonElement;
export const click = async (el: Element) => { fireEvent.click(el); await settle(); };
export const press = async (key: string, init: KeyboardEventInit = {}) => {
  act(() => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })); });
  await settle();
};
export const chosenInAddress = () => new URLSearchParams(window.location.search).get('at');
