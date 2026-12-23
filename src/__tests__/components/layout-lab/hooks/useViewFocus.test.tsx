/** The focus follows a view change that removed the control that had it, and stays put otherwise. */
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { useViewFocus } from '@/components/layout-lab/hooks/useViewFocus';
import type { LabView, ProductionTab } from '@/components/layout-lab/hooks/useLabPrefs';

afterEach(cleanup);

/** The lab in small: the Cockpit has its own doors, the other views share a header with the view switch. */
function Lab({ view, tab = 'catalogs', fading }: { view: LabView; tab?: ProductionTab; fading?: boolean }) {
  useViewFocus(view, tab);
  return view === 'cockpit'
    ? <div id="lab-view" tabIndex={-1}><button key="door">Studio door</button></div>
    : <div key="lab"><button data-testid="lab-view-studio">Studio</button><button data-testid="lab-view-production">Production</button><button data-testid="lab-production-matrix">Matrix</button>
      <div id="lab-view" tabIndex={-1}>{tab === 'matrix' || fading ? <button key="cell">a cell</button> : <main key="canvas" id="lab-canvas" tabIndex={-1}><button>a step</button></main>}</div></div>;
}

it('goes to the pressed view, and to the Cockpit on the way back', () => {
  const { rerender } = render(<Lab view="cockpit" />);
  screen.getByText('Studio door').focus();
  rerender(<Lab view="studio" />);
  expect(document.activeElement).toBe(screen.getByTestId('lab-view-studio'));
  screen.getByTestId('lab-view-production').focus();
  rerender(<Lab view="production" />);
  expect(document.activeElement).toBe(screen.getByTestId('lab-view-production'));
  rerender(<Lab view="cockpit" />);
  expect(document.activeElement?.id).toBe('lab-view');
});

it('goes to the step a Matrix cell opened, and to the Matrix tab on the way back', () => {
  const { rerender } = render(<Lab view="production" tab="matrix" />);
  screen.getByText('a cell').focus();
  rerender(<Lab view="production" tab="catalogs" />);
  expect(document.activeElement?.id).toBe('lab-canvas');
  screen.getByText('a step').focus();
  rerender(<Lab view="production" tab="matrix" />);
  expect(document.activeElement).toBe(screen.getByTestId('lab-production-matrix'));
});

it('waits for a page that fades out first, and lets the owner go on meanwhile', async () => {
  const { rerender } = render(<Lab view="production" tab="matrix" />);
  screen.getByText('a cell').focus();
  rerender(<Lab view="production" tab="catalogs" fading />);
  expect(document.activeElement).toBe(screen.getByText('a cell'));
  rerender(<Lab view="production" tab="catalogs" />);
  await waitFor(() => expect(document.activeElement?.id).toBe('lab-canvas'));

  rerender(<Lab view="production" tab="matrix" />);
  screen.getByText('a cell').focus();
  rerender(<Lab view="production" tab="catalogs" fading />);
  screen.getByText('Studio').focus();
  rerender(<Lab view="production" tab="catalogs" />);
  await Promise.resolve();
  expect(document.activeElement).toBe(screen.getByText('Studio'));
});

it('takes no focus on a page nobody has touched', () => {
  const { rerender } = render(<Lab view="cockpit" />);
  rerender(<Lab view="production" />);
  expect(document.activeElement).toBe(document.body);
});
