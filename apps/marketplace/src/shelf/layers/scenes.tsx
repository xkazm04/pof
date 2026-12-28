/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// The windows opened in place (prototype core.js `gamePage`, `certPage`, `devPage`, `dob`, the zoom figure).
// Every data string is React text (the prototype interpolated titles, makers and loglines unescaped).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PROOFS, RUNTIME_SHORT } from '../content/copy';
import { AI_LABELS, audience, cost, gname, kind, lengthOf, titleCase, type Catalog } from '../format';
import { GameGenreIcon, Icon } from '../icons';
import { Seal } from '../parts';
import type { RealGame, ShelfGame, Stage } from '../types';
import { LAYER_TITLES, type LayerActions } from './types';

export function CoverImage({ game, sizes, lazy = false, alt }: { game: ShelfGame; sizes: string; lazy?: boolean; alt?: string }) {
  return (
    <img
      src={game.art.src}
      srcSet={game.art.srcSet}
      sizes={sizes}
      alt={alt ?? `${game.title} · stylized gameplay art`}
      decoding="async"
      {...(lazy ? { loading: 'lazy' as const } : {})}
    />
  );
}

export function PlayButton({ game, open, text = LAYER_TITLES.play }: { game: ShelfGame; open: LayerActions['open']; text?: string }) {
  return (
    <button type="button" className="primary" data-puff onClick={(e) => open('play', game.id, e.currentTarget)}>
      <Icon name="play" size={17} />
      {text}
    </button>
  );
}

function CertButton({ game, act }: { game: ShelfGame; act: LayerActions }) {
  return (
    <button type="button" className="secondary" onClick={(e) => act.open('cert', game.id, e.currentTarget)}>
      <Icon name="seal" size={18} />
      View certificate
    </button>
  );
}

export function ZoomButton({ label, onClick }: { label: string; onClick: (el: HTMLElement) => void }) {
  return (
    <button type="button" className="zoom" title={label} aria-label={label} onClick={(e) => onClick(e.currentTarget)}>
      <Icon name="expand" size={20} />
    </button>
  );
}

export function GameScene({ game: g, catalog, stage, act }: { game: ShelfGame; catalog: Catalog; stage: Stage; act: LayerActions }) {
  const d = g.rating.descriptors;
  const topics = d.themes.map((t) => t.replaceAll('-', ' ')).join(', ') || 'none';
  const genre = catalog.genres.find((k) => k.id === g.genre);
  return (
    <div className="detail">
      <div className="detail-cover">
        <CoverImage game={g} sizes="(min-width:761px) 50vw, 100vw" />
        <ZoomButton label="Expand gameplay art" onClick={(el) => act.open('zoom', g.id, el)} />
        <div className="over-copy">
          <div className="eyebrow">Sample game · Stylized gameplay art</div>
          <h2 className={g.title.length > 20 ? 'long' : ''}>{g.title}</h2>
          <strong>By {g.maker}</strong>
        </div>
      </div>
      <div className="layer-inner">
        <div className="meta">
          <span>
            <GameGenreIcon game={g} genre={genre} size={18} /> {gname(catalog, g)}
          </span>
          <span>
            <Icon name={g.session === 'runs' ? 'bolt' : 'book'} /> {kind(catalog, g)}
          </span>
          <span>
            <Icon name="time" /> {lengthOf(g)}
            {g.session === 'one-sitting' ? ' · One sitting' : ''}
          </span>
        </div>
        <p className="lead">{g.logline}</p>
        <div className="facts">
          <div>
            <h3>{AI_LABELS[g.ai.mode]}</h3>
            <p>
              {RUNTIME_SHORT[g.ai.mode]}{' '}
              {g.ai.mode === 'none' ? '' : g.ai.fallback === 'authored' ? 'Prewritten text takes over when there is no model.' : 'A model is required to play.'}
            </p>
          </div>
          <div>
            <h3>{audience(g)} · Content</h3>
            <p>
              Violence: {d.violence}. Sexual content: {d.sexual}.
              <br />
              Themes: {topics}.
            </p>
          </div>
          <div>
            <h3>
              {cost(g)}
              {g.commercial ? ' · Price undecided' : ''}
              {g.fanWork ? ' · Fan work' : ''}
            </h3>
            {g.fanWork && <p>Source · {g.fanWork.sources.join(', ')}</p>}
            <div className="game-tags">
              {g.tags.map((t) =>
                stage === 'C' ? (
                  <button key={t} type="button" onClick={() => act.tag(t)}>
                    #{t}
                  </button>
                ) : (
                  <span key={t}>#{t}</span>
                ),
              )}
            </div>
          </div>
        </div>
        <div className="actions">
          <PlayButton game={g} open={act.open} />
          <CertButton game={g} act={act} />
        </div>
      </div>
    </div>
  );
}

