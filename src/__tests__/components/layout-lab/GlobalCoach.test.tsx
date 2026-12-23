import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';

vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

// The aggregation hook is unit-tested via globalCoach.test.ts; here we mock it so the
// component test drives a fixed, ranked candidate list deterministically.
const coachMock = vi.fn();
const failedMock = vi.fn<() => { catalogId: string; label: string; error: string }[]>();
const loadingMock = vi.fn<() => boolean>();
vi.mock('@/components/layout-lab/hooks/useGlobalCoach', () => ({
  useGlobalCoach: () => ({ candidates: coachMock(), loading: loadingMock(), failedCatalogs: failedMock() }),
  GLOBAL_COACH_TOP_N: 5,
}));

import { GlobalCoach } from '@/components/layout-lab/GlobalCoach';
import { LIGHT } from '@/components/layout-lab/theme';
import { useOneShotLabStore } from '@/stores/oneShotLabStore';
import type { CoachCandidate } from '@/components/layout-lab/globalCoachModel';

const cand = (over: Partial<CoachCandidate>): CoachCandidate => ({
  catalogId: 'items', catalogLabel: 'Items', entityId: 'e1', entityName: 'Sword', step: 'Economy', stepIndex: 3, priority: 'fail', ...over,
});

beforeEach(() => {
  coachMock.mockReset();
  failedMock.mockReset();
  failedMock.mockReturnValue([]);
  loadingMock.mockReset();
  loadingMock.mockReturnValue(false);
  useOneShotLabStore.setState({ pendingNavigation: null });
});
afterEach(cleanup);

