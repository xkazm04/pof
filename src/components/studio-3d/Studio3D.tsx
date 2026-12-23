'use client';

import { useCallback, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { labFontVars } from '@/components/layout-lab/fonts';
import { LIGHT } from '@/components/layout-lab/theme';
import { useViewerStore } from '@/components/studio-3d/viewer/useViewerStore';
import { AssetGallery } from './AssetGallery';
import { StudioToolbar } from './StudioToolbar';
import { StudioInspector } from './StudioInspector';
import type { GeneratedAsset } from '@/lib/visual-gen/generated-assets';
import { HOME_RETURN } from '@/lib/shell/surfaces';
import { useViewportAtLeast } from '@/hooks/useViewportWidth';

/** The two rails take 520 px. Below this width they go above and below the viewport, and the page scrolls. */
const SIDE_BY_SIDE_MIN_WIDTH = 760;

// Three.js needs the browser — never SSR the canvas.
const SceneViewer = dynamic(
  () => import('@/components/studio-3d/viewer/SceneViewer').then((m) => ({ default: m.SceneViewer })),
  { ssr: false },
);

// Blueprint floor-grid line color, sourced from the lab theme (a concrete hex —
// three.js can't read CSS vars). LIGHT.gridLine is non-null for the Blueprint theme.
const BLUEPRINT_GRID = LIGHT.gridLine ?? undefined;

/** Blueprint-themed 3D studio: gallery rail · viewport · inspector, locked to the
 *  lab's Blueprint (light) theme via data-theme + --lab-* tokens. */
export function Studio3D() {
  const modelUrl = useViewerStore((s) => s.modelUrl);
  const modelName = useViewerStore((s) => s.modelName);
  const renderMode = useViewerStore((s) => s.renderMode);
  const showGrid = useViewerStore((s) => s.showGrid);
  const showAxes = useViewerStore((s) => s.showAxes);
  const autoRotate = useViewerStore((s) => s.autoRotate);
  const modelReady = useViewerStore((s) => s.loadState === 'loaded');
  const setModel = useViewerStore((s) => s.setModel);
  const setRenderMode = useViewerStore((s) => s.setRenderMode);
  const toggleGrid = useViewerStore((s) => s.toggleGrid);
  const toggleAxes = useViewerStore((s) => s.toggleAxes);
  const toggleAutoRotate = useViewerStore((s) => s.toggleAutoRotate);

  const stacked = !useViewportAtLeast(SIDE_BY_SIDE_MIN_WIDTH);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const onPick = useCallback((a: GeneratedAsset) => setModel(a.url, a.name), [setModel]);
  const onFileLoad = useCallback((url: string, name: string) => setModel(url, name), [setModel]);
  const [dropNote, setDropNote] = useState<string | null>(null);
  // Without these two the browser leaves the studio to open the dropped file itself.
  const onDragOver = useCallback((e: React.DragEvent) => { e.preventDefault(); }, []);
  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) { setDropNote(`${file.name} is not a model. Drop a .glb or .gltf file.`); return; }
    setDropNote(null);
    onFileLoad(URL.createObjectURL(file), file.name);
  }, [onFileLoad]);
  const onScreenshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${modelName?.replace(/\.[^.]+$/, '') ?? 'viewport'}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }, [modelName]);

  return (
    <div
      data-theme="blueprint"
      data-lab-root=""
      className={labFontVars}
      style={{ display: 'flex', height: '100vh', overflowY: stacked ? 'auto' : undefined, flexDirection: 'column', background: 'var(--lab-bg)', color: 'var(--lab-ink)', fontFamily: 'var(--lab-font-body)' }}
    >
      <header style={{ display: 'flex', alignItems: 'center', gap: 'var(--lab-s1) var(--lab-s3)', flexWrap: 'wrap', minHeight: 44, flexShrink: 0, padding: 'var(--lab-s2) var(--lab-s4)', boxSizing: 'border-box', borderBottom: '1px solid var(--lab-line)', background: 'var(--lab-panel)' }}>
        <h1 style={{ margin: 0, fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xs)', fontWeight: 400, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--lab-ink)' }}>PoF · 3D Studio</h1>
        <span style={{ fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-muted)' }}>preview generated assets before Unreal</span>
        {/* The studio is a full-page jump FROM the lab and had no way back — the only
            exit was the browser's own Back button. Same accessible name as /status. */}
        <a
          href={HOME_RETURN.href}
          className="focus-ring"
          aria-label={HOME_RETURN.ariaLabel}
          style={{ marginLeft: 'auto', fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-ink)', textDecoration: 'underline', textUnderlineOffset: 3, whiteSpace: 'nowrap' }}
        >
          {HOME_RETURN.label}
        </a>
      </header>
      <div data-testid="studio-3d-body" style={stacked ? { display: 'flex', flexDirection: 'column', flexShrink: 0 } : { display: 'flex', flex: 1, minHeight: 0 }}>
        <AssetGallery stacked={stacked} activeUrl={modelUrl} onPick={onPick} />
        <main aria-label="3D viewport" onDragOver={onDragOver} onDrop={onDrop} style={{ display: 'flex', ...(stacked ? { height: '70vh', flexShrink: 0 } : { flex: 1 }), minWidth: 0, flexDirection: 'column' }}>
          <StudioToolbar
            renderMode={renderMode} showGrid={showGrid} showAxes={showAxes} autoRotate={autoRotate}
            modelName={modelName} modelReady={modelReady} onFileLoad={onFileLoad} onRenderModeChange={setRenderMode}
            onToggleGrid={toggleGrid} onToggleAxes={toggleAxes} onToggleAutoRotate={toggleAutoRotate}
            onScreenshot={onScreenshot}
          />
          <div role="status" style={{ fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-bad)', padding: dropNote ? 'var(--lab-s2) var(--lab-s4) 0' : 0 }}>{dropNote}</div>
          <div style={{ flex: 1, minHeight: 0, padding: 'var(--lab-s2)' }}>
            <SceneViewer
              modelUrl={modelUrl} renderMode={renderMode} showGrid={showGrid} showAxes={showAxes} autoRotate={autoRotate}
              canvasRef={canvasRef} gridColor={BLUEPRINT_GRID} backgroundColor="var(--lab-bg)"
            />
          </div>
        </main>
        <StudioInspector stacked={stacked} modelName={modelName} />
      </div>
    </div>
  );
}
