import { fireEvent, screen } from '@testing-library/react';

/** What the shared Tooltip says with the pointer over this element ('' for nothing). Two bubbles at once are an error. */
export function hintOf(el: Element): string {
  fireEvent.pointerEnter(el, { pointerType: 'mouse' });
  const text = screen.queryByRole('tooltip')?.textContent ?? '';
  fireEvent.pointerLeave(el, { pointerType: 'mouse' });
  return text;
}
