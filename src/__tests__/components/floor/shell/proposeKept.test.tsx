// @vitest-environment jsdom
/** The words of "Propose an area" outlive the menu and the page, per game, until the request is copied. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProposeMenu } from '@/components/floor/shell/ProposeMenu';

afterEach(() => { cleanup(); window.sessionStorage.clear(); vi.unstubAllGlobals(); });

const open = (id: string, onCopied = vi.fn()) => {
  render(<ProposeMenu at={{ left: 0, top: 0 }} game={{ id, title: id }} onClose={vi.fn()} onCopied={onCopied} />);
  return screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'The area to propose' });
};
const type = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: 'The area to propose' }), { target: { value } });

describe('the words of a proposed area', () => {
  it('come back for the same game only', () => {
    open('rtai');
    type('Photo mode');
    cleanup();
    expect(open('pof').value).toBe('');
    cleanup();
    expect(open('rtai').value).toBe('Photo mode');
  });

  it('are gone once copied', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => undefined) } });
    const copied = vi.fn();
    open('rtai', copied);
    type('Photo mode');
    fireEvent.click(screen.getByRole('button', { name: 'Copy request' }));
    await waitFor(() => expect(copied).toHaveBeenCalled());
    cleanup();
    expect(open('rtai').value).toBe('');
  });

  it('stay when the copy was refused', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => { throw new Error('no'); }) } });
    open('rtai');
    type('Photo mode');
    fireEvent.click(screen.getByRole('button', { name: 'Copy request' }));
    await screen.findByRole('alert');
    cleanup();
    expect(open('rtai').value).toBe('Photo mode');
  });
});
