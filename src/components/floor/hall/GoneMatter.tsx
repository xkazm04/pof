/**
 * In the matter's place when the Hall does not have what was named: a link to something that is gone, or the open item
 * leaving in a refresh. Nothing takes its place by itself, so there is no reply bar and no key answers. Said only once a
 * read made after the link has no such item (`useGone`); words typed for it are shown, to be copied.
 */
import type { HallKind } from '@/lib/floor/url';
import type { Draft } from './reply';
import type { GoneState } from './useGone';
import { Icon } from './Icon';
import hall from './HallApp.module.css';
import w from './Work.module.css';
import ui from './ui.module.css';

const NAMES: Record<HallKind, string> = { decision: 'decision', exploration: 'exploration', voice: 'voice casting', operation: 'piece of work', section: 'section' };

export interface GoneMatterProps {
  kind: HallKind;
  state: GoneState;
  draft?: Draft;
  onQueue: () => void;
  onAgain: () => void;
  /** Only where the matter hides the list (a phone). */
  onList?: () => void;
}

export function GoneMatter({ kind, state, draft, onQueue, onAgain, onList }: GoneMatterProps) {
  const words = draft ? [draft.note, ...Object.values(draft.notes)].map((t) => t.trim()).filter(Boolean).join('\n\n') : '';
  const title = state === 'gone' ? `This ${NAMES[kind]} is not here any more` : state === 'looking' ? `Looking for this ${NAMES[kind]}\u2026` : `This ${NAMES[kind]} can not be checked yet`;
  return (
    <div className={w.empty} role="status" data-role="hall-gone" data-state={state}>
      {onList ? <button type="button" className={`${ui.btn} ${ui.bordered}`} data-role="hall-to-list" onClick={onList}><Icon name="back" size={16} /> All items</button> : null}
      <h2 id="hall-question" tabIndex={-1} className={hall.title}>{title}</h2>
      {state === 'unread' ? <p>The Hall could not be read just now.</p> : null}
      {state === 'unread' ? <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onAgain}>Check again</button> : null}
      {words ? (
        <>
          <p>What you typed for it was not sent. It is kept in this tab; copy it if you need it.</p>
          <textarea className={w.kept} readOnly rows={4} aria-label="What you typed" value={words} />
        </>
      ) : null}
      <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onQueue}>See what waits for you</button>
    </div>
  );
}
