'use client';

/**
 * The match-cut compare (prototype `match.js`): one held reference against any other take of any round, side by side
 * or as a slide wipe over the same frame, zoom and pan shared by both, clips on the round's one clock (C opens it at
 * that instant), the filmstrip across rounds, Pick from here. Words beside a picture stand in its frame; two texts
 * take the whole window. Controlled by `HallApp` (the keymap's `match` surface
 * steps, picks and plays); zoom, pan and the wipe position are local.
 */
import { useRef, useState, type PointerEvent } from 'react';
import ClipPlayer from '../media/ClipPlayer';
import type { Media } from './docket';
import { HallDialog } from './HallDialog';
import { Icon } from './Icon';
import { OptionActions } from './OptionActions';
import { PlayDialog, type Playable } from './PlayDialog';
import { useSide, type Side } from './compareSide';
import { Badges } from './parts';
import { Prose } from './Prose';
import type { Variant } from './docket';
import type { ClipClock } from './parts';
import css from './Dialog.module.css';
import ui from './ui.module.css';
import { Tooltip } from '@/components/ui/Tooltip';

export interface CompareItem {
  id: string; label: string; ref: string; round: number; title: string; text?: string; recorded?: string;
  cover?: Media; clip?: Media; variant?: Variant;
}
export interface CompareState { left: string; right: string; pair: boolean; wipe: boolean }

export interface MatchCompareProps {
  title: string;
  items: CompareItem[];
  state: CompareState;
  picked: string;
  notes?: Record<string, string>;
  clips: ClipClock;
  media: (path: string, w?: number) => string;
  onState: (s: CompareState) => void;
  onPick: (id: string) => void;
  onNote?: (id: string, note: string) => void;
  onClose: () => void;
}

/** The other side for a held take: a kept one with the same kind of picture, else any other. */
export function opponentOf(items: CompareItem[], left: string): string {
  const l = items.find((x) => x.id === left);
  const vis = (x: CompareItem | undefined) => !!x && (!!x.cover || !!x.clip);
  const same = (x: CompareItem) => vis(x) === vis(l);
  return (items.find((x) => x.id !== left && x.variant?.verdict === 'keep' && same(x)) ?? items.find((x) => x.id !== left && same(x)) ?? items.find((x) => x.id !== left))?.id ?? left;
}

/** Steps the free side (the right one while paired) through the filmstrip. */
export function stepCompare(items: CompareItem[], s: CompareState, n: number): CompareState {
  const pool = items.filter((x) => !s.pair || x.id !== s.left);
  const cur = s.pair ? s.right : s.left;
  const i = pool.findIndex((x) => x.id === cur);
  const next = pool[(i + n + pool.length) % pool.length]?.id ?? cur;
  return s.pair ? { ...s, right: next } : { ...s, left: next };
}

const visual = (s: Side) => !!s.pictures.length || !!s.x.clip;

function Film({ side, shot, media, clips }: { side: Side; shot: number; media: MatchCompareProps['media']; clips: ClipClock }) {
  const x = side.x, pic = side.pictures[shot % (side.pictures.length || 1)];
  if (!pic && !x.clip) return null;
  return (
    <div className={css.film}>
      {x.clip
        ? <ClipPlayer src={media(x.clip.path)} kind="video" label={`${x.ref} · ${x.title}`} poster={x.cover ? media(x.cover.path) : undefined} syncGroup={clips.group} />
        // eslint-disable-next-line @next/next/no-img-element -- evidence image served as a file
        : <img draggable={false} alt={x.title} src={media(pic.path)} />}
    </div>
  );
}

/** Steps through the pictures of one side; a clip has its own player. */
function Pager({ side, shot, onShot }: { side: Side; shot: number; onShot: (n: number) => void }) {
  const n = side.pictures.length;
  if (side.x.clip || n < 2) return null;
  const at = shot % n;
  const stop = (ev: PointerEvent) => ev.stopPropagation();
  return (
    <span className={css.pager} onPointerDown={stop}>
      <button type="button" className={`${ui.btn} ${ui.sq}`} aria-label={`Previous picture of ${side.x.ref}`} onClick={() => onShot((at + n - 1) % n)}><Icon name="left" size={16} /></button>
      <span>{at + 1} of {n}</span>
      <button type="button" className={`${ui.btn} ${ui.sq}`} aria-label={`Next picture of ${side.x.ref}`} onClick={() => onShot((at + 1) % n)}><Icon name="right" size={16} /></button>
    </span>
  );
}