describe('<GlobalCoach />', () => {
  it('renders nothing when there is no actionable step project-wide', () => {
    coachMock.mockReturnValue([]);
    const { container } = render(<GlobalCoach t={LIGHT} />);
    expect(container.querySelector('[data-testid="global-coach"]')).toBeNull();
  });

  it('shows the single most-urgent move by default and reveals the rest on expand (ranked order)', () => {
    coachMock.mockReturnValue([
      cand({ entityId: 'e1', entityName: 'Sword', priority: 'fail' }),
      cand({ entityId: 'e2', entityName: 'Shield', catalogId: 'armor', catalogLabel: 'Armor', priority: 'drift' }),
      cand({ entityId: 'e3', entityName: 'Potion', catalogId: 'consumables', catalogLabel: 'Consumables', priority: 'pending' }),
    ]);
    const { container } = render(<GlobalCoach t={LIGHT} />);

    // Default: only the top item is shown; the expandable list is collapsed.
    expect(container.querySelector('[data-testid="global-coach-item-0-entity"]')?.textContent).toBe('Sword');
    expect(container.querySelector('[data-testid="global-coach-list"]')).toBeNull();

    // The disclosure counts the remaining items.
    const toggle = container.querySelector('[data-testid="global-coach-toggle"]') as HTMLElement;
    expect(toggle.textContent).toContain('2 more');

    fireEvent.click(toggle);
    const items = container.querySelectorAll('[data-testid="global-coach-list"] [data-entity]');
    expect(Array.from(items).map((n) => n.getAttribute('data-entity'))).toEqual(['e2', 'e3']);
    // rank order preserved: drift before pending
    expect(Array.from(items).map((n) => n.getAttribute('data-priority'))).toEqual(['drift', 'pending']);
  });

  it('names a few of the catalogs that failed and counts the rest, so an outage is one line and not a wall', () => {
    coachMock.mockReturnValue([]);
    failedMock.mockReturnValue(Array.from({ length: 35 }, (_, i) => ({ catalogId: `c${i}`, label: `Catalog ${i}`, error: 'HTTP 500' })));
    const { container } = render(<GlobalCoach t={LIGHT} />);
    const text = container.querySelector('[data-testid="global-coach-failed"]')!.textContent!;
    expect(text).toContain('35 catalogs (Catalog 0, Catalog 1, Catalog 2 and 32 more)');
    expect(text).toContain('HTTP 500');
    expect(text).not.toContain('Catalog 3,');
  });

  it('caps the expanded list at the top-N and offers a show-all expansion', () => {
    // 9 candidates → top row + 4 in the disclosure (TOP_N = 5) + 4 behind "show all".
    coachMock.mockReturnValue(
      Array.from({ length: 9 }, (_, i) => cand({ entityId: `e${i}`, entityName: `E${i}`, priority: 'pending' })),
    );
    const { container } = render(<GlobalCoach t={LIGHT} />);
    fireEvent.click(container.querySelector('[data-testid="global-coach-toggle"]') as HTMLElement);

    const shown = () => Array.from(container.querySelectorAll('[data-testid="global-coach-list"] [data-entity]'));
    expect(shown()).toHaveLength(4); // rows 1..4 — the rest are behind the expansion

    const showAll = container.querySelector('[data-testid="global-coach-show-all"]') as HTMLElement;
    // Nine PENDING candidates: none is a failed gate, so none is a blocker (the Matrix's
    // own word for 'at least one failed gate'). The control counts next steps.
    expect(showAll.textContent).toContain('Show all 9 next steps');
    expect(showAll.textContent).not.toMatch(/blocker/i);
    expect(showAll.textContent).toContain('4 more');

    fireEvent.click(showAll);
    expect(shown()).toHaveLength(8); // every candidate except the top row
    // and it collapses back
    fireEvent.click(container.querySelector('[data-testid="global-coach-show-all"]') as HTMLElement);
    expect(shown()).toHaveLength(4);
  });

  it('offers no show-all control when every candidate already fits in the top-N', () => {
    coachMock.mockReturnValue([cand({ entityId: 'e1' }), cand({ entityId: 'e2', priority: 'pending' })]);
    const { container } = render(<GlobalCoach t={LIGHT} />);
    fireEvent.click(container.querySelector('[data-testid="global-coach-toggle"]') as HTMLElement);
    expect(container.querySelector('[data-testid="global-coach-show-all"]')).toBeNull();
  });

  it('clicking an entry dispatches pendingNavigation to the exact catalog + entity + flagged step', () => {
    coachMock.mockReturnValue([
      cand({ entityId: 'e1', catalogId: 'items', stepIndex: 3 }),
      cand({ entityId: 'e2', catalogId: 'armor', catalogLabel: 'Armor', priority: 'pending', stepIndex: 1 }),
    ]);
    const { container } = render(<GlobalCoach t={LIGHT} />);

    // top item — the payload carries the flagged step so Baseline opens ON it (not step 0).
    fireEvent.click(container.querySelector('[data-testid="global-coach-item-0"]') as HTMLElement);
    expect(useOneShotLabStore.getState().pendingNavigation).toEqual({ catalogId: 'items', entityId: 'e1', stepIndex: 3 });

    // expand + click the second
    fireEvent.click(container.querySelector('[data-testid="global-coach-toggle"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-testid="global-coach-item-1"]') as HTMLElement);
    expect(useOneShotLabStore.getState().pendingNavigation).toEqual({ catalogId: 'armor', entityId: 'e2', stepIndex: 1 });
  });

  it('reserves its row with a loading state on first paint (an empty list is ALSO the pre-fetch state)', () => {
    coachMock.mockReturnValue([]);
    loadingMock.mockReturnValue(true);
    const { container } = render(<GlobalCoach t={LIGHT} />);

    // The bar exists from the first paint — it does not pop in later and shove the canvas.
    const bar = container.querySelector('[data-testid="global-coach"]') as HTMLElement;
    expect(bar).not.toBeNull();
    expect(bar.getAttribute('aria-busy')).toBe('true');
    expect(container.querySelector('[data-testid="global-coach-loading"]')).not.toBeNull();
    // …and it recommends nothing while it still knows nothing.
    expect(container.querySelector('[data-testid="global-coach-item-0"]')).toBeNull();
  });

  it('does not paint the loading placeholder in the failure colour (loading is not failed)', () => {
    coachMock.mockReturnValue([]);
    loadingMock.mockReturnValue(true);
    const { container } = render(<GlobalCoach t={LIGHT} />);
    const bar = container.querySelector('[data-testid="global-coach"]') as HTMLElement;
    expect(bar.style.borderLeft).not.toContain(LIGHT.bad);
  });

  it('keeps the failure colour on the bar when a catalog fetch failed and nothing is advised', () => {
    coachMock.mockReturnValue([]);
    failedMock.mockReturnValue([{ catalogId: 'items', label: 'Items', error: 'HTTP 500' }]);
    const { container } = render(<GlobalCoach t={LIGHT} />);
    const bar = container.querySelector('[data-testid="global-coach"]') as HTMLElement;
    expect(bar.style.borderLeft).toContain(LIGHT.bad);
  });

  it('drops the loading placeholder once the real recommendation lands', () => {
    coachMock.mockReturnValue([cand({ entityId: 'e1', entityName: 'Sword' })]);
    loadingMock.mockReturnValue(false);
    const { container } = render(<GlobalCoach t={LIGHT} />);
    expect(container.querySelector('[data-testid="global-coach-loading"]')).toBeNull();
    expect(container.querySelector('[data-testid="global-coach-item-0-entity"]')?.textContent).toBe('Sword');
  });

  it('names catalogs whose status could not be read instead of staying silent (failed fetch ≠ all clear)', () => {
    coachMock.mockReturnValue([]);
    failedMock.mockReturnValue([{ catalogId: 'items', label: 'Items', error: 'HTTP 500' }]);
    const { container } = render(<GlobalCoach t={LIGHT} />);

    // The bar renders (it would have been `null` before) and states the blind spot.
    expect(container.querySelector('[data-testid="global-coach"]')).not.toBeNull();
    const failed = container.querySelector('[data-testid="global-coach-failed"]') as HTMLElement;
    expect(failed.textContent).toContain('Items');
    expect(failed.textContent).toContain('HTTP 500');
    // And it does NOT invent a "start something" recommendation for the unreadable catalog.
    expect(container.querySelector('[data-testid="global-coach-item-0"]')).toBeNull();
  });

  it('does not claim NO catalog was read when only some failed (the rest were read and are clear)', () => {
    coachMock.mockReturnValue([]);
    failedMock.mockReturnValue([{ catalogId: 'items', label: 'Items', error: 'HTTP 500' }]);
    const { container } = render(<GlobalCoach t={LIGHT} />);
    const bar = container.querySelector('[data-testid="global-coach"]') as HTMLElement;
    // The hook reports failures, not a total — so the row may only speak for what loaded.
    expect(bar.textContent).not.toMatch(/no catalog status could be read/i);
    expect(container.querySelector('[data-testid="global-coach-empty"]')?.textContent).toMatch(/catalogs that could be read/i);
  });

  it('keeps each row\'s visible text inside its accessible name (WCAG 2.5.3 label in name)', () => {
    coachMock.mockReturnValue([
      cand({ entityId: 'e1', priority: 'fail', reason: 'price/power 1.43x out of band' }),
      cand({ entityId: 'e2', catalogId: 'armor', catalogLabel: 'Armor', entityName: 'Shield', priority: 'unproduced' }),
    ]);
    const { container } = render(<GlobalCoach t={LIGHT} />);
    fireEvent.click(container.querySelector('[data-testid="global-coach-toggle"]') as HTMLElement);
    const squash = (s: string) => s.replace(/\s+/g, '');
    for (const id of ['global-coach-item-0', 'global-coach-item-1']) {
      const btn = container.querySelector(`[data-testid="${id}"]`) as HTMLElement;
      const clone = btn.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
      expect(squash(btn.getAttribute('aria-label') ?? '')).toContain(squash(clone.textContent ?? ''));
    }
  });

  it('shows the concrete checker reason on a candidate that carries one (and falls back to the generic hint otherwise)', () => {
    coachMock.mockReturnValue([
      cand({ entityId: 'e1', priority: 'fail', reason: 'price/power 1.43x out of band' }),
      cand({ entityId: 'e2', catalogId: 'armor', catalogLabel: 'Armor', priority: 'unproduced' }), // no reason
    ]);
    const { container } = render(<GlobalCoach t={LIGHT} />);

    // top item (fail) surfaces the verbatim reason.
    expect(container.querySelector('[data-testid="global-coach-item-0-reason"]')?.textContent).toContain('price/power 1.43x out of band');

    // the unproduced item (no reason) renders no reason node — the generic honest hint stays in aria-label.
    fireEvent.click(container.querySelector('[data-testid="global-coach-toggle"]') as HTMLElement);
    expect(container.querySelector('[data-testid="global-coach-item-1-reason"]')).toBeNull();
    const item1 = container.querySelector('[data-testid="global-coach-item-1"]') as HTMLElement;
    expect(item1.getAttribute('aria-label')).toContain('not produced yet');
  });
});
