import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

// The page's guard is what is under test, not the lab: the lab is a stub.
vi.mock('@/components/layout-lab/NewHome', () => ({ NewHome: () => <div data-testid="ecw-shell">ecw</div> }));

import Home from '@/app/page';
import { useOneShotJobStore } from '@/stores/oneShotJobStore';
import { useCLIPanelStore } from '@/components/cli/store/cliPanelStore';

function dispatchBeforeUnload(): Event {
  const ev = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(ev);
  return ev;
}

const releases: Array<() => void> = [];

afterEach(() => {
  cleanup();
  while (releases.length) releases.pop()!();
  useOneShotJobStore.setState({ phase: 'idle' });
  useCLIPanelStore.setState({ sessions: {} });
  localStorage.clear();
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
});

describe('useLeaveGuard — one root guard above the lab', () => {
  it('the DEFAULT (lab) shell guards unload while a one-shot run is in flight', () => {
    window.history.replaceState({}, '', '/');
    const { getByTestId } = render(<Home />);
    expect(getByTestId('ecw-shell')).toBeTruthy();
    useOneShotJobStore.setState({ phase: 'running' });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);
  });

  it('[guard] nothing in flight -> no prompt; the page registers exactly ONE beforeunload listener', () => {
    const add = vi.spyOn(window, 'addEventListener');
    render(<Home />);
    expect(dispatchBeforeUnload().defaultPrevented).toBe(false);
    const unloadListeners = add.mock.calls.filter(([type]) => type === 'beforeunload');
    expect(unloadListeners).toHaveLength(1);
  });

  it('[guard] a running CLI session still prompts', () => {
    render(<Home />);
    useCLIPanelStore.setState({ sessions: { t1: { isRunning: true, label: 'Terminal 1' } as never } });
    expect(dispatchBeforeUnload().defaultPrevented).toBe(true);
  });
});

