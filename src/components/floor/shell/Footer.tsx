'use client';

/**
 * The page footer (owner: "C/1's ... footer"). On the plan: the wing legend with counts, the honesty legend with
 * counts (drawing, glyph, word; pressing one shows only those rooms), agent holds, the bar key, the demo-agents
 * toggle, the zoom control as an Overview / Plan / Detail segmented switch, and the Key. In a room: the way back, the
 * wing with the room's place in it, and the previous / next room; on a full lore record its place among its kind and the
 * records beside it. When the chips do not fit, the headings go first, then
 * the wings (the plan's own signs carry the same names and counts), then the long words, then the bar key: measured on resize, never per frame.
 */
import { memo, useLayoutEffect, useRef } from 'react';
import f from './Footer.module.css';
import { Meter, Swatch } from '../plan/bars';
import { ArtImg } from '../plan/pictures';
import { LEVELS, LEVEL, type Level } from '../plan/geometry';
import { AREA_STATE, AREA_STATES, COVERAGE_STATE, type AreaState } from '@/lib/floor/states';
import { SHARED_WORD } from '@/lib/floor/sharedNote';
import { Tooltip } from '@/components/ui/Tooltip';
import { useZoom, type ZoomStore } from './zoomStore';
import type { StepRung } from '../plan/summary';
import type { ArtResolver } from '../plan/symbols';
import type { Lens } from '../plan/types';

const STATE_MEANS: Readonly<Record<AreaState, string>> = {
  measured: 'a real count or measurement exists', partial: 'something real exists, but not what the name promises; it says what it is not',
  'decision-only': 'designed on paper, nothing counted yet: no number, no bar', 'no-source': 'nothing measures it yet; unmeasured is not zero',
  'not-in-genre': 'deliberately absent for this kind of game', proposed: 'an area the data does not carry yet; no number',
};
export { STATE_MEANS };

const ICO = {
  /** Two sheets, as on the tiles (`SideMark` in ../plan/roomPlan). */
  shared: <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><rect x="1.2" y="4.2" width="8.2" height="8.2" rx="1.4" /><path d="M4.6 4V2.6a1.4 1.4 0 0 1 1.4-1.4h5.4a1.4 1.4 0 0 1 1.4 1.4V8a1.4 1.4 0 0 1-1.4 1.4H9.8" /></svg>,
  overview: <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="6" height="5" rx="1" fill="currentColor" /><rect x="8.5" y="2.5" width="6" height="11" rx="1" fill="currentColor" opacity=".55" /><rect x="1.5" y="8.5" width="6" height="5" rx="1" fill="currentColor" opacity=".8" /></svg>,
  plan: <svg viewBox="0 0 16 16" aria-hidden="true"><g fill="currentColor"><rect x="1.5" y="2" width="4" height="3.5" rx=".8" /><rect x="6.5" y="2" width="8" height="3.5" rx=".8" opacity=".7" /><rect x="1.5" y="6.5" width="4" height="7.5" rx=".8" opacity=".7" /><rect x="6.5" y="6.5" width="3.5" height="3.5" rx=".8" opacity=".55" /><rect x="11" y="6.5" width="3.5" height="7.5" rx=".8" /><rect x="6.5" y="11" width="3.5" height="3" rx=".8" /></g></svg>,
  detail: <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2" width="13" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><g fill="currentColor"><rect x="3.5" y="4" width="3" height="3" rx=".5" /><rect x="7.5" y="4" width="3" height="3" rx=".5" /><rect x="3.5" y="8.5" width="9" height="1.4" rx=".5" opacity=".6" /><rect x="3.5" y="11" width="6" height="1.4" rx=".5" opacity=".6" /></g></svg>,
} as const;
const LEVEL_TITLE: Readonly<Record<Level, string>> = { overview: 'Rooms fold into their groups', plan: 'Every room with its symbol (fit)', detail: 'Rooms drop the symbol and show their content' };

export interface WingCount { id: string; label: string; long: string; count: number }

export type FooterProps = {
  keysOpen: boolean;
  onKeys: () => void;
} & (
  | {
    mode: 'plan';
    wings: readonly WingCount[];
    census: Readonly<Record<AreaState, number>>;
    /** Rooms, not steps or problems; `blocked` = rooms with a step that did not pass, `steps` = those steps. */
    attention: { blocked: number; steps: number; needs: number; held: number; shared: number };
    lens: Lens;
    wingFocus: string | null;
    demo: boolean;
    demoAvailable: boolean;
    zoom: ZoomStore;
    onLens: (l: Lens) => void;
    onWing: (g: string) => void;
    onDemo: () => void;
    onLevel: (l: Level) => void;
    onZoom: (dir: 'in' | 'out' | 'fit') => void;
  }
  | {
    mode: 'room';
    /** Where this is: a room in its wing, or (without `id`) a record among the records of its kind. */
    wing: { id?: string; label: string; place?: string } | null;
    /** What `[` and `]` lead to: rooms (with their symbol) or records. */
    prev?: { id: string; label: string; symbol?: string };
    next?: { id: string; label: string; symbol?: string };
    art: ArtResolver;
    /** What Esc does here, in words ("Floor Plan", "Stripboard", "Clear selection"); the button does the same. */
    esc: string;
    onBack: () => void;
    onStep: (id: string) => void;
    /** The surface draws a key of its own (the story board), so the coverage key stays out. */
    ownKey?: boolean;
  }
);

