/** A model file dropped on the 3D studio opens there. Without a handler the browser leaves the page for the file. */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
vi.mock('next/dynamic', () => ({ default: () => () => null }));
import { Studio3D } from '@/components/studio-3d/Studio3D';
import { useViewerStore } from '@/components/studio-3d/viewer/useViewerStore';

const drop = (name: string) => {
  const dataTransfer = { files: [new File(['x'], name)], types: ['Files'] };
  const main = screen.getByRole('main');
  return { over: fireEvent.dragOver(main, { dataTransfer }), dropped: fireEvent.drop(main, { dataTransfer }) };
};

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true, data: { assets: [] } }) }) as unknown as Response));
  URL.createObjectURL = vi.fn(() => 'blob:local');
  URL.revokeObjectURL = vi.fn();
  useViewerStore.getState().reset();
  render(<Studio3D />);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('dropping a file on the viewport', () => {
  it('opens a model and keeps the page', () => {
    // fireEvent returns false when the handler stopped the browser's own action.
    expect(drop('Chair.GLB')).toEqual({ over: false, dropped: false });
    expect(useViewerStore.getState()).toMatchObject({ modelUrl: 'blob:local', modelName: 'Chair.GLB' });
  });

  it('says which files it takes when the file is something else', () => {
    drop('notes.txt');
    expect(useViewerStore.getState().modelUrl).toBeNull();
    expect(screen.getByText(/notes\.txt is not a model.*\.glb or \.gltf/)).toBeTruthy();
    drop('chair.glb');
    expect(screen.queryByText(/is not a model/)).toBeNull();
  });
});
