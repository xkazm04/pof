'use client';
// The shelf's one window: its bar (Back to the scene below, the title, Close) and the top scene.
import { useEffect, type MouseEvent } from 'react';
import type { Catalog } from '../format';
import { Icon } from '../icons';
import type { RealGame, ShelfGame, Stage } from '../types';
import { PlayScene } from './PlayScene';
import { CertScene, DevScene, DobScene, GameScene, ZoomScene } from './scenes';
import { LAYER_TITLES, type LayerActions } from './types';
import type { LayerStack } from './useLayerStack';

export interface LayerDialogProps {
  readonly layers: LayerStack;
  readonly stage: Stage;
  readonly catalog: Catalog;
  readonly games: ReadonlyMap<string, ShelfGame>;
  readonly real: RealGame;
  readonly onTag: (tag: string) => void;
  readonly onAdult: () => void;
}

export function LayerDialog({ layers, stage, catalog, games, real, onTag, onAdult }: LayerDialogProps) {
  const { stack, dialog, back, close, retarget } = layers;
  const current = stack.at(-1);
  const below = stack.at(-2);

  const act: LayerActions = {
    open: layers.open,
    back,
    frame: (i) => retarget(String(i)),
    tag: onTag,
  };

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      back();
    };
    // Chrome may close a dialog on a second Escape without asking; keep the stack in step with it.
    const onClose = () => {
      if (d.dataset.view) close(false);
    };
    d.addEventListener('cancel', onCancel);
    d.addEventListener('close', onClose);
    return () => {
      d.removeEventListener('cancel', onCancel);
      d.removeEventListener('close', onClose);
    };
  }, [dialog, back, close]);

  // The studio visit steps through its frames with the arrow keys.
  const realIndex = current?.key === 'real' ? Number(current.arg) : -1;
  useEffect(() => {
    if (realIndex < 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      const n = real.art.length;
      retarget(String((realIndex + (e.key === 'ArrowRight' ? 1 : -1) + n) % n));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [realIndex, real.art.length, retarget]);

  const onBackdrop = (e: MouseEvent<HTMLDialogElement>) => {
    const d = dialog.current;
    if (!d || e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) back();
  };

  let scene = null;
  if (current) {
    const g = games.get(current.arg);
    switch (current.key) {
      case 'game':
        if (g) scene = <GameScene game={g} catalog={catalog} stage={stage} act={act} />;
        break;
      case 'cert':
        if (g) scene = <CertScene game={g} catalog={catalog} act={act} />;
        break;
      case 'play':
        if (g) scene = <PlayScene key={g.id} game={g} act={act} />;
        break;
      case 'real':
        scene = <DevScene real={real} index={Number(current.arg)} act={act} />;
        break;
      case 'zoom':
        scene = <ZoomScene game={g} real={real} index={Number(current.arg)} />;
        break;
      case 'dob':
        scene = <DobScene act={act} onAdult={onAdult} />;
        break;
    }
  }

  return (
    <dialog ref={dialog} aria-label="Poof" onClick={onBackdrop}>
      {current && (
        <>
          <div className="layer-nav">
            <button type="button" className="go-back" onClick={back}>
              <Icon name="left" />
              {below ? LAYER_TITLES[below.key] : 'Back'}
            </button>
            <span>{LAYER_TITLES[current.key]}</span>
            <button type="button" title="Close window" aria-label="Close window" onClick={() => close(true)}>
              <Icon name="close" size={20} />
            </button>
          </div>
          <div className="layer-body" key={`${stack.length}:${current.key}:${current.arg}`}>
            {scene}
          </div>
        </>
      )}
    </dialog>
  );
}