export function CertScene({ game: g, catalog, act }: { game: ShelfGame; catalog: Catalog; act: LayerActions }) {
  return (
    <article className="certificate">
      <div className="cert-plate">
        <img src="/art/shelf/cert.webp" alt="Illustration of the certifier" />
        <div>
          <span className="stamp">Sample certificate</span>
          <h2>{g.title}</h2>
          <strong>
            {gname(catalog, g)} · {kind(catalog, g)} · By {g.maker}
          </strong>
        </div>
      </div>
      <div className="layer-inner">
        <div className="verdict">
          <Seal />
          <div>
            <h3>Human approval · Sample</h3>
            <p>
              How certification is meant to work: the marketplace answers the maker’s report with a one-time challenge, repeats the quick
              checks and spot-checks the rest, then a person decides. This certificate is a sample.
            </p>
          </div>
        </div>
        <div className="checks">
          {PROOFS.map((p) => (
            <details key={p.name}>
              <summary>
                <Icon name="seal" size={20} />
                {p.name}
                <span>
                  {titleCase(g.checks[p.check])} <Icon name="down" size={15} />
                </span>
              </summary>
              <p>{p.body}</p>
            </details>
          ))}
        </div>
        <div className="actions">
          <PlayButton game={g} open={act.open} />
          <button type="button" className="secondary" onClick={act.back}>
            Back to game <Icon name="right" />
          </button>
        </div>
      </div>
    </article>
  );
}

export function DevScene({ real, index, act }: { real: RealGame; index: number; act: LayerActions }) {
  const art = real.art[index] ?? real.art[0];
  return (
    <div className="layer-inner">
      <div className="eyebrow">In development in Poof · Concept art</div>
      <h2>{real.title}</h2>
      <div className="dev-art">
        {art && <img src={art.src} alt={`${real.title} concept art ${index + 1}`} />}
        <ZoomButton label="Enlarge concept art" onClick={(el) => act.open('zoom', String(index), el)} />
      </div>
      <div className="dev-select">
        {real.art.map((a, i) => (
          <button key={a.src} type="button" className={index === i ? 'chosen' : ''} aria-pressed={index === i} onClick={() => act.frame(i)}>
            <img src={a.thumb} alt={`View concept ${i + 1}`} loading="lazy" />
          </button>
        ))}
      </div>
      <p>
        A longer game, still being made with Poof. A top-down crime sandbox with a cast of about 30 and a branching campaign, where soul-ghosts trail
        Rivet, the hero, through a city printed in two inks. Built in Godot.
      </p>
      <p className="fine">Concept art and target frames, not gameplay. The game is not on the marketplace.</p>
    </div>
  );
}

export function ZoomScene({ game, real, index }: { game: ShelfGame | undefined; real: RealGame; index: number }) {
  return (
    <figure>
      <img src={game ? game.art.src : real.art[index]?.src} alt={game ? `${game.title}, enlarged` : `${real.title} concept art ${index + 1}, enlarged`} />
      <figcaption>{game ? `${game.title} · Sample · stylized gameplay art` : `${real.title} · In development in Poof · Concept art`}</figcaption>
    </figure>
  );
}

/** The adult category's date-of-birth check: checked here in the page, never stored. */
export function DobScene({ act, onAdult }: { act: LayerActions; onAdult: () => void }) {
  const [alert, setAlert] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.max = new Date().toISOString().slice(0, 10);
  }, []);
  const refuse = (why: string) => {
    setAlert(why);
    input.current?.focus();
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get('date') ?? '');
    const now = new Date();
    const date = new Date(`${value}T00:00:00`);
    if (!value || Number.isNaN(+date) || date > now || date.getFullYear() < 1900) {
      refuse('Enter a real date of birth, from 1900 to today.');
      return;
    }
    const eligible = new Date(date);
    eligible.setFullYear(date.getFullYear() + 18);
    if (eligible > now) {
      refuse('You must be 18 or older. Adult games remain locked.');
      return;
    }
    onAdult();
  };
  return (
    <>
      <div className="gate-art">
        <img
          src="/art/shelf/gate-s.webp"
          srcSet="/art/shelf/gate-s.webp 800w, /art/shelf/gate.webp 1600w"
          sizes="(min-width:761px) 760px, 66vw"
          alt="A doorman and a studio robot checking a card at a doorway"
          width={800}
          height={450}
        />
        <span className="stamp">Illustration</span>
      </div>
      <div className="layer-inner">
        <div className="eyebrow">
          <Icon name="lock" size={16} /> Adult category · 18+
        </div>
        <h2>Confirm your age</h2>
        <p>Enter your date of birth to see the adult sample games. The date is checked on this page, never stored, and forgotten when this window closes.</p>
        <form id="birth" noValidate onSubmit={submit}>
          <label>
            Date of birth
            <input
              ref={input}
              name="date"
              type="date"
              required
              autoComplete="off"
              min="1900-01-01"
              aria-describedby="dob-error"
              aria-invalid={alert ? true : undefined}
            />
          </label>
          <p id="dob-error" role="alert">
            {alert}
          </p>
          <div className="actions">
            <button type="submit" className="primary" data-puff>
              Check age <Icon name="right" />
            </button>
            <button type="button" className="secondary" onClick={act.back}>
              Cancel
            </button>
          </div>
          <p className="fine">No tag ever unlocks sexual content involving minors or real people.</p>
        </form>
      </div>
    </>
  );
}
