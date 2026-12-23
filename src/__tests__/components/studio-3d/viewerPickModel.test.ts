// @vitest-environment node
/** Choosing a model: what is kept from the last one, and what choosing the same one again does. */
import { describe, it, expect, beforeEach } from 'vitest';
import { useViewerStore } from '@/components/studio-3d/viewer/useViewerStore';

const A = '/api/visual-gen/asset/a.glb';
const B = '/api/visual-gen/asset/b.glb';

describe('useViewerStore.setModel', () => {
  const s = () => useViewerStore.getState();
  beforeEach(() => s().reset());
  const stats = { triangles: 1, meshes: 1 } as never;

  it('does not grade the next model by the class and size stated for the last one', () => {
    s().setModel(A, 'a.glb');
    s().setAssetClass('character');
    s().setTargetExtentM(1.8);
    s().setModel(B, 'b.glb');
    expect(s()).toMatchObject({ assetClass: null, targetExtentM: null });
  });

  it('picking the model already on screen changes nothing, so it cannot hang on loading', () => {
    s().setModel(A, 'a.glb');
    s().setAssetClass('prop');
    s().reportLoaded(A, stats);
    s().setModel(A, 'a.glb');
    expect(s()).toMatchObject({ loadState: 'loaded', stats, assetClass: 'prop' });
  });

  it('picking a model that failed tries it again', () => {
    s().setModel(A, 'a.glb');
    s().reportLoadError(A, 'HTTP 500');
    const before = s().loadAttempt;
    s().setModel(A, 'a.glb');
    expect(s().loadState).toBe('loading');
    expect(s().loadAttempt).toBeGreaterThan(before);
  });
});
