'use client';

/** Under an option: who made it (once that may be said), Play what runs, open what the tile can not hold, and say when a file can not be shown. */
import { useState } from 'react';
import { picturesOf, type Variant } from './docket';
import { Icon } from './Icon';
import { OptionDialog } from './OptionDialog';
import { PlayDialog } from './PlayDialog';
import { count } from './format';
import p from './Player.module.css';
import ui from './ui.module.css';

/** The option has more than its tile shows: text, further files, a sound or a model, or a file to explain. */
const hasMore = (v: Variant) => !!v.longer || !!v.unshown
  || (v.holds ?? 0) > (picturesOf(v).length ? 1 : 0) + (v.clip ? 1 : 0);

export function OptionActions({ v }: { v: Variant }) {
  const [open, setOpen] = useState<'play' | 'all'>();
  const more = hasMore(v);
  if (!v.entry && !more && !v.maker) return null;
  return (
    <div className={p.actions} data-role="hall-option-actions">
      {v.entry ? <button type="button" className={`${ui.btn} ${ui.bordered}`} aria-label={`Play ${v.ref}`} onClick={() => setOpen('play')}><Icon name="play" size={14} /> Play</button> : null}
      {more ? <button type="button" className={`${ui.btn} ${ui.bordered}`} aria-label={`Open all of ${v.ref}`} onClick={() => setOpen('all')}><Icon name="file" size={14} /> {v.holds && v.holds > 1 ? `All ${count(v.holds, 'file')}` : v.longer ? 'Read all' : 'Open'}</button> : null}
      {v.maker ? <span className={ui.by}>{v.maker}</span> : null}
      {v.unshown ? <span className={ui.by}>{count(v.unshown, 'file')} can not be shown</span> : null}
      {open === 'play' && v.entry ? <PlayDialog plays={[{ id: v.id, label: v.ref, src: v.entry }]} onClose={() => setOpen(undefined)} /> : null}
      {open === 'all' ? <OptionDialog v={v} onClose={() => setOpen(undefined)} /> : null}
    </div>
  );
}
