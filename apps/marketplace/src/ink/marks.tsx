// Small marks Ink to Life repeats: the status label of a scene, the stamp on a bullet, the inked underline of a
// headline, a bullet. Status words come from STATUS_LABEL (the Crate's words), so the two pages say the same.
import type { ReactNode } from 'react';
import { STATUS_LABEL, type Status } from '@m/content/facts';

/** The scene's status in its meta row: Today is printed on yellow (`live`), the rest on ink. */
export function StatusMark({ status }: { status: Status }) {
  return (
    <span className={status === 'today' ? 'status live' : 'status'}>
      <b></b>
      {STATUS_LABEL[status]}
    </span>
  );
}

/** A stamp in front of a bullet whose status differs from its scene's. Today is yellow, Planned is outlined. */
export function Stamp({ status }: { status: Status }) {
  return <strong className={status === 'today' ? 'stamp' : `stamp ${status}`}>{STATUS_LABEL[status]}</strong>;
}

/** The brush underline under a headline's red word. */
export function Underline() {
  return (
    <svg className="underline" aria-hidden="true" viewBox="0 0 480 36" preserveAspectRatio="none">
      <path d="M1 30 Q143 -2 413 6L385 7L452 10L427 11L469 16Q243 11 67 34L88 29L12 36L31 31L3 33L17 29Z M27 21Q175 0 302 4Q132 7 27 21M279 21Q389 15 472 20L375 19Z" />
    </svg>
  );
}

/** One bullet. With `stamp`, the prototype's `<span><strong class="stamp">…</strong> text</span>` form. */
export function Li({ stamp, children }: { stamp?: Status; children: ReactNode }) {
  return (
    <li>
      <div>
        {stamp ? (
          <span>
            <Stamp status={stamp} /> {children}
          </span>
        ) : (
          children
        )}
      </div>
    </li>
  );
}

/** The selected guardian's name (`dragon` / `phoenix`), kept current by the runtime. */
export function BeastName() {
  return <span data-beast-name="">dragon</span>;
}

/** The selected treasure's name (`crown` / `key`), kept current by the runtime. */
export function RelicName() {
  return <span data-relic-name="">crown</span>;
}

/** The green-yellow check badge used on proofs and on the vault branch. */
export function Passed() {
  return (
    <svg viewBox="0 0 46 46" className="passed">
      <circle cx="23" cy="23" r="20" fill="var(--yellow)" stroke="var(--ink)" strokeWidth="4" />
      <path stroke="var(--ink)" fill="none" strokeWidth="5" d="M10 22l9 9 16-17" />
    </svg>
  );
}

/** The thirteen bars of a voice clip. */
export function Voice() {
  return (
    <span className="voice">
      {[16, 43, 35, 72, 48, 100, 80, 54, 76, 45, 21, 30, 12].map((h, i) => (
        <i key={i} style={{ height: `${h}%` }}></i>
      ))}
    </span>
  );
}
