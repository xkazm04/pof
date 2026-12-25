/** The Combat lab as the shell holds it (the address carries what is chosen), over an invented test. */
import { expect, vi } from 'vitest';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { CombatLayer } from '@/components/floor/combat/CombatLayer';
import { chosenOf } from '@/components/floor/combat/place';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { useFloorAt } from '@/components/floor/shell/route';
import type { FloorCombat } from '@/lib/floor/model/combat';
import { ok } from '@/types/result';

export const sourceOf = (combat: FloorCombat | null): FloorSource => ({ ...fixtureSource, combat: async () => ok(combat), peek: undefined });

export function Room({ source, gameId = 'smoke-run', onBack = () => {} }: { source: FloorSource; gameId?: string; onBack?: () => void }) {
  const at = useFloorAt();
  return <CombatLayer className="layer" source={source} gameId={gameId} chosen={chosenOf(at)} onBack={onBack} />;
}

export const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 25)); });

export async function mountLab(combat: FloorCombat, onBack?: () => void) {
  const r = render(<Room source={sourceOf(combat)} onBack={onBack} />);
  await waitFor(() => expect(r.container.querySelector('[data-role="combat-head"]')).not.toBeNull(), { timeout: 30000 });
  // Drawn is not yet listening: the keys are attached in an effect that runs after the drawing.
  await settle();
  await settle();
  return r.container;
}

export const cell = (c: Element, r: number, col: number) => c.querySelector<HTMLButtonElement>(`[data-role="combat-grid"] [data-r="${r}"][data-c="${col}"]`) as HTMLButtonElement;
export const click = async (el: Element) => { fireEvent.click(el); await settle(); };
export const button = (c: Element, text: string) => [...c.querySelectorAll('button, a')].find((b) => b.textContent === text) as HTMLElement | undefined;
export const press = async (key: string, init: KeyboardEventInit = {}) => {
  act(() => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })); });
  await settle();
};
export const at = () => new URLSearchParams(window.location.search).get('at');
export const phone = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('720'), addEventListener() {}, removeEventListener() {} }));

/** One test run, the values given row by row; weapons Alpha, Bravo, ..., enemies One, Two, ... */
export function tiny(rows: (number | 'alive' | null)[][], extra: Partial<FloorCombat['results'][number]> = {}): FloorCombat {
  const side = (names: string[], room: string) => (n: number) => ({ id: `${room}-${n}`, name: names[n] });
  const w = side(['Alpha', 'Bravo', 'Charlie', 'Delta'], 'w'), e = side(['One', 'Two', 'Three', 'Four'], 'e');
  return {
    gameId: 'smoke-run', sessions: [], arena: [], notes: [],
    results: [{
      id: 'm', title: 'Matrix', file: 'evidence/m.json', ranAt: null, limit: 30, runs: null, middle: null,
      weapons: rows.map((_, i) => w(i)), enemies: rows[0].map((_, i) => e(i)), views: [{ id: 'v', label: 'Front', rows }], older: [], unmeasured: { weapons: [], enemies: [] }, ...extra,
    }],
  };
}
