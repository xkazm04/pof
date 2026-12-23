/**
 * The 3D studio shows a local file on a local machine. It must not wait for, or break on, a file
 * from the internet. The canvas is a plain div here; the stubbed `Environment` behaves like drei's
 * while its preset HDR has not arrived: it suspends.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { render, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ loads: [] as string[], never: new Promise<never>(() => {}) }));
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({ GLTFLoader: class { load(url: string) { h.loads.push(url); } } }));
vi.mock('@react-three/fiber', () => ({ Canvas: ({ children }: { children: ReactNode }) => <div>{children}</div>, useThree: () => () => ({}) }));
vi.mock('@react-three/drei', () => ({
  Environment: ({ preset }: { preset?: string }) => { if (preset) throw h.never; return null; },
  OrbitControls: () => null, Grid: () => null, GizmoHelper: () => null, GizmoViewport: () => null, Center: () => null,
}));
vi.mock('@/components/studio-3d/viewer/StudioReflections', () => ({ StudioReflections: () => null }));

import { SceneViewer } from '@/components/studio-3d/viewer/SceneViewer';
import { describeLoadError } from '@/components/studio-3d/viewer/loadStatus';

beforeEach(() => { h.loads = []; vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the 3D studio without internet', () => {
  it('loads the model', () => {
    render(<SceneViewer modelUrl="/a.glb" renderMode="textured" showGrid showAxes autoRotate={false} />);
    expect(h.loads).toEqual(['/a.glb']);
  });
});

describe('a .gltf from the computer whose data is in other files', () => {
  const missing = new Error('THREE.GLTFLoader: Failed to load buffer "scene.bin".');
  it('says what to do, because the browser is given only the one file', () => {
    expect(describeLoadError(missing, { url: 'blob:http://localhost/1', name: 'scene.gltf' })).toMatch(/separate files.*\.glb/);
  });
  it('keeps the loader reason for every other failure', () => {
    expect(describeLoadError(missing, { url: '/api/visual-gen/asset/a.glb', name: 'a.glb' })).toContain('scene.bin');
    expect(describeLoadError(new Error('bad magic'), { url: 'blob:http://localhost/1', name: 'a.gltf' })).toBe('bad magic');
  });
});
