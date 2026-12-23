'use client';

/**
 * `?`: every key that works in the open view, and what the marks on it mean. The keys come from the keymap registry,
 * less anything the view has not wired (`liveKeys`), so the list cannot drift from what a press does. On the plan the
 * marks are the honesty drawings, a room's bar and its step boxes; in a room or on a record they are the coverage states,
 * and on the story board its own.
 */
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import k from '../keys/Keys.module.css';
import { liveKeys, shortcutsFor, useFloorKeys } from '../keys';
import { DemoTag, KEY_STEPS, Meter, Pips, Swatch } from '../plan/bars';
import { STATE_MEANS } from './Footer';
import { LoreMarks } from './LoreMarks';
import { focusBack } from './focusBack';
import { AREA_STATE, AREA_STATES, COVERAGE_STATE, COVERAGE_STATES, type CoverageState } from '@/lib/floor/states';
import { BUILT_IN_GAME_IDS } from '@/lib/games/types';
import { useGamesList } from '@/stores/gamesListStore';

/** The bar of a room with a bit of everything, from the same steps the row of boxes shows. */
const BAR_STEPS = KEY_STEPS.map((x, i) => ({ ...x, step: String(i) }));

const Mark = ({ mark, name, children }: { mark: ReactNode; name: string; children: ReactNode }) => (
  <div><dt>{mark}</dt><dd><b>{name}</b>: {children}</dd></div>
);

function PlanMarks() {
  return (
    <section aria-label="What the marks mean">
      <h3>Rooms</h3>
      <dl className={k.marks} data-wide="">
        {AREA_STATES.map((s) => <Mark key={s} mark={<Swatch state={s} className={k.sw} />} name={AREA_STATE[s].word}>{STATE_MEANS[s]}</Mark>)}
        <Mark mark={<Swatch state="blocked" className={k.sw} />} name="Steps not passed">a check or review turned the work down</Mark>
        <Mark mark={<Swatch state="needs" className={k.sw} />} name="Needs you">a problem only you can move; its room is outlined</Mark>
        <Mark mark={<Swatch state="held" className={k.sw} />} name="Rooms an agent holds">a recorded problem an agent is on</Mark>
      </dl>
      <h3>Inside a room</h3>
      <dl className={k.marks} data-wide="">
        <Mark mark={<span className={k.meter}><Meter r={{ steps: BAR_STEPS }} /></span>} name="Bar">solid is done, slanted lines are partial, upright lines were turned down or missed a target, empty is missing</Mark>
        <Mark mark={<Pips steps={KEY_STEPS} width={86} height={14} />} name="Steps">one box per production step: a tick is proven, a cross did not pass its check or review, a filled box is partial, a dashed box was never checked</Mark>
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
        {COVERAGE_STATES.map((s) => <Mark key={s} mark={<i className={k.glyph} data-state={s}>{COVERAGE_STATE[s].glyph}</i>} name={s === 'n/a' ? 'Not applicable (N/A)' : COVERAGE_STATE[s].word}>{COVER_MEANS[s]}</Mark>)}
      </dl>
    </section>
  );
}

export function KeysDialog({ onClose }: { onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [view] = useState(liveKeys); // read once, before this dialog takes the keys
  const { registered } = useGamesList();
  const mac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform);
  const top = view.scopes[view.scopes.length - 1];
  const lore = top === 'room' ? view.surfaces?.room : undefined;
  const board = lore === 'lore';
  // O waits for a selected row; the list names it from the start, since its line says so.
  const has = (action: string) => view.has(action) || (board && action === 'lore.open' && view.has('lore.search'));
  const groups = shortcutsFor(view, { games: BUILT_IN_GAME_IDS.length + registered.length, mac, has });
  useEffect(() => {
    const d = dlg.current, back = focusBack();
    if (d && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
    return () => { if (d?.open && typeof d.close === 'function') d.close(); back(); };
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
        {top === 'map' ? <PlanMarks /> : top === 'hall' ? null : board || lore === 'lorerecord' ? <LoreMarks /> : <CoverageMarks />}
      </div>
    </dialog>
  );
}
