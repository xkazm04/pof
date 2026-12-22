import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

// Bridge connection is a side effect we don't exercise here.
vi.mock('@/hooks/usePofBridge', () => ({ usePofBridge: () => {} }));
vi.mock('@/components/layout-lab/LayoutLab', () => ({ LayoutLab: () => <div data-testid="layout-lab" /> }));

import { NewHome } from '@/components/layout-lab/NewHome';
import { useProjectStore } from '@/stores/projectStore';

afterEach(() => cleanup());

describe('NewHome has no setup gate', () => {
  it('renders the lab whether or not a legacy UE project was set up', () => {
    for (const isSetupComplete of [false, true]) {
      useProjectStore.setState({ isSetupComplete });
      render(<NewHome />);
      expect(screen.getByTestId('layout-lab')).toBeTruthy();
      cleanup();
    }
  });
});
