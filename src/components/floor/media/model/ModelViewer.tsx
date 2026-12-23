'use client';

/**
 * A 3D model to look at: turn it with the pointer or the buttons, see it as made, as clay or as wire, beside a person,
 * and play its animations. What it measures (size, triangles, textures) stands under it, with what a person should know
 * before trusting the picture. Everything the pointer does has a button. Loaded on demand (`./index`): three.js is only
 * fetched when a model is opened.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Glyph } from '../Glyph';
import { useReducedMotion } from '../useReducedMotion';
import { useShown } from '../useShown';
import { loadModel } from './load';
import type { ViewLink } from './link';
import { factRows, modelNotes, type ModelFacts } from './measure';
import { ModelScene, squareOf, type Frame, type Look, type Side } from './scene';
import s from './model.module.css';

export interface ModelViewerProps {
  /** The model's path in the game, and how any path beside it is addressed. */
  path: string;
  urlOf: (path: string) => string;
  name: string;
  /** The page is about the model alone: the wheel zooms, two fingers move it. */
  roomy?: boolean;
  /** Moves together with another one. */
  link?: ViewLink;
  /** Drawn to this frame rather than its own, so two models keep their true sizes. */
  frame?: Frame;
  onReady?: (own: Frame, facts: ModelFacts) => void;
}

type State = { at: 'loading'; share?: number } | { at: 'ready'; facts: ModelFacts; lost: string[] } | { at: 'failed'; why: string };

const SIDES: readonly [Side, string][] = [['start', 'Reset'], ['front', 'Front'], ['side', 'Side'], ['back', 'Back'], ['top', 'Top']];
const LOOKS: readonly [Look, string][] = [['made', 'As made'], ['clay', 'Clay'], ['wire', 'Wire']];
const NO_3D = 'This browser cannot draw 3D here (WebGL is off or busy). A picture of the model can stand in: an agent keeps one as a preview.';

const squareWords = (f: ModelFacts): string => {
  const one = squareOf(Math.max(...f.size));
  return !f.metres ? 'One square is one step of the file\u2019s own unit.' : one >= 1 ? `One square is ${one} m.` : one >= 0.01 ? `One square is ${Math.round(one * 100)} cm.` : `One square is ${Math.round(one * 1000)} mm.`;
};

export default function ModelViewer(props: ModelViewerProps) {
  const [turn, setTurn] = useState(0);
  // The address, not the path: a new version of the file opens again.
  return <Viewer key={`${props.urlOf(props.path)}\u0000${turn}`} {...props} again={() => setTurn((n) => n + 1)} />;
}

