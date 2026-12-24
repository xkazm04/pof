'use client';

/** The player: one option large, or two side by side where the window is wide enough (else one under the other). */
import { OverlayDialog } from './OverlayDialog';
import { PlayFrame } from './PlayFrame';
import p from './Player.module.css';
import ui from './ui.module.css';

export interface Playable { id: string; label: string; src: string }

export function PlayDialog({ plays, onClose }: { plays: Playable[]; onClose: () => void }) {
  return (
    <OverlayDialog title={plays.length > 1 ? `Playing ${plays.map((x) => x.label).join(' and ')}` : `Playing ${plays[0]?.label ?? ''}`} wide bodyClass={p.body} testId="hall-player" onClose={onClose}>
      <div className={p.panes} data-many={plays.length > 1 || undefined}>
        {plays.map((x) => <PlayFrame key={x.id} src={x.src} label={x.label} />)}
      </div>
      <div className={p.foot}>
        <span className={ui.by}>Keys go to the page while you are in it. Click outside it, or press Tab to reach Close.</span>
        <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onClose}>Close the player</button>
      </div>
    </OverlayDialog>
  );
}