/** One step of each kind, drawn by the bar the rooms on the plan use. */
const PLAN_BAR: readonly StepRung[] = [
  { step: 'done', level: 'R5', state: 'reached' }, { step: 'partial', level: 'R2', state: 'reached' },
  { step: 'not passed', level: 'R1', state: 'blocked' }, { step: 'missing', level: 'R0', state: 'waiting' },
];
function PlanKey() {
  return <span className={f.key}><span className={f.meter}><Meter r={{ steps: [...PLAN_BAR] }} /></span>done {'\u00B7'} partial {'\u00B7'} not passed {'\u00B7'} missing</span>;
}

/** A room marks each cell with one of these, in these words. */
const ROOM_KEY = ['done', 'partial', 'missing'] as const;
function RoomKey() {
  return <span className={f.key} data-role="app-room-key">{ROOM_KEY.map((s) => <span key={s} className={f.mark} data-state={s}><i aria-hidden="true">{COVERAGE_STATE[s].glyph}</i>{COVERAGE_STATE[s].word}</span>)}</span>;
}

/** Reads the plan's zoom itself: zooming re-renders these buttons and nothing else. */
function ZoomControl({ store, onLevel, onZoom }: { store: ZoomStore; onLevel: (l: Level) => void; onZoom: (dir: 'in' | 'out' | 'fit') => void }) {
  const { level, ratio } = useZoom(store);
  return (
    <div className={f.zoom} role="group" aria-label="Zoom">
      <Tooltip content={'Zoom out (\u2212)'}>
      <button type="button" className={f.zbtn} aria-label="Zoom out" onClick={() => onZoom('out')}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
      </Tooltip>
      <div className={f.zseg} role="group" aria-label="Zoom level" data-role="app-zoom-segment">
        {LEVELS.map((l) => <Tooltip key={l} content={LEVEL_TITLE[l]}><button type="button" data-level={l} aria-pressed={level === l} onClick={() => onLevel(l)}>{ICO[l]}<span className={f.zw}>{LEVEL.word[l]}</span></button></Tooltip>)}
      </div>
      <Tooltip content="Zoom in (+)">
      <button type="button" className={f.zbtn} aria-label="Zoom in" onClick={() => onZoom('in')}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8h10M8 3v10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
      </Tooltip>
      <span className={f.zread} aria-live="off">{Math.abs(ratio - 1) < 0.03 ? 'Fit' : `${Math.round(ratio * 100)}%`}</span>
      <Tooltip content="Fit (0)">
      <button type="button" className={`${f.zbtn} ${f.zfit}`} aria-label="Fit the whole building" onClick={() => onZoom('fit')}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      </Tooltip>
    </div>
  );
}

/** What a chip counts, said in full while it fits. */
const RoomsWord = ({ full, short }: { full: string; short: string }) => <><span className={f.dl}>{full}</span><span className={f.dlS}>{short}</span></>;

