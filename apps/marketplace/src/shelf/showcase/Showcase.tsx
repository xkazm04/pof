'use client';
/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); media is pre-sized by scripts/import-showcase.mjs */
// The "Made with Poof" showcase (/showcase/), built on prototype "A. The shelf": a header that shows one game
// (its clip, the one approved picture it started from, who made it and how long it took) and a grid of the ten
// game cases below it. Picking a case moves the header to that game; Play loads the game itself into the header
// in an iframe. One game runs at a time: switching games or Exit unloads the iframe. Escape outside the game
// exits too (inside the iframe the keys belong to the game, so the Exit button stays visible). The address names the
// game on show (`?game=<id>`), so one game can be sent to someone.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ShowcaseGame } from '@m/data/showcase';
import type { HandoffContext } from '@m/shelf/agent/handoff';
import { openAgent } from '@m/shelf/agent/openAgent';
import { Icon } from '@m/shelf/icons';
import { Starlets } from '@m/shelf/parts';
import { ShelfLink } from '@m/shelf/runtime/ShelfLink';
import { CONCEPT_SIZE, COVER_SIZE, FRAME_SIZE, showcaseMedia as media } from './media';
import { showcaseWords } from './words';
import '@m/shelf/styles/showcase.css';

export interface ShowcaseProps {
  readonly games: readonly ShowcaseGame[];
  readonly featured: string;
  readonly agent: string;
  readonly engine: string;
  readonly split: { readonly eveningHours: number; readonly overnightHours: number };
  /** Ids whose playable build is present (public/play/<id>/); the rest show their clip and a note. */
  readonly playable: readonly string[];
  /** What the agent hand-off carries per game id (its starter genre, inspired by the game); absent = the general sentence. */
  readonly handoffs?: Readonly<Record<string, HandoffContext | undefined>>;
}

/** The game an address asks for (`?game=<id>`); an unknown one leaves the featured game on show. */
function gameInAddress(games: readonly ShowcaseGame[]): string | undefined {
  const asked = new URLSearchParams(window.location.search).get('game');
  return games.find((g) => g.id === asked)?.id;
}

const REDUCED = '(prefers-reduced-motion: reduce)';

function subscribeReduced(onChange: () => void): () => void {
  const q = window.matchMedia(REDUCED);
  q.addEventListener('change', onChange);
  return () => q.removeEventListener('change', onChange);
}

/** Reduced motion as React state; the server (and the first client render) assume motion is allowed. */
function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
}

