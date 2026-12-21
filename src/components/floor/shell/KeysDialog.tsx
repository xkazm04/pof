'use client';

/**
 * The Key, "Reading the plan" (prototype `app.js` `toggleKeys`): every honesty drawing with its glyph, word and
 * meaning, the bar, the step ladder, the flags, the demo tag, the zoom levels and the plan's keys (the map scope of
 * `keys/bindings.ts`; the keys test checks each listed key is bound there).
 */
import { useEffect, useRef } from 'react';
import k from './Popover.module.css';
import { DemoTag, KEY_BAR, KEY_STEPS, SegBar, Skyline, Swatch } from '../plan/bars';
import { STATE_MEANS } from './Footer';
import { AREA_STATE, AREA_STATES } from '@/lib/floor/states';

const ROWS: readonly [string, string][] = [
  ['1 2 3', 'switch game'], ['/', 'find areas, entries and facts'], ['\u2190 \u2191 \u2192 \u2193', 'walk between rooms'], ['Enter', 'open the room in the page'],
  ['Esc', 'step back: room, filter, zoom'], ['[ ]', 'previous / next room in a room, record on a record'], ['+ \u2212 0', 'zoom in, out, fit'], ['D', 'demo agents on or off'],
];

export function KeysDialog({ onClose }: { onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => { close.current?.focus(); }, []);
  return (
    <div className={k.keys} role="dialog" aria-label="Reading the plan">
      <div className={k.head}><b>Reading the plan</b><button ref={close} type="button" className={k.close} aria-label="Close" onClick={onClose}>{'\u00D7'}</button></div>
      {AREA_STATES.map((s) => (
        <div key={s} className={k.read}><Swatch state={s} className={k.sw} /><span><b>{AREA_STATE[s].glyph} {AREA_STATE[s].word}</b>: {STATE_MEANS[s]}</span></div>
      ))}
      <div className={k.read}><SegBar p={KEY_BAR} /><span><b>Bar</b>: solid done, hatched in progress, empty to do</span></div>
      <div className={k.read}><Skyline steps={KEY_STEPS} /><span><b>Step ladder</b>: one column per production step, as tall as its rung (R0 to R5); the dashed line is R4, proven. Hatched is blocked, hollow is a gate never run</span></div>
      <div className={k.read}><Swatch state="needs" className={k.sw} /><span><b>! Needs you</b>: a problem only you can move</span></div>
      <div className={k.read}><Swatch state="held" className={k.sw} /><span><b>Agent holds</b>: a recorded problem an agent owns</span></div>
      <div className={k.read}><DemoTag /><span><b>Demo</b>: invented agents, shown only when you turn them on</span></div>
      <div className={k.sub}>Zoom levels</div>
      <div className={k.row}><span>Overview</span><span>rooms fold into the five groups</span></div>
      <div className={k.row}><span>Plan</span><span>every room with its symbol</span></div>
      <div className={k.row}><span>Detail</span><span>rooms show the game{'\u2019'}s own pictures and their data</span></div>
      <div className={k.sub}>Keyboard</div>
      {ROWS.map(([keys, what]) => (
        <div key={keys} className={k.row}><span>{keys.split(/\s+/).map((x) => <kbd key={x} className={k.kbd}>{x}</kbd>)}</span><span>{what}</span></div>
      ))}
    </div>
  );
}