export const Footer = memo(function Footer(p: FooterProps) {
  const ref = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const shape = p.mode === 'plan' ? `${p.wings.length}|${AREA_STATES.map((k) => p.census[k]).join(',')}|${p.attention.blocked}${p.attention.needs}${p.attention.held}|${p.attention.shared}` : 'room';
  useLayoutEffect(() => {
    const el = ref.current, sc = scroll.current;
    if (!el || !sc || p.mode !== 'plan') { if (el) el.dataset.fit = ''; return; }
    const fit = () => {
      const steps = ['tight', 'nowings', 'short', 'nokey', 'tightest', 'icons', 'bare'];
      el.dataset.fit = '';
      for (let i = 0; i < steps.length && sc.scrollWidth > sc.clientWidth + 1; i++) el.dataset.fit = steps.slice(0, i + 1).join(' ');
    };
    fit();
    // Every browser has ResizeObserver; a test DOM (jsdom) may not: there the footer fits once (as PunchTable does).
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.mode, shape]);
  const keyBtn = (
    <button type="button" className={`${f.chip} ${f.nav} ${f.keysBtn}`} aria-haspopup="dialog" aria-expanded={p.keysOpen} aria-label="Key: reading the plan" onClick={p.onKeys}>
      <kbd className={f.kbd}>?</kbd><span className={f.kl}>Key</span>
    </button>
  );
  if (p.mode === 'room') {
    const nav = (x: NonNullable<typeof p.prev>, dir: -1 | 1) => (
      <button type="button" className={`${f.chip} ${f.nav}`} aria-label={`${dir < 0 ? 'Previous' : 'Next'}: ${x.label}`} onClick={() => p.onStep(x.id)}>
        {dir < 0 && <kbd className={f.kbd}>[</kbd>}{x.symbol && <ArtImg art={p.art} symbol={x.symbol} />}
        <span>{x.label}</span>{dir > 0 && <kbd className={f.kbd}>]</kbd>}
      </button>
    );
    return (
      <footer ref={ref} className={f.foot} data-role="app-footer">
        <div ref={scroll} className={f.scroll}>
          <button type="button" className={`${f.chip} ${f.nav}`} onClick={p.onBack}><kbd className={f.kbd}>Esc</kbd><span>{p.esc}</span></button>
          {p.wing && <span className={f.pos} data-wing={p.wing.id}>{p.wing.id ? <><i />{p.wing.label} wing</> : p.wing.label}{p.wing.place && <small>{p.wing.place}</small>}</span>}
          <span className={f.sp} />
          {p.prev && p.prev.id !== p.next?.id && nav(p.prev, -1)}
          {p.next && nav(p.next, 1)}
        </div>
        <div className={f.end}>{!p.ownKey && <RoomKey />}{keyBtn}</div>
      </footer>
    );
  }
  const { attention: at } = p;
  return (
    <footer ref={ref} className={f.foot} data-role="app-footer">
      <div ref={scroll} className={f.scroll}>
        <div className={`${f.group} ${f.wings}`} role="group" aria-label="Wings: press one to frame it">
          <span className={f.h}>Wings</span>
          {p.wings.map((w) => (
            <Tooltip key={w.id} content={`Frame the ${w.long} wing`} multiline>
            <button type="button" className={`${f.chip} ${f.wing}`} data-wing={w.id} aria-pressed={p.wingFocus === w.id} onClick={() => p.onWing(w.id)}>
              <i aria-hidden="true">{w.label.charAt(0)}</i><span className={f.wl}>{w.label}</span><b>{w.count}</b>
            </button>
            </Tooltip>
          ))}
        </div>
        <div className={f.group} role="group" aria-label="Honesty states: press one to show only those rooms">
          <span className={f.h}>Rooms</span>
          {AREA_STATES.filter((k) => p.census[k]).map((k) => (
            <Tooltip key={k} content={`${AREA_STATE[k].word}: ${STATE_MEANS[k]}`} multiline>
            <button type="button" className={f.chip} aria-pressed={p.lens === k} onClick={() => p.onLens(p.lens === k ? null : k)}>
              <Swatch state={k} className={f.sw} /><span className={f.g} aria-hidden="true">{AREA_STATE[k].glyph}</span>{AREA_STATE[k].short}<b>{p.census[k]}</b>
            </button>
            </Tooltip>
          ))}
        </div>
        {(at.blocked > 0 || at.needs > 0 || at.held > 0 || at.shared > 0) && (
          <div className={f.group} role="group" aria-label="Attention">
            {at.blocked > 0 && <Tooltip content={`${at.steps} ${at.steps === 1 ? 'step' : 'steps'} in ${at.blocked} ${at.blocked === 1 ? 'room' : 'rooms'} did not pass a check or review`} multiline><button type="button" className={f.chip} aria-pressed={p.lens === 'blocked'} onClick={() => p.onLens(p.lens === 'blocked' ? null : 'blocked')}><Swatch state="blocked" className={f.sw} /><RoomsWord full="Rooms with steps not passed" short="Rooms not passed" /><b>{at.blocked}</b></button></Tooltip>}
            {at.needs > 0 && <Tooltip content="Rooms with a problem only you can move" multiline><button type="button" className={f.chip} aria-pressed={p.lens === 'needs'} onClick={() => p.onLens(p.lens === 'needs' ? null : 'needs')}><Swatch state="needs" className={f.sw} /><span className={f.g} aria-hidden="true">!</span><RoomsWord full="Rooms that need you" short="Need you" /><b>{at.needs}</b></button></Tooltip>}
            {at.held > 0 && <Tooltip content="Rooms with a recorded problem an agent owns" multiline><button type="button" className={f.chip} aria-pressed={p.lens === 'held'} onClick={() => p.onLens(p.lens === 'held' ? null : 'held')}><Swatch state="held" className={f.sw} /><RoomsWord full="Rooms an agent holds" short="Held rooms" /><b>{at.held}</b></button></Tooltip>}
            {at.shared > 0 && <Tooltip content={'Rooms that show a catalog another game made. Their counts and steps are not this game\u2019s progress'} multiline><button type="button" className={f.chip} aria-pressed={p.lens === 'shared'} onClick={() => p.onLens(p.lens === 'shared' ? null : 'shared')}>{ICO.shared}{SHARED_WORD}<b>{at.shared}</b></button></Tooltip>}
          </div>
        )}
      </div>
      <div className={f.end}>
        <PlanKey />
        {p.demoAvailable && (
          <Tooltip content="Show invented agents at work, labelled demo (D)" multiline>
          <button type="button" className={f.toggle} aria-pressed={p.demo} onClick={p.onDemo}>
            <span className={f.tsw} aria-hidden="true"><i /></span><span className={f.dl}>Demo agents</span><span className={f.dlS}>Demo</span>
          </button>
          </Tooltip>
        )}
        <ZoomControl store={p.zoom} onLevel={p.onLevel} onZoom={p.onZoom} />
        {keyBtn}
      </div>
    </footer>
  );
});
