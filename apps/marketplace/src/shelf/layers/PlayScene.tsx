/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// The two local play samples (prototype play.js): a story vignette with a second choice, and a timing game
// (a meter, or the orbit courier). No model, key or payment; everything runs in the page.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { INKS } from '@m/tokens';
import { ENDINGS, MARKERS, METER_ZONES, ORBIT_GOALS, OUTCOMES, VERBS, VIGNETTES } from '../content/play';
import { AI_LABELS, audience, cost } from '../format';
import { Icon } from '../icons';
import { appear, prefersReducedMotion, puff } from '../runtime/motion';
import type { ShelfGame } from '../types';
import { CoverImage } from './scenes';
import type { LayerActions } from './types';

type Step = { readonly at: 'open' } | { readonly at: 'branch'; readonly choice: 0 | 1 } | { readonly at: 'done'; readonly message: string };

function Marker({ id }: { id: string }) {
  const m = MARKERS[id];
  return m ? (
    <svg viewBox="0 0 50 50" aria-hidden="true">
      {m}
    </svg>
  ) : (
    <Icon name="star" size={29} />
  );
}

function Responses({ a, b, onPick }: { a: string; b: string; onPick: (i: 0 | 1) => void }) {
  return (
    <div className="actions">
      <button type="button" className="primary" data-puff onClick={() => onPick(0)}>
        {a}
        <Icon name="right" />
      </button>
      <button type="button" className="secondary" onClick={() => onPick(1)}>
        {b}
        <Icon name="right" />
      </button>
    </div>
  );
}

function Done({ message, onAgain, onFinish }: { message: string; onAgain: () => void; onFinish: () => void }) {
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const box = img.current?.getBoundingClientRect();
    if (box) puff(box.left + box.width * 0.5, box.top + box.height * 0.4, Math.min(260, box.width * 0.9), 'puff');
  }, []);
  return (
    <div className="done">
      <img
        ref={img}
        src="/art/shelf/win-s.webp"
        srcSet="/art/shelf/win-s.webp 800w, /art/shelf/win.webp 1600w"
        sizes="(min-width:681px) 420px, 66vw"
        alt=""
        width={800}
        height={450}
      />
      <div>
        <div className="eyebrow">
          <Icon name="star" /> Sample complete
        </div>
        <p className="lead">{message}</p>
        <div className="actions">
          <button type="button" className="primary" data-puff onClick={onAgain}>
            Play it again
          </button>
          <button type="button" className="secondary" onClick={onFinish}>
            Finish
          </button>
        </div>
      </div>
    </div>
  );
}

const STARS = Array.from({ length: 38 }, (_, k) => ({ left: `${(k * 43 + 4) % 100}%`, top: `${(k * k * 17 + 10) % 99}%`, width: `${(k % 4) + 1}px` }));

function Orbit({ id, angle }: { id: string; angle: number }) {
  return (
    <>
      <div className="sky">
        {STARS.map((s, k) => (
          <i key={k} style={s} />
        ))}
      </div>
      <div className="planet">
        <svg className="route" viewBox="0 0 240 240" aria-hidden="true" style={{ transform: `rotate(${angle}deg)` }}>
          <circle cx="120" cy="120" r="95" style={{ stroke: 'var(--c-fff9)' }} strokeWidth="1.5" strokeDasharray="4 5" fill="none" />
          <circle cx="120" cy="120" r="95" style={{ stroke: 'var(--c-dbff06)' }} strokeWidth="20" strokeDasharray="134 600" strokeDashoffset="67" fill="none" />
          <circle cx="120" cy="120" r="95" style={{ stroke: 'var(--c-131630)' }} strokeWidth="2" strokeDasharray="134 600" strokeDashoffset="67" fill="none" />
        </svg>
        <svg className="moon" viewBox="0 0 240 240" aria-hidden="true">
          <g transform="rotate(-20 120 120)" style={{ stroke: 'var(--c-111732)' }} strokeWidth="3">
            <ellipse cx="120" cy="120" rx="76" ry="15" fill="none" style={{ stroke: 'var(--c-ffce88)' }} strokeWidth="7" />
            <circle cx="120" cy="120" r="46" style={{ fill: 'var(--c-ff613b)' }} />
            <path d="M75 127a46 46 0 0 0 88 8q-61 7-88-8Z" style={{ fill: 'var(--c-ae375a)' }} stroke="none" />
            <path d="M83 94q33 12 74 1m-83 13q51 12 91 0" fill="none" style={{ stroke: 'var(--c-ffaf59)' }} strokeWidth="6" />
            <path d="M44 120a76 15 0 0 0 152 0" fill="none" style={{ stroke: 'var(--c-111732)' }} strokeWidth="13" />
            <path d="M44 120a76 15 0 0 0 152 0" fill="none" style={{ stroke: 'var(--c-ffce88)' }} strokeWidth="7" />
          </g>
        </svg>
        <div className="orbit">
          <b>
            <Marker id={id} />
          </b>
        </div>
      </div>
    </>
  );
}

