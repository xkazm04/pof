// @vitest-environment jsdom
/** A note on text nobody can focus: part of the text for a screen reader, a bubble on hover and tap, never a tab stop. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Noted } from '@/components/ui/Noted';

afterEach(cleanup);

describe('Noted', () => {
  it('puts the note in the text and shows it on hover, without a tab stop or a box', () => {
    const { container } = render(<Noted note="Measured in the game"><span data-testid="t">12 m</span></Noted>);
    const t = screen.getByTestId('t');
    expect(t.textContent).toBe('12 m (Measured in the game)');
    expect(t.parentElement).toBe(container);
    expect(t.hasAttribute('tabindex')).toBe(false);
    fireEvent.pointerEnter(t);
    expect(screen.getByRole('tooltip').textContent).toBe('Measured in the game');
  });

  it('leaves the text alone when there is no note', () => {
    render(<Noted note={undefined}><span data-testid="t">12 m</span></Noted>);
    fireEvent.pointerEnter(screen.getByTestId('t'));
    expect(screen.getByTestId('t').outerHTML).toBe('<span data-testid="t">12 m</span>');
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
