/** The 3D studio's own states: no blank screenshot, a word for a file with no mesh. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { StudioToolbar } from '@/components/studio-3d/StudioToolbar';
import { ViewportStatus } from '@/components/studio-3d/viewer/ViewportStatus';

afterEach(cleanup);

const toolbar = (modelReady: boolean) => (
  <StudioToolbar
    renderMode="textured" showGrid showAxes autoRotate={false} modelName="chair.glb" modelReady={modelReady}
    onFileLoad={vi.fn()} onRenderModeChange={vi.fn()} onToggleGrid={vi.fn()} onToggleAxes={vi.fn()}
    onToggleAutoRotate={vi.fn()} onScreenshot={vi.fn()}
  />
);
const shot = () => screen.getByRole('button', { name: /Screenshot/ }) as HTMLButtonElement;

describe('Screenshot', () => {
  it('waits until the named model is on screen', () => {
    const view = render(toolbar(false));
    expect(shot().disabled).toBe(true);
    view.rerender(toolbar(true));
    expect(shot().disabled).toBe(false);
  });
});

describe('a file with no mesh', () => {
  const status = (meshCount: number) => (
    <ViewportStatus loadState="loaded" loadError={null} modelName="walk.glb" modelUrl="/a.glb" meshCount={meshCount} />
  );
  it('says so in the viewport, and says nothing when there is one', () => {
    const view = render(status(0));
    expect(screen.getByRole('status').textContent).toMatch(/walk\.glb has no mesh/);
    view.rerender(status(1));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
