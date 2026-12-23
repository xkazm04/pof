/** A model generated while the studio is open can be brought into the list without a page reload. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { AssetGallery } from '@/components/studio-3d/AssetGallery';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const asset = (name: string) => ({ name, sizeBytes: 1000, mtimeMs: 1, url: `/api/visual-gen/asset/${name}`, previewUrl: null });
const ok = (names: string[]) => ({ json: async () => ({ success: true, data: { assets: names.map(asset) } }) }) as Response;

describe('Refresh', () => {
  it('shows the new model, and keeps the list on screen meanwhile', async () => {
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(ok(['chair.glb']))
      .mockReturnValueOnce(new Promise<Response>((r) => { answer = r; })));
    render(<AssetGallery activeUrl={null} onPick={() => {}} />);
    await screen.findByText('chair.glb');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(screen.getByText('chair.glb')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Refreshing…' }) as HTMLButtonElement).disabled).toBe(true);
    answer(ok(['chair.glb', 'sword.glb']));
    expect(await screen.findByText('sword.glb')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
  });
});
