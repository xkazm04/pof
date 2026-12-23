/** An icon alone says little to a sighted user; its name was only in the accessibility tree. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
import { IconButton } from '@/components/layout-lab/ui/IconButton';

afterEach(cleanup);

describe('IconButton shows its name', () => {
  it('an icon button shows its name on keyboard focus', () => {
    render(<IconButton ariaLabel="Switch to Studio Dark theme">x</IconButton>);
    fireEvent.focus(screen.getByRole('button'));
    expect(screen.getByRole('tooltip').textContent).toBe('Switch to Studio Dark theme');
  });
});
