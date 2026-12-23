/** The focus follows a view change that removed the control that had it, and stays put otherwise. */
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { useViewFocus } from '@/components/layout-lab/hooks/useViewFocus';
import type { LabView } from '@/components/layout-lab/hooks/useLabPrefs';

afterEach(cleanup);

/** The lab in small: the Cockpit has its own doors, the other views share a header with the view switch. */
function Lab({ view }: { view: LabView }) {
  useViewFocus(view);
  return view === 'cockpit'
    ? <div id="lab-view" tabIndex={-1}><button key="door">Studio door</button></div>
    : <div key="lab"><button data-testid="lab-view-studio">Studio</button><button data-testid="lab-view-production">Production</button><div id="lab-view" tabIndex={-1} /></div>;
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

it('takes no focus on a page nobody has touched', () => {
  const { rerender } = render(<Lab view="cockpit" />);
  rerender(<Lab view="production" />);
  expect(document.activeElement).toBe(document.body);
});
