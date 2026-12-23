import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';

afterEach(cleanup);

describe('InlineErrorRetry with a long message', () => {
  it('shows the whole message: it wraps, and nothing waits behind a mouse hint', () => {
    const message = `EACCES: permission denied, scandir ${'very/'.repeat(30)}deep`;
    render(<InlineErrorRetry message={message} onRetry={vi.fn()} />);
    const text = screen.getByText(message);
    expect(text.className).not.toContain('truncate');
    expect(text.className).toContain('[overflow-wrap:anywhere]');
    expect(text.hasAttribute('title')).toBe(false);
  });

  it('does not submit a surrounding form', () => {
    render(<InlineErrorRetry message="x" onRetry={vi.fn()} onDismiss={vi.fn()} />);
    for (const button of screen.getAllByRole('button')) {
      expect(button.getAttribute('type')).toBe('button');
    }
  });
});
