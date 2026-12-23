// @vitest-environment jsdom
/**
 * A Produce clicked before the list of generated art has answered: it used to build its candidates from the empty
 * list and record colour swatches while the real art was on disk. It is kept until the read has answered.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useCallback } from 'react';
import { useGenerativeStep } from '@/components/layout-lab/steps/shared/useGenerativeStep';
import { useGeneratedImageAssets } from '@/components/layout-lab/steps/shared/useGeneratedImageAssets';
import { useGeneratedMeshAssets } from '@/components/layout-lab/steps/shared/useGeneratedMeshAssets';
import { useLabPipelineStore } from '@/components/layout-lab/labPipelineStore';
import { imageGalleryCandidates } from '@/lib/catalog/imageGalleryCandidates';

let answer: (body: unknown) => void = () => {};
beforeEach(() => {
  useLabPipelineStore.setState({ byEntity: {} });
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => {
    answer = (body) => resolve({ ok: true, status: 200, json: async () => body });
  })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const ICON = { name: 'vfx_Icon_2D_Art.jpg', url: '/api/visual-gen/icon/vfx_Icon_2D_Art.jpg' };
const MATCH = { catalogId: 'vfx', step: 'Icon 2D Art' };

function useStep({ id }: { id: string }) {
  const read = useGeneratedImageAssets(true, MATCH);
  const build = useCallback((dir: string, seq: number) => imageGalleryCandidates('selected', 4, read.assets, dir, seq), [read.assets]);
  return useGenerativeStep(id, 'Icon 2D Art', build, undefined, read.loading);
}
const batches = (r: { current: ReturnType<typeof useStep> }) => r.current.history.batches;

describe('a produce while the generated art is still being read', () => {
  it('waits, then records the art that was on disk', async () => {
    const { result } = renderHook(useStep, { initialProps: { id: 'v1' } });
    act(() => result.current.generate('warmer', 'the prompt'));
    expect(batches(result)).toEqual([]);
    expect(result.current.waiting).toBe(true);
    await act(async () => { answer({ success: true, data: { icons: [ICON] } }); });
    expect(batches(result).length).toBe(1);
    expect(batches(result)[0].direction).toBe('warmer');
    expect(batches(result)[0].candidates.some((c) => c.imageUrl === ICON.url)).toBe(true);
    expect(result.current.waiting).toBe(false);
  });

  it('runs after a failed read too, so the click is never lost', async () => {
    const { result } = renderHook(useStep, { initialProps: { id: 'v1' } });
    act(() => result.current.generate('warmer', 'the prompt'));
    await act(async () => { answer({ success: false, error: 'locked' }); });
    expect(batches(result).length).toBe(1);
  });

  it('is dropped when another entity was opened meanwhile', async () => {
    const { result, rerender } = renderHook(useStep, { initialProps: { id: 'v1' } });
    act(() => result.current.generate('warmer', 'the prompt'));
    rerender({ id: 'v2' });
    expect(result.current.waiting).toBe(false);
    await act(async () => { answer({ success: true, data: { icons: [ICON] } }); });
    expect(useLabPipelineStore.getState().byEntity).toEqual({});
  });
});

describe('loading', () => {
  it('is false when nothing is read, and ends with the answer', async () => {
    expect(renderHook(() => useGeneratedImageAssets(false, MATCH)).result.current.loading).toBe(false);
    expect(renderHook(() => useGeneratedImageAssets(true, null)).result.current.loading).toBe(false);
    expect(renderHook(() => useGeneratedMeshAssets(false)).result.current.loading).toBe(false);
    const mesh = renderHook(() => useGeneratedMeshAssets(true));
    expect(mesh.result.current.loading).toBe(true);
    await act(async () => { answer({ success: true, data: { assets: [] } }); });
    expect(mesh.result.current.loading).toBe(false);
  });
});
