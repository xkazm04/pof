'use client';

/**
 * The Punchcard's coverage strip: one track per measured column over the WHOLE room, every record one cell, ordered by
 * progress, so each track fills from the left like a progress bar and shared x positions show combinations of gaps.
 * What is missing is an empty track, so a room where little exists reads as empty, not as a wall of cells. Done / of
 * how many at the right; the next gap in words on top; columns nothing measures are named once below instead of
 * drawn. Point to inspect, click to locate; the slider is keyboard reachable (the room's keymap moves it). Rows
 * elsewhere mark their position through the `indicate` handle, without re-rendering the strip.
 */
import { memo, useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { COVERAGE_STATE, reportedCount } from '@/lib/floor/states';
import type { Entry, RoomIndex } from '../model/catalog';
import { nextGap, tallies } from '../model/gap';
import { nextMove } from '../model/progress';
import { fmt } from '../model/text';
import type { HintApi } from '../parts/useHint';
import { Icon } from '../parts/Icon';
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

const LEGEND = ['done', 'reported', 'partial', 'missing', 'unknown', 'n/a'] as const;
/** Up to this many records a cell is wide enough to be told from its neighbour. */
const CELLS_UP_TO = 60;
/** A line of dialogue is its own name: cut here, so what to do with it still shows (the hint has it whole). */
const brief = (name: string) => (name.length > 40 ? `${name.slice(0, 34).trimEnd()}\u2026` : name);
const pct = (n: number) => `${n}%`;

export interface CoverageStripProps {
  index: RoomIndex;
  shortLabels: readonly string[];
  hint: HintApi;
  onLens: (facet: number) => void;
  onLocate: (d: Entry) => void;
  /** Opens the rows of the next gap. */
  onGap: (facet: number, state: 'missing' | 'partial', first: Entry) => void;
  /** Opens (or marks) the record the room names as its next one. */
  onNext: (d: Entry) => void;
  /** Describes an entry for the slider's value text and the hint. */
  describe: (d: Entry) => string;
  ref?: Ref<StripHandle>;
}

export const CoverageStrip = memo(function CoverageStrip({ index, shortLabels, hint, onLens, onLocate, onGap, onNext, describe, ref }: CoverageStripProps) {
  const scan = index.scan;
  const count = scan.length;
  const tracks = useMemo(() => stripTracks(scan, index.fs.length), [scan, index.fs.length]);
  const pos = useMemo(() => new Map(scan.map((d, i) => [d, i])), [scan]);
  const stand = useMemo(() => tallies(index), [index]);
  const gap = useMemo(() => nextGap(index, stand), [index, stand]);
  const next = useMemo(() => (gap ? nextMove(index, gap.first, shortLabels, gap.facet) : null), [gap, index, shortLabels]);
  const shown = index.fs.map((_, i) => i).filter((i) => index.measured[i]);
  const unmeasured = index.fs.map((_, i) => i).filter((i) => !index.measured[i]);
  const legend = useMemo(() => LEGEND.filter((st) => scan.some((d) => d.states.some((x, i) => x === st && index.measured[i]))), [scan, index]);
  /** What nobody knows is not "not done": it is left out of the count and named in the hint. */
  const known = (i: number) => stand[i].total - stand[i].na - stand[i].unknown;
  const slider = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const selected = useRef(0);
  // Another list (a refresh, a shorter room): the slider starts over instead of standing on a record that left.
  useEffect(() => {
    selected.current = 0;
    slider.current?.setAttribute('aria-valuenow', '1');
  }, [scan]);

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
    if (label.current) label.current.textContent = '';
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
    <section className={s.box} data-role="l1-coverage-strip" data-reported={shown.some((i) => stand[i].reported) ? '' : undefined} aria-label={`Coverage of all ${fmt(count)} records`}>
      <div className={s.top}>
        {gap ? (
          <button type="button" className={s.gap} data-role="l1-next-gap" onClick={() => onGap(gap.facet, gap.state, gap.first)}
            data-hint={`Shows these ${fmt(gap.count)} rows. First: ${gap.first.name}`}>
            <span>Next gap</span>
            <b>{shortLabels[gap.facet]}</b>
            {`${fmt(gap.count)} of ${fmt(gap.of)} ${gap.state !== 'missing' ? 'started, not done' : index.collection.node === 'asset-files' ? 'not found' : 'not started'}`}
            <Icon name="right" size={13} />
          </button>
        ) : <span className={s.gap}><b>{shown.length ? 'No measured gaps' : 'Nothing measures these records yet'}</b></span>}
        <span ref={label} className={s.label} />
        {next && (
          <button type="button" className={s.next} data-role="l1-next-record" onClick={() => onNext(next.d)} data-hint={`${next.d.name}: ${next.text}`} data-hint-clip="">
            <span>Next: <b>{brief(next.d.name)}</b>, {next.text}</span>
            <Icon name="right" size={13} />
          </button>
        )}
        {shown.length > 0 && <b className={s.doneHead}>Done</b>}
      </div>
      {shown.length > 0 && (
        <div className={s.graph} style={cssVars({ '--units': count })} data-cells={count <= CELLS_UP_TO ? '' : undefined}>
          {shown.map((i) => (
            <div key={index.fs[i].key} className={s.track} data-role="l1-strip-track">
              {/* Both ends of a track are the pointer's way to the column's filter; the keyboard has it in the table's head and under Filters, so the search stands a few Tab stops nearer. */}
              <button type="button" tabIndex={-1} onClick={() => onLens(i)} data-hint={`Filter ${index.fs[i].label}\n${fmt(stand[i].done)} done \u00B7 ${stand[i].reported ? `${reportedCount(stand[i].reported)} \u00B7 ` : ''}${fmt(stand[i].partial)} partial \u00B7 ${fmt(stand[i].missing)} missing${stand[i].unknown ? ` \u00B7 ${fmt(stand[i].unknown)} unknown` : ''}`}>{shortLabels[i]}</button>
              <div className={s.ribbon}>
                {tracks[i].runs.map((r) => (
                  <i key={r.from} data-state={r.state} style={{ left: pct((r.from * 100) / count), width: pct(((r.to - r.from) * 100) / count) }} />
                ))}
              </div>
              <button type="button" tabIndex={-1} onClick={() => onLens(i)} aria-label={`Filter ${index.fs[i].label}: ${stand[i].done} of ${known(i)} done${stand[i].reported ? `, ${reportedCount(stand[i].reported)}` : ''}${stand[i].unknown ? `, ${stand[i].unknown} unknown` : ''}`}>
                <b>{fmt(stand[i].done)}</b>{`/${fmt(known(i))}`}{stand[i].reported ? <span>{` \u00B7 ${fmt(stand[i].reported)} reported`}</span> : null}
              </button>
            </div>
          ))}
          <div
            ref={slider}
            role="slider"
            tabIndex={0}
            aria-label="Scan all records by coverage, Enter to locate"
            aria-valuemin={1}
            aria-valuemax={count}
            aria-valuenow={1}
            aria-valuetext={count ? `${scan[0].name} ${describe(scan[0])}` : undefined}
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
      )}
      <div className={s.key}>
        {legend.map((st) => <span key={st}><i data-state={st} />{COVERAGE_STATE[st].word}</span>)}
        {unmeasured.length > 0 && <span className={s.unmeasured}>{`Not measured yet: ${unmeasured.map((i) => shortLabels[i]).join(', ')}`}</span>}
      </div>
    </section>
  );
});