function Viewer({ path, urlOf, name, roomy = false, link, frame, onReady, again }: ModelViewerProps & { again: () => void }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(undefined), scene = useRef<ModelScene>(undefined);
  const [state, setState] = useState<State>({ at: 'loading' });
  const [look, setLook] = useState<Look>('made');
  const [turning, setTurning] = useState(false);
  const [person, setPerson] = useState(false);
  const [clip, setClip] = useState(0);
  const [playing, setPlaying] = useState(false);
  const shown = useShown(box), calm = useReducedMotion();
  const live = useRef({ urlOf, onReady });
  useEffect(() => { live.current = { urlOf, onReady }; });

  useEffect(() => {
    const holder = box.current;
    if (!holder) return;
    // Its own canvas each time: one whose graphics were given back cannot be drawn in again.
    const el = document.createElement('canvas');
    el.setAttribute('role', 'img');
    holder.prepend(el);
    canvas.current = el;
    const stop = new AbortController();
    let view: ModelScene;
    try { view = new ModelScene(el, { roomy, link }); } catch {
      queueMicrotask(() => { if (!stop.signal.aborted) setState({ at: 'failed', why: NO_3D }); });
      return () => { stop.abort(); el.remove(); };
    }
    scene.current = view;
    const fit = () => view.resize(holder.clientWidth, holder.clientHeight);
    fit();
    const ro = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit);
    ro?.observe(holder);
    const onLost = (e: Event) => { e.preventDefault(); if (!stop.signal.aborted) setState({ at: 'failed', why: 'The graphics card dropped the picture.' }); };
    el.addEventListener('webglcontextlost', onLost);
    let sides: string[] | undefined, side = () => {};
    void loadModel(path, {
      urlOf: (p) => live.current.urlOf(p), signal: stop.signal, renderer: view.renderer, onSide: () => { view.ask(); side(); },
      onProgress: (loaded, total) => { if (!stop.signal.aborted) setState({ at: 'loading', share: total ? loaded / total : undefined }); },
    }).then((model) => {
      if (stop.signal.aborted) { model.dispose(); return; }
      const facts = view.show(model, link);
      setState({ at: 'ready', facts, lost: model.lost });
      live.current.onReady?.(view.own, facts);
      // An FBX names its textures while it is already drawn: one that turns out to be missing is said then.
      sides = model.lost;
      let said = sides.length;
      side = () => { if (sides && sides.length !== said && !stop.signal.aborted) { said = sides.length; setState({ at: 'ready', facts, lost: [...sides] }); } };
    }).catch((e: unknown) => { if (!stop.signal.aborted) setState({ at: 'failed', why: e instanceof Error ? e.message : 'The model could not be opened.' }); });
    return () => {
      stop.abort();
      ro?.disconnect();
      el.removeEventListener('webglcontextlost', onLost);
      scene.current = undefined;
      view.dispose();
      el.remove();
    };
  }, [path, roomy, link]);

  const ready = state.at === 'ready';
  useEffect(() => {
    canvas.current?.setAttribute('aria-label', ready ? `3D model of ${name}. Drag to turn it.` : `3D model of ${name}`);
    canvas.current?.toggleAttribute('data-ready', ready);
  }, [ready, name, path, roomy, link]);
  useEffect(() => { scene.current?.setShown(shown); }, [shown, ready]);
  useEffect(() => { if (ready) scene.current?.setFrame(frame); }, [frame, ready]);
  const pick = useCallback((l: Look) => { setLook(l); scene.current?.draw(l); }, []);
  const spin = (on: boolean) => { setTurning(on); scene.current?.turn(on); };
  const stand = (on: boolean) => { setPerson(on); scene.current?.beside(on); };
  const play = (i: number, on: boolean) => { setClip(i); setPlaying(on); scene.current?.play(i, on); };
  const facts = ready ? state.facts : undefined, notes = ready ? modelNotes(state.facts, state.lost) : [];

  return (
    <div className={s.viewer} data-role="model-viewer" data-media={urlOf(path)} data-state={state.at} data-roomy={roomy || undefined}>
      <div ref={box} className={s.stage}>
        {state.at === 'loading' ? (
          <div className={s.wait} role="status">
            <span>{state.share === undefined ? 'Opening the model' : state.share < 1 ? `Opening the model, ${Math.round(state.share * 100)}%` : 'Preparing the model'}</span>
            <i aria-hidden="true" style={{ ['--share' as string]: state.share ?? 0 }} />
          </div>
        ) : null}
        {state.at === 'failed' ? <div className={s.failed} role="alert"><p>{state.why}</p><button type="button" onClick={again}>Try again</button></div> : null}
      </div>
      {facts ? (
        <>
          <div className={s.tools}>
            <div role="group" aria-label="Look from">
              {SIDES.map(([id, word]) => <button key={id} type="button" onClick={() => scene.current?.look(id)}>{word}</button>)}
              <button type="button" aria-label="Farther" className={s.sign} onClick={() => scene.current?.zoom(false)}>{'\u2212'}</button>
              <button type="button" aria-label="Closer" className={s.sign} onClick={() => scene.current?.zoom(true)}>+</button>
            </div>
            <div role="group" aria-label="Drawn as">
              {LOOKS.map(([id, word]) => <button key={id} type="button" aria-pressed={look === id} onClick={() => pick(id)}>{word}</button>)}
            </div>
            <div>
              {calm ? null : <button type="button" aria-pressed={turning} onClick={() => spin(!turning)}>Turn</button>}
              {facts.metres ? <button type="button" aria-pressed={person} onClick={() => stand(!person)}>Beside a person</button> : null}
            </div>
            {facts.clips.length ? (
              <div className={s.motion}>
                <button type="button" className={s.play} aria-label={playing ? 'Pause the animation' : 'Play the animation'} onClick={() => play(clip, !playing)}><Glyph name={playing ? 'pause' : 'play'} size={12} /></button>
                {facts.clips.length > 1
                  ? <select aria-label="Animation" value={clip} onChange={(e) => play(Number(e.target.value), true)}>{facts.clips.map((c, i) => <option key={i} value={i}>{c || `Animation ${i + 1}`}</option>)}</select>
                  : <span>{facts.clips[0] || 'Animation'}</span>}
              </div>
            ) : null}
          </div>
          <dl className={s.facts}>{factRows(facts).map((x) => <div key={x.label}><dt>{x.label}</dt><dd>{x.value}</dd></div>)}</dl>
          <p className={s.notes}>{[squareWords(facts), ...notes].join(' ')}</p>
        </>
      ) : null}
    </div>
  );
}
