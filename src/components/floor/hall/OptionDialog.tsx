'use client';

/** One option, whole: its full text, its play button and every file it holds. */
import { useState } from 'react';
import type { Variant } from './docket';
import { Icon } from './Icon';
import { OptionFilesView } from './OptionFilesView';
import { OverlayDialog } from './OverlayDialog';
import { PlayDialog } from './PlayDialog';
import { Prose } from './Prose';
import { useOptionDetail } from './useOptionDetail';
import p from './Player.module.css';
import ui from './ui.module.css';

export function OptionDialog({ v, onClose }: { v: Variant; onClose: () => void }) {
  const gameId = v.gameId;
  const state = useOptionDetail(gameId, v.id);
  const [playing, setPlaying] = useState(false);
  const d = state.at === 'ready' ? state.data : undefined;
  return (
    <OverlayDialog title={`${v.ref} · the whole option`} wide bodyClass={p.body} testId="hall-option" onClose={onClose}>
      <div className={p.whole}>
        <h3>{v.summary}</h3>
        {d?.entry ? <button type="button" className={`${ui.btn} ${ui.primary} ${p.start}`} onClick={() => setPlaying(true)}><Icon name="play" size={15} /> Play</button> : null}
        {state.at === 'loading' ? <p role="status">Reading the option…</p> : null}
        {state.at === 'failed' ? <p role="alert">The option could not be read: {state.why}</p> : null}
        <Prose text={d ? d.body : v.body} />
        {d ? <OptionFilesView gameId={gameId} files={d.files} unshown={d.unshown} /> : null}
      </div>
      {playing && d?.entry ? <PlayDialog plays={[{ id: v.id, label: v.ref, src: d.entry }]} onClose={() => setPlaying(false)} /> : null}
    </OverlayDialog>
  );
}
