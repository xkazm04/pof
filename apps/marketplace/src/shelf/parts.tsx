/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// The shelf's drawn pieces (prototype main.js, genres.js, core.js): display headline with its swash, the
// spark and wave marks, the two-panel cover, the status marks and the approval seal. No hooks: these
// render on the server and inside client islands alike.
import { ShelfLink } from './runtime/ShelfLink';
import type { CSSProperties, ReactNode } from 'react';

export function Waves() {
  return (
    <svg viewBox="0 0 64 66" aria-hidden="true" className="waves">
      <path d="M56 34 8 6 16 22ZM46 42 0 39 15 49ZM48 52 16 62 32 64Z" fill="currentColor" />
    </svg>
  );
}

export function Starlets() {
  return (
    <svg viewBox="0 0 66 66" aria-hidden="true" className="spark">
      <path
        fill="currentColor"
        d="M23 2C22 23 19 29 1 32 18 35 21 41 23 60 26 41 29 35 44 31 29 30 26 22 23 2ZM50 1Q49 15 39 15 49 17 50 30 52 17 62 15 51 15 50 1M45 42Q44 51 37 52 44 53 45 63 46 53 53 52 46 51 45 42"
      />
    </svg>
  );
}

function Swash() {
  return (
    <svg className="swash" preserveAspectRatio="none" viewBox="0 0 370 38" aria-hidden="true">
      <path fill="currentColor" d="m0 27 17-8 43-6-21 1Q178-6 347 6l12 5-28-1 39 6-84-1 53 4Q201 11 8 37l27-7-28 3 28-7Zm217-7 72-3 28 4Z" />
    </svg>
  );
}

function GoArrow() {
  return (
    <svg viewBox="0 0 58 48" aria-hidden="true" className="go">
      <path fill="currentColor" d="m1 22 36-4L25 5l8-3 24 20-30 24-6-6 16-14-36 4Z" />
    </svg>
  );
}

/** The display headline: `{lead} <em>{word}</em>` with the red word over its swash. */
export function Headline({ lead, word }: { lead: string; word: string }) {
  return (
    <h1 className="headline">
      {lead}{' '}
      <em>
        {word}
        <Swash />
      </em>
    </h1>
  );
}

/** The torn seam between the two cover panels, and the OR burst on it. */
function Seam() {
  return (
    <>
      <div className="seam" aria-hidden="true">
        <svg viewBox="0 0 140 500" preserveAspectRatio="none">
          <path
            style={{ fill: 'var(--c-fffdf3)', stroke: 'var(--c-0a0a09)' }}
            strokeWidth="4"
            d="M105-4 60 252 71 246 10 508 26 508 92 227 81 233 127-4Z"
          />
          <path d="m118 0-48 233L108 0ZM12 500l52-220-46 222ZM93 74 68 170 73 143ZM66 345l-32 119 26-87Z" />
        </svg>
      </div>
      <div className="burst" aria-hidden="true">
        <span>OR</span>
      </div>
    </>
  );
}

export interface DuoPanel {
  /** Framework name, printed on the brush ribbon. */
  readonly name: string;
  /** The ripline under it. */
  readonly line: string;
  /** Key art: `src`, `srcSet` (story or action). */
  readonly src: string;
  readonly srcSet: string;
}

/**
 * The two-panel cover (prototype `duo`): Decision story on the yellow panel, Web action on the red.
 * `hrefs` renders the panels as links (the stage A cover), `onPick` as buttons (the store's filter), `picked` being the one that filters now (-1: neither).
 */
export function Duo({
  panels,
  hrefs,
  onPick,
  picked = -1,
}: {
  panels: readonly [DuoPanel, DuoPanel];
  hrefs?: readonly [string, string];
  onPick?: (i: number) => void;
  picked?: number;
}) {
  return (
    <div className="duo">
      {panels.map((p, i) => {
        const inner: ReactNode = (
          <>
            <img className="key" src={p.src} srcSet={p.srcSet} sizes="(min-width:761px) 62vw, 66vw" alt="" fetchPriority="high" />
            <span className="fx" aria-hidden="true">
              <i className="flare f1" />
              <i className="flare f2" />
              <i className="flare f3" />
            </span>
            <span className="ribbon">
              <span className="punch">
                <b>{p.name}</b>
                <span className="disc">
                  <GoArrow />
                </span>
              </span>
              <span className="ripline">{p.line}</span>
            </span>
          </>
        );
        const label = `${p.name} · ${p.line}`;
        const cls = `panel p${i}`;
        return hrefs ? (
          <ShelfLink key={p.name} className={`${cls} as-btn`} href={hrefs[i] ?? '/'} aria-label={label} data-turn="ink" data-carry={`panel:${i}`}>
            {inner}
          </ShelfLink>
        ) : (
          <button key={p.name} type="button" className={cls} aria-label={label} aria-pressed={picked === i} onClick={() => onPick?.(i)}>
            {inner}
          </button>
        );
      })}
      <Seam />
    </div>
  );
}

export type MarkStatus = 'today' | 'build' | 'planned';
const MARK_WORD: Readonly<Record<MarkStatus, string>> = { today: 'Today', build: 'In development', planned: 'Planned' };

/** Status marks: today is solid ink, in development is half, planned is an open ring. Always with the word. */
export function StatusMark({ status }: { status: MarkStatus }) {
  return (
    <span className={`mark ${status}`}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        {status === 'today' ? (
          <circle cx="8" cy="8" r="6.5" fill="currentColor" />
        ) : status === 'build' ? (
          <>
            <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" />
          </>
        ) : (
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 2.2" />
        )}
      </svg>
      {MARK_WORD[status]}
    </span>
  );
}

const SEAL_EDGE =
  Array.from({ length: 48 }, (_, i) => {
    const a = (i * Math.PI) / 24;
    const r = i % 2 ? 40 : 46;
    return `${i ? 'L' : 'M'}${48 + Math.cos(a) * r} ${48 + Math.sin(a) * r}`;
  }).join('') + 'Z';

/** The red approval seal of a (sample) certificate. */
export function Seal() {
  return (
    <svg className="approval" viewBox="0 0 96 96" fill="none" stroke="currentColor" aria-hidden="true">
      <path d={SEAL_EDGE} strokeWidth="1.75" />
      <circle cx="48" cy="48" r="36" strokeWidth="2" />
      <circle cx="48" cy="48" r="31" strokeDasharray="2 3" strokeWidth="2" />
      <path d="M31 49L43 61L67 35" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** `style` with CSS custom properties (`--i`, `--tone`, ...). */
export function cssVars(vars: Record<string, string | number>): CSSProperties {
  return vars as CSSProperties;
}
