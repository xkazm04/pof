'use client';

/**
 * The Punchcard's coverage strip (the prototype's `room.js` `score`, `indicate`, `scrub`): one track per facet over the
 * WHOLE room, every entry one cell in pattern order, so shared x positions show combinations of gaps; the gap count
 * per facet at the right (`?` when nothing measures it). Point to inspect, click to locate; the slider is keyboard
 * reachable (the room's keymap moves it). Rows elsewhere mark their position through the `indicate` handle, without
 * re-rendering the strip.
 */
import { memo, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { COVERAGE_STATE } from '@/lib/floor/states';
import type { Entry, RoomIndex } from '../model/catalog';
import { fmt } from '../model/text';
import type { HintApi } from '../parts/useHint';
import { cssVars } from '../parts/cssVars';
import { stripTracks } from './stripRuns';
import s from './strip.module.css';

export interface StripHandle {
  /** Mark an entry (or every entry of its pattern); null clears back to the selection. */
  indicate: (d: Entry | null, pattern?: boolean) => void;
  /** Keyboard: move the slider by a step, or to an end. */
  step: (delta: number) => void;
  ends: (end: 'start' | 'end') => void;
  locate: () => void;
  isSlider: (el: Element | null) => boolean;
}

const LEGEND = ['missing', 'partial', 'done', 'unknown', 'n/a'] as const;
const pct = (n: number) => `${n}%`;

export interface CoverageStripProps {
  index: RoomIndex;
  shortLabels: readonly string[];
  hint: HintApi;
  onLens: (facet: number) => void;
  onLocate: (d: Entry) => void;
  /** Describes an entry for the slider's value text and the hint. */
  describe: (d: Entry) => string;
  ref?: Ref<StripHandle>;
}

export const CoverageStrip = memo(function CoverageStrip({ index, shortLabels, hint, onLens, onLocate, describe, ref }: CoverageStripProps) {
  const scan = index.scan;
  const count = scan.length;
  const tracks = useMemo(() => stripTracks(scan, index.fs.length), [scan, index.fs.length]);
  const pos = useMemo(() => new Map(scan.map((d, i) => [d, i])), [scan]);
  const legend = useMemo(() => LEGEND.filter((st) => scan.some((d) => d.states.includes(st))), [scan]);
  const slider = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const selected = useRef(0);
  const idle = count < 10 ? 'Select an entry' : 'Point to inspect \u00B7 Click to locate';

  const place = (at: number, width: number, text: string) => {
    const c = cursor.current;
    if (!c) return;
    c.hidden = false;
    c.style.left = pct(((at + width / 2) * 100) / count);
    c.style.width = `max(3px, ${pct((width * 100) / count)})`;
    if (label.current) label.current.textContent = text;
  };
  const clear = () => {
    if (cursor.current) cursor.current.hidden = true;
    if (label.current) label.current.textContent = idle;
  };
  const scrub = (i: number, x: number, y: number) => {
    if (!count) return;
    selected.current = Math.min(count - 1, Math.max(0, i));
    const d = scan[selected.current];
    place(selected.current, 1, d.name + (d.ref ? ' \u00B7 Diablo I ref' : ''));
    slider.current?.setAttribute('aria-valuenow', String(selected.current + 1));
    slider.current?.setAttribute('aria-valuetext', `${d.name} ${describe(d)}`);
    hint.show(x, y, `${d.name}${d.ref ? ' (Diablo I reference)' : ''}\n${describe(d)}`);
  };
  const atPointer = (clientX: number) => {
    const b = slider.current?.getBoundingClientRect();
    return b && b.width ? Math.floor(((clientX - b.left) / b.width) * count) : 0;
  };
  const fromKeys = (i: number) => {
    const b = slider.current?.getBoundingClientRect();
    scrub(i, b ? b.left + (b.width * Math.min(count - 1, Math.max(0, i))) / count : 0, b ? b.bottom : 0);
  };

  useImperativeHandle(ref, () => ({
    indicate: (d, pattern = false) => {
      if (!d) { clear(); return; }
      const i = pattern ? scan.findIndex((r) => r.sig === d.sig) : pos.get(d) ?? -1;
      if (i < 0) return;
      const n = pattern ? scan.filter((r) => r.sig === d.sig).length : 1;
      place(i, n, pattern ? `${fmt(n)} share this pattern` : d.name + (d.ref ? ' \u00B7 Diablo I ref' : ''));
    },
    step: (delta) => fromKeys(selected.current + delta),
    ends: (end) => fromKeys(end === 'start' ? 0 : count - 1),
    locate: () => { if (count) { onLocate(scan[selected.current]); clear(); hint.hide(); } },
    isSlider: (el) => el !== null && el === slider.current,
  }));

  return (
    <section className={s.box} data-role="l1-coverage-strip" aria-label="Coverage of the whole room">
      <div className={s.top}>
        <b>{`All ${fmt(count)} \u00B7 Coverage`}</b>
        <span ref={label} className={s.label}>{idle}</span>
        <b>Gaps</b>
      </div>
      <div className={s.graph} style={cssVars({ '--units': Math.min(96, count) })}>
        {index.fs.map((f, i) => (
          <div key={f.key} className={s.track} data-role="l1-strip-track">
            <button type="button" onClick={() => onLens(i)} data-hint={`Filter ${f.label} \u00B7 ${tracks[i].gaps} incomplete, ${tracks[i].unknown} unknown`}>{shortLabels[i]}</button>
            <div className={s.ribbon}>
              {tracks[i].runs.map((r) => (
                <i key={r.from} data-state={r.state} style={{ left: pct((r.from * 100) / count), width: pct(((r.to - r.from) * 100) / count) }} />
              ))}
            </div>
            <button type="button" onClick={() => onLens(i)} aria-label={`Filter ${f.label}`}>{tracks[i].unknown === count ? '?' : fmt(tracks[i].gaps)}</button>
          </div>
        ))}
        <div
          ref={slider}
          role="slider"
          tabIndex={0}
          aria-label="Scan all entries by coverage, Enter to locate"
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={1}
          data-scan=""
          className={s.slider}
          onPointerMove={(e) => scrub(atPointer(e.clientX), e.clientX, e.clientY)}
          onPointerLeave={() => { clear(); hint.hide(); }}
          onBlur={() => { clear(); hint.hide(); }}
          onClick={(e) => { scrub(atPointer(e.clientX), e.clientX, e.clientY); onLocate(scan[selected.current]); clear(); hint.hide(); }}
        >
          <em ref={cursor} hidden />
        </div>
      </div>
      <div className={s.key}>
        {legend.map((st) => <span key={st}><i data-state={st} />{COVERAGE_STATE[st].word}</span>)}
      </div>
    </section>
  );
});
