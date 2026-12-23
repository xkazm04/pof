/** The list floats on the lab's own elevation token, which each theme sets. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
import { SearchCombobox } from '@/components/layout-lab/ui/SearchCombobox';

afterEach(cleanup);

describe('SearchCombobox elevation', () => {
  it('the search list takes its shadow from the theme', () => {
    const { container } = render(<SearchCombobox search={() => [{ key: 'a', label: 'A', payload: 1 }]} onSelect={() => {}} placeholder="p" ariaLabel="a" idPrefix="x" />);
    const input = screen.getByTestId('x-input');
    fireEvent.focus(input); fireEvent.change(input, { target: { value: 'a' } });
    expect(container.querySelector('[role="listbox"]')!.parentElement!.getAttribute('style')).toContain('var(--lab-elev-2)');
  });
});