export function Showcase({ games, featured, agent, engine, split, playable, handoffs = {} }: ShowcaseProps) {
  const [id, setId] = useState(featured);
  const [playing, setPlaying] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  /** The visitor's own choice for the header clip; unset follows reduced motion (no autoplay then). */
  const [clipChoice, setClipChoice] = useState<boolean | null>(null);
  const reduced = useReducedMotion();
  const clipOn = clipChoice ?? !reduced;

  const stageRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const focusNext = useRef<'title' | 'play' | null>(null);

  const game = games.find((g) => g.id === id) ?? games[0];
  const canPlay = game ? playable.includes(game.id) : false;
  const words = showcaseWords(playable.length > 0);

  // Read once after hydration: the served page always shows the featured game.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const asked = gameInAddress(games);
      if (asked) setId(asked);
    });
    return () => cancelAnimationFrame(frame);
  }, [games]);

  // The header clip follows the visitor's choice (or reduced motion); it never runs under the game.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (!clipOn) {
      v.pause();
      return;
    }
    // A browser may refuse to start it (Low Power Mode, data saver): the button then offers Play. An interrupted start
    // (the visitor moved to another game) is not a refusal.
    v.play().catch((e: unknown) => {
      if ((e as { name?: string } | null)?.name === 'NotAllowedError') setClipChoice(false);
    });
  }, [id, playing, clipOn]);

  // Focus moves after the header re-renders: to the title after a pick, back to Play after Exit.
  useEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    if (target === 'title') titleRef.current?.focus({ preventScroll: true });
    else if (target === 'play') playRef.current?.focus({ preventScroll: true });
  }, [id, playing]);

  const exit = useCallback(() => {
    focusNext.current = 'play';
    setPlaying(false);
  }, []);

  // A game that starts takes the keys at once (and again when its page has loaded: onLoad).
  useEffect(() => {
    if (playing) frameRef.current?.focus();
  }, [id, playing]);

  // Escape outside the iframe leaves the game (a dialog open on top handles its own Escape).
  useEffect(() => {
    if (!playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      exit();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [playing, exit]);

  if (!game) return null;

  const choose = (next: string) => {
    setPeek(null);
    stageRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    if (next === id && !playing) {
      titleRef.current?.focus({ preventScroll: true });
      return;
    }
    focusNext.current = 'title';
    setPlaying(false);
    setId(next);
    window.history.replaceState(window.history.state, '', `${window.location.pathname}?game=${next}`);
  };

  const focusGame = () => {
    const f = frameRef.current;
    f?.focus();
    f?.contentWindow?.focus();
  };

  const hours = Math.round(game.hours);

  /** Both "make your own" buttons hand the agent the game on show: its starter genre, inspired by it. */
  const handOff = () => {
    const source = handoffs[game.id];
    openAgent(source ? { source } : {});
  };

  return (
    <>
      <section className="sc-stage" ref={stageRef} aria-labelledby="sc-title" data-playing={playing ? '1' : '0'}>
        <div className="sc-screen">
          {playing ? (
            <>
              <div className="sc-bar">
                <h2 id="sc-title" ref={titleRef} tabIndex={-1}>
                  Playing {game.title}
                </h2>
                <span className="sc-bar-hint">Esc outside the game also exits</span>
                <button type="button" onClick={() => frameRef.current?.requestFullscreen?.().catch(() => {})}>
                  <Icon name="expand" size={18} /> Full screen
                </button>
                <button type="button" className="sc-exit" onClick={exit}>
                  <Icon name="close" size={18} /> Exit game
                </button>
              </div>
              <div className="sc-frame-wrap">
                <p className="sc-loading" aria-hidden="true">
                  Loading {game.title}…
                </p>
                <iframe
                  ref={frameRef}
                  key={game.id}
                  src={media.play(game.id)}
                  title={`${game.title}, the playable game`}
                  allow="autoplay; fullscreen; gamepad"
                  allowFullScreen
                  onLoad={focusGame}
                />
              </div>
            </>
          ) : (
            <>
              <video
                key={game.id}
                ref={videoRef}
                className="sc-clip"
                src={media.clip(game.id)}
                poster={media.frame(game.id)}
                width={FRAME_SIZE.w}
                height={FRAME_SIZE.h}
                muted
                loop
                playsInline
                preload={clipOn ? 'auto' : 'none'}
                aria-label={`Gameplay clip of ${game.title}, no sound`}
              />
              <figure className="sc-concept">
                <img src={media.concept(game.id)} width={CONCEPT_SIZE.w} height={CONCEPT_SIZE.h} alt={`The approved picture ${game.title} was built from`} />
                <figcaption>It started from this picture</figcaption>
              </figure>
              <button type="button" className="sc-clipbtn" aria-pressed={clipOn} onClick={() => setClipChoice(!clipOn)}>
                <Icon name={clipOn ? 'pause' : 'play'} size={16} /> {clipOn ? 'Pause clip' : 'Play clip'}
              </button>
              <div className="sc-cap">
                <p className="sc-chips">
                  <span className="stamp">Made with Poof</span>
                  <span className="stamp sc-genre">{game.genre}</span>
                </p>
                <h2 id="sc-title" ref={titleRef} tabIndex={-1}>
                  {game.title}
                </h2>
              </div>
            </>
          )}
        </div>

        <div className="sc-card">
          <div className="sc-head">
            <img
              className="sc-cover"
              src={media.cover(game.id)}
              srcSet={media.coverSet(game.id)}
              sizes="(min-width:1001px) 170px, 30vw"
              width={COVER_SIZE.w}
              height={COVER_SIZE.h}
              alt={`${game.title} game cover`}
            />
            <p className="sc-made">
              Made by <b>one AI agent</b>, <span className="sc-nb">{agent}</span>, in about <b>{hours} hours</b>, from <b>one approved picture</b>.
            </p>
          </div>
          <p className="sc-log">{game.logline}</p>
          <dl className="sc-facts">
            <div>
              <dt>Agent time</dt>
              <dd>{game.hours.toFixed(1)} h</dd>
            </div>
            <div>
              <dt>Commits</dt>
              <dd>{game.commits}</dd>
            </div>
            <div>
              <dt>Frame rate at 1080p</dt>
              <dd>
                {game.fps} <small>fps</small>
              </dd>
            </div>
          </dl>
          <p className="sc-how">
            About {split.eveningHours} hours on the first evening and about {split.overnightHours} overnight, in {engine}. It runs in a browser tab: nothing to
            install.
          </p>
          <div className="sc-actions">
            {canPlay && !playing && (
              <button
                ref={playRef}
                type="button"
                className="primary sc-play"
                onClick={() => {
                  setPeek(null);
                  setPlaying(true);
                }}
              >
                <Icon name="play" size={20} /> Play {game.title}
              </button>
            )}
            <button type="button" className="secondary" data-agent="showcase" onClick={handOff}>
              Make your own game <Icon name="right" size={20} />
            </button>
          </div>
          {canPlay ? (
            <p className="sc-note sc-phone">On a phone, watch the clip. This game wants a keyboard and a mouse, so play it on a computer.</p>
          ) : (
            <p className="sc-note">You cannot play this game here yet. The clip is recorded from the game itself.</p>
          )}
          {playing && (
            <div className="sc-controls">
              <h3>How to play</h3>
              <ul>
                {game.controls.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      <section className="sc-ten" aria-labelledby="sc-ten-h">
        <div className="chapter-title">
          <h2 id="sc-ten-h">Ten games, ten genres</h2>
          <Starlets />
        </div>
        <p className="sc-ten-lead">Each one began as a single approved picture. {words.pick}</p>
        <ul className="sc-grid">
          {games.map((g) => {
            const on = g.id === game.id;
            return (
              <li key={g.id}>
                <button
                  type="button"
                  className="sc-case"
                  aria-pressed={on}
                  onClick={() => choose(g.id)}
                  onPointerEnter={() => setPeek(g.id)}
                  onPointerLeave={() => setPeek((p) => (p === g.id ? null : p))}
                  onFocus={() => setPeek(g.id)}
                  onBlur={() => setPeek((p) => (p === g.id ? null : p))}
                >
                  <span className="sc-box">
                    <img
                      src={media.cover(g.id)}
                      srcSet={media.coverSet(g.id)}
                      sizes="(min-width:1101px) 17vw, (min-width:761px) 22vw, 45vw"
                      width={COVER_SIZE.w}
                      height={COVER_SIZE.h}
                      alt=""
                      loading="lazy"
                    />
                    {peek === g.id && !reduced && !on && <video src={media.clip(g.id)} muted loop playsInline autoPlay aria-hidden="true" />}
                    {on && <span className="stamp sc-now">Now showing</span>}
                  </span>
                  <b>{g.title}</b>
                  <small>
                    {g.genre} · about {Math.round(g.hours)} hours
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="sc-make" aria-labelledby="sc-make-h">
        <h2 id="sc-make-h">
          Your dream game is <em>next</em>
        </h2>
        <p>
          Tell your AI coding agent (such as Claude Code or OpenAI Codex) what you would love to play, approve the picture it should look like, and direct the
          build from there. You direct; your agents build. Poof is free, on your computer, with your own AI subscription or key.
        </p>
        <div className="sc-actions">
          <button type="button" className="primary" data-agent="showcase" onClick={handOff}>
            Start with an agent <Icon name="right" size={20} />
          </button>
          <ShelfLink className="secondary as-btn" href="/" data-turn="ink">
            Pick a genre
          </ShelfLink>
        </div>
        <p className="sc-fine">
          {words.real} Your agent sets Poof up on your computer from its GitHub repository; this page installs nothing by itself.
        </p>
      </section>
    </>
  );
}
