/**
 * What the 3D studio does when one model replaces another. The loader is stubbed: a test decides
 * when a file "arrives". Nothing here needs WebGL.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import * as THREE from 'three';

const h = vi.hoisted(() => ({ loads: [] as { url: string; done: (gltf: unknown) => void; fail: (e: unknown) => void }[] }));
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    load(url: string, done: (g: unknown) => void, _p: unknown, fail: (e: unknown) => void) { h.loads.push({ url, done, fail }); }
  },
}));

import { LoadedModel } from '@/components/studio-3d/viewer/SceneViewer';
import { useViewerStore } from '@/components/studio-3d/viewer/useViewerStore';

const A = '/api/visual-gen/asset/a.glb';
const B = '/api/visual-gen/asset/b.glb';

function file() {
  const map = new THREE.Texture();
  const material = new THREE.MeshStandardMaterial({ map });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  const scene = new THREE.Group();
  scene.add(mesh);
  const freed = { geometry: vi.spyOn(mesh.geometry, 'dispose'), material: vi.spyOn(material, 'dispose'), texture: vi.spyOn(map, 'dispose') };
  return { gltf: { scene, animations: [] }, mesh, material, freed };
}

beforeEach(() => { h.loads = []; useViewerStore.getState().reset(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the next model', () => {
  it('opens in the render mode the toolbar shows', () => {
    const f = file();
    render(<LoadedModel url={A} renderMode="wireframe" />);
    act(() => h.loads[0].done(f.gltf));
    expect(f.mesh.material).toMatchObject({ wireframe: true });
  });

  it('frees the geometry, material and textures of the model it replaces', () => {
    const first = file();
    const view = render(<LoadedModel url={A} renderMode="solid" />);
    act(() => h.loads[0].done(first.gltf));
    view.rerender(<LoadedModel url={B} renderMode="solid" />);
    for (const spy of Object.values(first.freed)) expect(spy).toHaveBeenCalled();

    const second = file();
    act(() => h.loads[1].done(second.gltf));
    expect(second.freed.geometry).not.toHaveBeenCalled();
    view.unmount();
    for (const spy of Object.values(second.freed)) expect(spy).toHaveBeenCalled();
  });

  it('frees a file that arrives after the user moved on', () => {
    const late = file();
    const view = render(<LoadedModel url={A} renderMode="textured" />);
    view.rerender(<LoadedModel url={B} renderMode="textured" />);
    act(() => h.loads[0].done(late.gltf));
    expect(late.freed.geometry).toHaveBeenCalled();
  });
});