function TimingGame({ game, calm, onDone }: { game: ShelfGame; calm: boolean; onDone: (message: string) => void }) {
  const verb = VERBS[game.id] ?? 'Go';
  const space = game.id === 'g003';
  const [hits, setHits] = useState(0);
  const [status, setStatus] = useState('0 / 3');
  const arena = useRef<HTMLButtonElement>(null);
  const zone = METER_ZONES[Math.min(hits, 2)] ?? METER_ZONES[0]!;
  const angle = calm ? 0 : (ORBIT_GOALS[Math.min(hits, 2)] ?? 0);

  const tap = () => {
    const el = arena.current;
    const ship = el?.querySelector('b')?.getBoundingClientRect();
    if (!el || !ship) return;
    const x = ship.left + ship.width / 2;
    const y = ship.top + ship.height / 2;
    let hit = false;
    const planet = el.querySelector('.planet')?.getBoundingClientRect();
    if (planet) {
      const actual = (Math.atan2(y - planet.top - planet.height / 2, x - planet.left - planet.width / 2) * 180) / Math.PI;
      const goal = ORBIT_GOALS[hits] ?? 0;
      hit = Math.abs(((actual - goal + 540) % 360) - 180) <= 41;
    } else {
      const box = el.querySelector('.meter i')?.getBoundingClientRect();
      hit = !!box && x >= box.left && x <= box.right;
    }
    if (calm) hit = true;
    const count = hit ? hits + 1 : hits;
    if (hit && count >= 3) {
      onDone(OUTCOMES[game.id] ?? 'Three hits! Sample run complete.');
      return;
    }
    setHits(count);
    setStatus(`${hit ? 'Hit!' : 'Miss · Try again'} ${count} / 3`);
    if (!calm) {
      el.animate([{ boxShadow: `inset 0 0 0 6px ${hit ? INKS.eeff11 : INKS.ff421c}` }, { boxShadow: 'inset 0 0 0 0 transparent' }], { duration: 480 });
    }
  };
  const tapRef = useRef(tap);
  useLayoutEffect(() => {
    tapRef.current = tap;
  });

  // Space taps too, unless focus is on another button than Back.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as Element | null;
      if (target?.closest('button:not(.go-back)')) return;
      e.preventDefault();
      if (!e.repeat) tapRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const help = space ? 'Tap Deliver when the ship reaches the yellow arc. Drop off three parcels.' : `Tap ${verb} when the marker is in the yellow band. Land three hits to finish the sample.`;
  return (
    <>
      <p className="help">{calm ? `Calm mode · No timer. Tap ${verb} three times to finish the sample.` : help}</p>
      <button ref={arena} type="button" className={`arena ${game.id}`} aria-label={verb} tabIndex={-1} onClick={tap}>
        {space ? (
          <Orbit id={game.id} angle={angle} />
        ) : (
          <span className="meter">
            <i style={{ left: calm ? '36%' : zone[0], width: zone[1] }} />
            <b>
              <Marker id={game.id} />
            </b>
          </span>
        )}
      </button>
      <div className="actions">
        <button type="button" className="primary" data-puff onClick={tap}>
          {verb} <Icon name="bolt" />
        </button>
        <strong role="status">{status}</strong>
        <div className="progress">
          {[0, 1, 2].map((i) => (
            <i key={i} className={i < hits ? 'done' : undefined} />
          ))}
        </div>
      </div>
    </>
  );
}

/** `round` restarts the sample when it changes (Play it again). */
export function PlayScene({ game: g, act }: { game: ShelfGame; act: LayerActions }) {
  const [round, setRound] = useState(0);
  const [step, setStep] = useState<Step>({ at: 'open' });
  const [calm] = useState(prefersReducedMotion);
  const playback = useRef<HTMLDivElement>(null);
  const runs = g.session === 'runs';
  const s = VIGNETTES[g.id];
  const opening: readonly [string, string, string] = s ? [s[0], s[1], s[2]] : [g.logline, 'Take the risk', 'Hold back'];

  // A changed panel fades up and its first button takes the focus (prototype `updateSim`).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    appear(playback.current);
    // The timing game's play field is a pointer target only (tabIndex -1): its button below takes the focus.
    playback.current?.querySelector<HTMLElement>('button:not([tabindex="-1"])')?.focus({ preventScroll: true });
  }, [step]);

  const answer = (choice: 0 | 1) => {
    const text = s?.[3 + choice] ?? (choice ? 'For a moment, everything stays still. Someone else has made the choice for you.' : 'A letter arrives, addressed in your own hand. It contains a single word. “Again.”');
    if (ENDINGS[g.id]?.[choice]) setStep({ at: 'branch', choice });
    else setStep({ at: 'done', message: text });
  };

  let panel: ReactNode;
  if (step.at === 'done') {
    panel = (
      <Done
        message={step.message}
        onAgain={() => {
          setStep({ at: 'open' });
          setRound((r) => r + 1);
        }}
        onFinish={act.back}
      />
    );
  } else if (runs) {
    panel = <TimingGame key={round} game={g} calm={calm} onDone={(message) => setStep({ at: 'done', message })} />;
  } else if (step.at === 'branch' && s) {
    const pair = ENDINGS[g.id]?.[step.choice];
    panel = pair && (
      <>
        <div className="eyebrow">
          <Icon name="book" /> {s[1 + step.choice]}
        </div>
        <p className="lead">{s[3 + step.choice]}</p>
        <Responses a={pair[0]} b={pair[1]} onPick={(i) => setStep({ at: 'done', message: pair[i + 2] ?? '' })} />
      </>
    );
  } else {
    panel = (
      <>
        <p className="lead">{opening[0]}</p>
        <Responses a={opening[1]} b={opening[2]} onPick={answer} />
      </>
    );
  }

  return (
    <div className={`sim ${runs ? 'run' : 'story'}`}>
      <div className="sim-art">
        <CoverImage game={g} sizes="(min-width:761px) 45vw, 66vw" />
        <div>
          <div className="eyebrow">Sample · Local simulation · Stylized gameplay art</div>
          <h2>{g.title}</h2>
        </div>
      </div>
      <div className="layer-inner">
        <div id="playback" aria-live="polite" ref={playback}>
          {panel}
        </div>
        <p className="fine">
          {cost(g)} · {audience(g)} · {AI_LABELS[g.ai.mode]}
          {g.ai.fallback === 'required' ? ' required' : ''}. This sample uses no model, key or payment.
        </p>
      </div>
    </div>
  );
}
