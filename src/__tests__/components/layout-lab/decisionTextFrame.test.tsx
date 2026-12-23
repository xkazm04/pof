/** A text frame (a lane's TTK table) is read on first open, not on mount, and a failed read says why. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock', variable: 'font-var' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

import { DecisionMediaItem } from '@/components/layout-lab/game/decisions/decisionMedia';
import { LIGHT } from '@/components/layout-lab/theme';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const media = { kind: 'text' as const, name: 'ttk.md', url: '/api/x/media?ask=a&opt=A&n=0' };

describe('DecisionMediaItem text frame', () => {
  it('fetches the table only when opened, then shows it', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: () => Promise.resolve('| pistol | 0.08 |') });
    vi.stubGlobal('fetch', fetchMock);
    const { container } = render(<DecisionMediaItem t={LIGHT} media={media} />);
    expect(fetchMock).not.toHaveBeenCalled();
    const details = container.querySelector('details') as HTMLDetailsElement;
    details.open = true;
    fireEvent(details, new Event('toggle'));
    await waitFor(() => expect(screen.getByTestId('decision-text').textContent).toBe('| pistol | 0.08 |'));
    expect(fetchMock).toHaveBeenCalledWith(media.url);
  });

  it('says why when the file cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    const { container } = render(<DecisionMediaItem t={LIGHT} media={media} />);
    const details = container.querySelector('details') as HTMLDetailsElement;
    details.open = true;
    fireEvent(details, new Event('toggle'));
    await waitFor(() => expect(container.textContent).toContain('HTTP 404'));
  });

  it('a file that loads on the second try shows its text, not the old error', async () => {
    // By state, not by call: setting `open` sends a toggle of its own, so the first opening may ask twice.
    let up = false;
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(up ? { ok: true, text: () => Promise.resolve('row one') } : { ok: false, status: 503 })));
    const { container } = render(<DecisionMediaItem t={LIGHT} media={media} />);
    const details = container.querySelector('details') as HTMLDetailsElement;
    const open = (on: boolean) => { details.open = on; fireEvent(details, new Event('toggle')); };
    open(true);
    await waitFor(() => expect(container.textContent).toContain('HTTP 503'));
    up = true;
    open(false);
    open(true);
    await waitFor(() => expect(container.textContent).toContain('row one'));
    expect(container.textContent).not.toContain('HTTP 503');
  });
});

describe('DecisionMediaItem clip still being written', () => {
  it('a clip that fails to load offers Retry, which asks again with a fresh URL', () => {
    const clip = { kind: 'video' as const, name: 'waves.mp4', url: '/api/x/media?ask=a&opt=A&n=1' };
    const { container } = render(<DecisionMediaItem t={LIGHT} media={clip} />);
    fireEvent.error(container.querySelector('video') as HTMLVideoElement);
    expect(container.textContent).toContain('the file did not load');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(container.querySelector('video')?.getAttribute('src')).toBe(`${clip.url}&retry=1`);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});
