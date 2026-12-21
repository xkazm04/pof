'use client';

/**
 * `?`: every key that works in the open view, and what the marks on it mean. The keys come from the keymap registry,
 * less anything the view has not wired (`liveKeys`), so the list cannot drift from what a press does. On the plan the
 * marks are the honesty drawings, the bar and the step ladder; in a room or on a record they are the coverage states.
 */
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import k from '../keys/Keys.module.css';
import { liveKeys, shortcutsFor, useFloorKeys } from '../keys';
import { DemoTag, KEY_BAR, KEY_STEPS, SegBar, Skyline, Swatch } from '../plan/bars';
import { STATE_MEANS } from './Footer';
import { AREA_STATE, AREA_STATES, COVERAGE_STATE, COVERAGE_STATES, type CoverageState } from '@/lib/floor/states';
import { BUILT_IN_GAME_IDS } from '@/lib/games/types';
import { useGamesList } from '@/stores/gamesListStore';

const Mark = ({ mark, name, children }: { mark: ReactNode; name: string; children: ReactNode }) => (
  <div><dt>{mark}</dt><dd><b>{name}</b>: {children}</dd></div>
);

function PlanMarks() {
  return (
    <section aria-label="What the marks mean">
      <h3>Rooms</h3>
      <dl className={k.marks}>
        {AREA_STATES.map((s) => <Mark key={s} mark={<Swatch state={s} className={k.sw} />} name={AREA_STATE[s].word}>{STATE_MEANS[s]}</Mark>)}
        <Mark mark={<Swatch state="needs" className={k.sw} />} name="Needs you">a problem only you can move</Mark>
        <Mark mark={<Swatch state="held" className={k.sw} />} name="Agent holds">a recorded problem an agent is on</Mark>
      </dl>
      <h3>Inside a room</h3>
      <dl className={k.marks}>
        <Mark mark={<SegBar p={KEY_BAR} />} name="Bar">solid is done, hatched is in progress, empty is to do</Mark>
        <Mark mark={<Skyline steps={KEY_STEPS} />} name="Steps">one column per production step, taller is further along; the dashed line is proven, hatched is blocked, hollow was never checked</Mark>
        <Mark mark={<DemoTag />} name="Demo">invented agents, shown only when you turn them on</Mark>
      </dl>
    </section>
  );
}

const COVER_MEANS: Readonly<Record<CoverageState, string>> = {
  done: 'finished, and the source says so', partial: 'started, or made and sent back', missing: 'the source says it does not exist yet', unknown: 'nothing measures it, which is not the same as missing',
  'n/a': 'this record does not need it', proposed: 'written in a plan, not built',
};

function CoverageMarks() {
  return (
    <section aria-label="What the marks mean">
      <h3>What the marks mean</h3>
      <dl className={k.marks}>
        {COVERAGE_STATES.map((s) => <Mark key={s} mark={<i className={k.glyph} data-state={s}>{COVERAGE_STATE[s].glyph}</i>} name={COVERAGE_STATE[s].word}>{COVER_MEANS[s]}</Mark>)}
      </dl>
    </section>
  );
}

export function KeysDialog({ onClose }: { onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [view] = useState(liveKeys); // read once, before this dialog takes the keys
  const { registered } = useGamesList();
  const mac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
  const groups = shortcutsFor(view, { games: BUILT_IN_GAME_IDS.length + registered.length, mac, has: view.has });
  const top = view.scopes[view.scopes.length - 1];
  useEffect(() => {
    const d = dlg.current;
    if (d && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
    return () => { if (d?.open && typeof d.close === 'function') d.close(); };
  }, []);
  useFloorKeys({ scopes: [...view.scopes, 'dialog'], surfaces: { dialog: 'keys' } }, { 'dialog.close': onClose });
  return (
    <dialog ref={dlg} className={k.dialog} aria-labelledby="floor-keys-title" data-single={top === 'hall' || undefined} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === dlg.current) onClose(); }}>
      <header className={k.head}>
        <h2 id="floor-keys-title">{top === 'hall' ? 'Keys' : 'Keys and marks'}</h2>
        <button type="button" className={k.close} aria-label="Close" onClick={onClose}><kbd className={k.kbd}>Esc</kbd></button>
      </header>
      <div className={k.cols}>
        <section aria-label="Keys">
          {groups.map((g) => (
            <Fragment key={g.title}>
              <h3>{g.title}</h3>
              <dl className={k.rows}>
                {g.rows.map((r) => <div key={r.label}><dt>{r.keys.map((x) => <kbd key={x} className={k.kbd}>{x}</kbd>)}</dt><dd>{r.label}</dd></div>)}
              </dl>
            </Fragment>
          ))}
        </section>
        {top === 'map' ? <PlanMarks /> : top === 'hall' ? null : <CoverageMarks />}
      </div>
    </dialog>
  );
}