export function MatchCompare({ title, items, state, picked, notes, clips, media, onState, onPick, onNote, onClose }: MatchCompareProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [pos, setPos] = useState(50);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const left = items.find((x) => x.id === state.left) ?? items[0];
  const right = items.find((x) => x.id === state.right);
  const set = state.pair && right ? [left, right] : [left];
  const first = useSide(set[0]) as Side, second = useSide(set[1]);
  const sides = second ? [first, second] : [first];
  const [shots, setShots] = useState<Record<string, number>>({});
  const [playing, setPlaying] = useState<Playable[]>();
  const full = sides.every(visual), any = sides.some(visual);
  const playable = set.flatMap((x) => (x.variant?.entry ? [{ id: x.id, label: x.ref, src: x.variant.entry }] : []));
  const wipe = state.wipe && state.pair && full;
  const films = set.filter((x) => x.clip);
  // Clip lengths come from ingest; while a source omits them the slider spans a minute and the label says no length.
  const lens = films.map((x) => x.clip?.seconds).filter((n): n is number => n !== undefined && n > 0);
  const dur = lens.length ? Math.min(...lens) : 60;
  const transform = { transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` };
  const down = (ev: PointerEvent<HTMLDivElement>) => {
    if (zoom === 1 || wipe) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    drag.current = { x: ev.clientX - pan.x, y: ev.clientY - pan.y };
  };
  const move = (ev: PointerEvent<HTMLDivElement>) => { if (drag.current) setPan({ x: ev.clientX - drag.current.x, y: ev.clientY - drag.current.y }); };
  const scale = (dir: number) => { const z = dir ? Math.min(4, Math.max(1, zoom + dir * .5)) : 1; setZoom(z); if (z === 1) setPan({ x: 0, y: 0 }); };
  return (
    <HallDialog title={title} wide onClose={onClose} bodyClass={state.pair ? css.pair : ''} testId="hall-match">
      <div className={css.toolbar}>
        {items.length > 1 ? (
          <>
            <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => onState({ ...state, pair: !state.pair, right: state.pair ? state.right : opponentOf(items, state.left) })}>
              <Icon name={state.pair ? 'expand' : 'hold'} /> {state.pair ? 'Focus one' : 'Hold & compare'}
            </button>
            {state.pair ? <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => onState({ ...state, left: state.right, right: state.left })}><Icon name="cross" size={16} /> Swap</button> : null}
          </>
        ) : null}
        {state.pair && full ? <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => onState({ ...state, wipe: !state.wipe })}><Icon name={state.wipe ? 'compare' : 'wipe'} /> {state.wipe ? 'Side by side' : 'Slide compare'}</button> : null}
        <span className={ui.spacer} />
        {playable.length > 1 ? <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => setPlaying(playable)}><Icon name="play" size={15} /> Play both</button> : null}
        {any ? (
          <>
            <button type="button" className={`${ui.btn} ${ui.sq}`} aria-label="Zoom out" onClick={() => scale(-1)}><Icon name="minus" size={16} /></button>
            <button type="button" className={`${ui.btn} ${ui.text}`} aria-label="Fit" onClick={() => scale(0)}>{Math.round(zoom * 100)}%</button>
            <button type="button" className={`${ui.btn} ${ui.sq}`} aria-label="Zoom in" onClick={() => scale(1)}><Icon name="plus" size={16} /></button>
          </>
        ) : null}
        {films.length ? (
          <span className={css.playback}>
            <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => clips.toggle()}><Icon name={clips.playing ? 'pause' : 'play'} size={15} /> {clips.playing ? 'Pause' : films.length === 2 ? 'Play both' : 'Play'}</button>
            <input type="range" step={0.01} min={0} max={dur} value={Math.min(clips.t, dur)} aria-label="Clip time" onChange={(ev) => { clips.toggle(false); clips.seek(Number(ev.target.value)); }} />
            <output>{clips.t.toFixed(1)}s{lens.length ? ` / ${dur}s` : ''}</output>
          </span>
        ) : null}
      </div>
      <div className={css.actions}>
        {set.map((x, i) => (
          <div key={x.id} className={css.action}>
            <b>{state.pair && !i ? <><Icon name="hold" size={15} /> Held · </> : null}{x.ref}</b>
            <span className={ui.spacer} />
            {x.variant ? <OptionActions v={x.variant} /> : null}
            <button type="button" className={`${ui.btn} ${ui.bordered}`} aria-pressed={picked === x.id} onClick={() => onPick(x.id)}>
              <Icon name="check" size={15} /> {picked === x.id ? 'Selected' : 'Pick'} {x.ref}
            </button>
          </div>
        ))}
      </div>
      {any ? (
        <div className={css.stage} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }}
          onWheel={(ev) => scale(ev.deltaY > 0 ? -1 : 1)} style={{ ['--pos' as string]: `${pos}%` }}>
          {wipe && second ? (
            <div className={`${css.view} ${css.wipeView}`} data-role="hall-match-cut">
              <div className={css.film} style={transform}><Film side={first} shot={shots[first.x.id] ?? 0} media={media} clips={clips} /></div>
              <div className={css.film} style={{ clipPath: `inset(0 0 0 ${pos}%)` }}><div className={css.film} style={transform}><Film side={second} shot={shots[second.x.id] ?? 0} media={media} clips={clips} /></div></div>
              <div className={css.divider}><Icon name="compare" size={22} /></div>
              <input className={css.wipeInput} type="range" min={0} max={100} value={pos} aria-label="Reveal the held option" onChange={(ev) => setPos(Number(ev.target.value))} />
            </div>
          ) : sides.map((side) => (visual(side) ? (
            <div key={side.x.id} className={css.view}>
              <div className={css.film} style={transform}><Film side={side} shot={shots[side.x.id] ?? 0} media={media} clips={clips} /></div>
              <Pager side={side} shot={shots[side.x.id] ?? 0} onShot={(n) => setShots((all) => ({ ...all, [side.x.id]: n }))} />
            </div>
          ) : (
            // Words beside a picture: read and scrolled as words, not dragged or zoomed as one.
            <div key={side.x.id} className={`${css.info} ${css.sheet} ${ui.scroll}`} data-role="hall-match-words" onPointerDown={(ev) => ev.stopPropagation()} onWheel={(ev) => ev.stopPropagation()}>
              <h3>{side.x.title}</h3>
              <Prose text={side.text} />
            </div>
          )))}
        </div>
      ) : null}
      <div className={`${css.detail} ${any ? '' : css.words} ${ui.scroll}`}>
        {sides.map((side) => {
          const x = side.x;
          return (
            <div key={x.id} className={`${css.info} ${any ? '' : ui.scroll}`}>
              {x.variant ? <Badges v={x.variant} /> : null}
              {any && !visual(side) ? null : <><h3>{x.title}</h3><Prose text={side.text} /></>}
              {x.recorded ? <p>{x.recorded}</p> : null}
              {onNote ? <input className={css.mnote} type="text" value={notes?.[x.id] ?? ''} placeholder={`Add a note on ${x.ref}…`} aria-label={`Note on ${x.ref}`} onChange={(ev) => onNote(x.id, ev.target.value)} /> : null}
              {x.cover?.width ? <div className={ui.by}>{x.cover.path.split('/').pop()} · {x.cover.width} × {x.cover.height}{x.clip ? ` · Clip ${x.clip.seconds}s` : ''}</div> : null}
            </div>
          );
        })}
      </div>
      <div className={css.strip}>
        <button type="button" className={`${ui.btn} ${ui.sq}`} aria-label="Previous (←)" onClick={() => onState(stepCompare(items, state, -1))}><Icon name="left" size={19} /></button>
        <div className={css.rail}>
          {items.map((x, i) => {
            const head = x.round !== items[i - 1]?.round ? <span className={css.round}>R{x.round}</span> : null;
            const on = x.id === state.left || (state.pair && x.id === state.right);
            return (
              <span key={x.id} style={{ display: 'contents' }}>
                {x.round ? head : null}
                <Tooltip content={`${x.ref} · ${x.title}`}>
                <button type="button" className={`${ui.btn} ${css.frame} ${x.cover ? css.pic : ''} ${x.id === state.left ? css.reference : ''}`} aria-pressed={on}
                  onClick={() => onState(state.pair ? (x.id === state.left ? state : { ...state, right: x.id }) : { ...state, left: x.id })}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- filmstrip thumbnail served as a file */}
                  {x.cover ? <img src={media(x.cover.path, 96)} alt="" /> : null}
                  <b>{x.label}</b>{picked === x.id ? <Icon name="check" size={15} /> : null}
                </button>
                </Tooltip>
              </span>
            );
          })}
        </div>
        <button type="button" className={`${ui.btn} ${ui.sq}`} aria-label="Next (→)" onClick={() => onState(stepCompare(items, state, 1))}><Icon name="right" size={19} /></button>
      </div>
      {playing ? <PlayDialog plays={playing} onClose={() => setPlaying(undefined)} /> : null}
    </HallDialog>
  );
}
