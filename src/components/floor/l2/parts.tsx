/**
 * REUSE THESE on any record page (styles in `Record.module.css`):
 *  - `RecordHead`   the headline: kind stamp, meta words, name, one-line intro, chips under it, figures at the right,
 *                   and `status` on the line under the name (state, steps done, next step: `recordStatus.ts`);
 *  - `Production`   (own file) the production steps of any kind, with reasons and the reviewer's text folded;
 *  - `StateLine`    a state (glyph + word) with its reason in words, for a gap or a check;
 *  - `Section`      a titled block: heading, optional count, optional action at the right;
 *  - `StatStrip`    figures in one row of tiles (value + unit + label), wraps; `lead` makes the first one large;
 *  - `Chips`        short words in a row (abilities, tags);
 *  - `LinksRow`     links to other records with their picture and the reason (feeds from `connections()`);
 *  - `ScrollBox`    a scrolling region that shows when more is below (fade + "More" button), never a cut line;
 *  - `sourceWords`  what a raw source string means in plain words (the raw string belongs under Sources).
 * Also here since the port: `StateFlag`, `Note`, `Heading`, `Fields`, `Fold`, `Mini`, `XLink`, `human`, `plain`.
 *
 * Small pieces every Desk page draws (prototype `detail.js` `state`, `note`, `heading`, `fields`, `fold`, `human`,
 * `metrics`; Q0 D06 / D25 / D20). States come from the one state module; a state is never colour alone.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GamePicture } from './GamePicture';
import { ScrollBox } from './ScrollBox';
import { COVERAGE_STATE, normalizeState, type StateLook } from '@/lib/floor/states';
import type { JsonValue } from '@/lib/floor/types';
import { Noted } from '@/components/ui/Noted';
import { Icon } from '../media/Icon';
import { countWords, type HeadStatus } from './recordStatus';
import s from './L2Page.module.css';
import r from './Record.module.css';

export { ScrollBox };

const NOT_APPLICABLE: StateLook = { ...COVERAGE_STATE['n/a'], word: 'Not applicable' };

/** The look of a raw state word: one of Done, Partial, Missing, Unknown, Not applicable (and Proposed, for a plan). */
export function stateLook(raw: string): { key: string; look: StateLook } {
  const c = normalizeState(raw);
  return c === 'n/a' ? { key: 'na', look: NOT_APPLICABLE } : { key: c, look: COVERAGE_STATE[c] };
}

/** Glyph + word; `label` replaces the word (e.g. "Not stated"). */
export function StateFlag({ state, label, className }: { state: string | undefined; label?: string; className?: string }) {
  if (!state) return null;
  const { key, look } = stateLook(state);
  return (
    <span className={[s.flag, className ?? ''].join(' ')} data-s={key}>
      <i aria-hidden="true">{look.glyph}</i>{label ?? look.word}
    </span>
  );
}

/** Text the data carries, with generated-image tool names said plainly (honesty: generated is never game art). */
export function plain(t: string): string {
  return t.replace(/\b\w+(?: image_gen)?\b(?= gameplay mock| \/ qwen)/gi, 'generated').replace(/ \(#[0-9a-f]{6}\)/gi, '');
}

export function Note({ children }: { children?: string | null }) {
  return children ? <p className={s.note}>{plain(children)}</p> : null;
}

export function Heading({ children }: { children: ReactNode }) {
  return <h3 className={s.sub}>{children}</h3>;
}

const LABELS: Readonly<Record<string, string>> = {
  size: 'Size', hp: 'Health', npcs: 'NPCs', rof_hz: 'Rate · Hz', move_mps: 'Move · m/s', speed_mps: 'Speed · m/s', damage_type: 'Damage type',
  range_m: 'Range · m', reach_m: 'Reach · m', radius_m: 'Radius · m', splash_radius_m: 'Splash · m', reload_s: 'Reload · s', dot_dps: 'DoT · DPS',
  spread_deg: 'Spread · °', knockback_mps: 'Knockback · m/s', manaCost: 'Mana cost', swing_damage: 'Swing damage', cooldown_s: 'Cooldown · s',
  active_s: 'Time it can hit · s', tell_s: 'Warning · s', mp: 'MP', zoneStats: 'Zone statistics',
};

/** A data key as words: `damage_type` -> "Damage type", `levelRange` -> "Level range". */
export function human(k: string): string {
  if (LABELS[k]) return LABELS[k];
  const w = k.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().toLowerCase();
  return (w.charAt(0).toUpperCase() + w.slice(1)).replace(/\b(dps|hp|npcs?|xp|ui|ai|vfx|sfx)\b/gi, (a) => (a.toLowerCase() === 'npcs' ? 'NPCs' : a.toUpperCase()));
}

/** Any JSON value as readable fields (prototype `fields`): scalars as text, short lists joined, objects as a list. */
export function Fields({ value, skip = [] }: { value: JsonValue | undefined | null; skip?: readonly string[] }): ReactNode {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'object') return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : plain(String(value));
  if (Array.isArray(value)) {
    if (!value.length) return 'None listed';
    if (value.every((x) => typeof x !== 'object' && String(x).length < 40)) return value.map((x) => plain(String(x))).join(' · ');
    return <ol className={s.values}>{value.map((v, i) => <li key={i}><Fields value={v} /></li>)}</ol>;
  }
  const rows = Object.entries(value).filter(([k, v]) => v !== null && v !== undefined && !skip.includes(k));
  if (!rows.length) return null;
  return (
    <dl className={s.props}>
      {rows.map(([k, v]) => <div key={k}><dt>{human(k)}</dt><dd><Fields value={v} /></dd></div>)}
    </dl>
  );
}

export function Fold({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className={s.fold} open={open}>
      <summary>{title}<Icon name="more" /></summary>
      <section>{children}</section>
    </details>
  );
}

/** A labelled figure tile (`mini` in the prototype). */
export function Mini({ value, label, className }: { value: ReactNode; label: string; className?: string }) {
  return <div className={className}><small>{label}</small><b>{value}</b></div>;
}

/** Wider than this a picture is a row of poses, as in the room's rows (`rooms/parts/Thumb`). */
const STRIP = 2.1;

/** A record's picture small enough to stand beside its name: a row of poses shows its first one instead of a thin line. */
export function Face({ src, className }: { src: string; className?: string }) {
  const [strip, setStrip] = useState(false);
  return <GamePicture small className={[className ?? '', strip ? r.pose : ''].join(' ')} src={src} alt="" loading="lazy" decoding="async" onLoad={(e) => setStrip(e.currentTarget.naturalWidth > e.currentTarget.naturalHeight * STRIP)} />;
}

/** A record link (`xlink`): picture or icon, name, subtitle, arrow. */
export function XLink({ name, sub, image, icon = 'file', onClick }: { name: string; sub?: string; image?: string; icon?: 'file' | 'book'; onClick: () => void }) {
  return (
    <button type="button" className={s.xlink} onClick={onClick}>
      {image
        ? <Face className={s.face} src={image} />
        : <span className={s.face}><Icon name={icon} /></span>}
      <span><b>{name}</b>{sub ? <small>{sub}</small> : null}</span>
      <Icon name="open" size={15} />
    </button>
  );
}

/**
 * A read-model record as a plain JSON object, for code that reads its open (per-game) fields by name. The record was
 * parsed by its zod schema at the door, so this widens a type, it does not trust unparsed data.
 */
export function asRec(x: object): Record<string, JsonValue> {
  return x as Record<string, JsonValue>;
}

/** Narrow a JSON value to a plain object (or undefined). */
export function obj(v: JsonValue | undefined): Record<string, JsonValue> | undefined {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : undefined;
}
export function str(v: JsonValue | undefined): string | undefined {
  return typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : undefined;
}
export function arr(v: JsonValue | undefined): JsonValue[] {
  return Array.isArray(v) ? v : [];
}

export interface StatItem { label: string; value: ReactNode; unit?: string; note?: string }

/** The longest text a tile holds; anything longer is a sentence about the values, not a value. */
const TILE_CHARS = 23;

/** Figures in one row of tiles, all alike: a filled tile would read as a selected one. Long text goes under the row. */
export function StatStrip({ items }: { items: readonly StatItem[] }) {
  const long = items.filter((x) => typeof x.value === 'string' && x.value.length > TILE_CHARS);
  return (
    <>
      <Tiles items={items.filter((x) => !long.includes(x))} />
      {long.length ? <dl className={r.said}>{long.map((x) => <Noted key={x.label} note={x.note}><div><dt>{x.label}</dt><dd>{x.value}{x.unit ? ` ${x.unit}` : ''}</dd></div></Noted>)}</dl> : null}
    </>
  );
}

function Tiles({ items }: { items: readonly StatItem[] }) {
  if (!items.length) return null;
  // Past eleven the strip breaks into even rows instead of leaving one value alone on the last line.
  const even = items.length > 11 ? `calc(${(100 / Math.ceil(items.length / Math.ceil(items.length / 11))).toFixed(3)}% - 1px)` : undefined;
  return (
    <dl className={r.stats} style={even ? { ['--even' as string]: even } : undefined}>
      {items.map((x) => (
        <Noted key={x.label} note={x.note}>
        <div>
          <dt>{x.label}</dt>
          <dd data-words={(typeof x.value === 'string' && x.value.length > 14) || undefined}>{x.value}{x.unit ? <i>{x.unit}</i> : null}</dd>
        </div>
        </Noted>
      ))}
    </dl>
  );
}

/**
 * The headline of a record page. `figures` sit at the right; `children` (chips, act links) under the intro. `status`
 * is the first thing every kind says, always on the line under the name: state, "x of y steps done", the next open
 * step (`recordStatus.ts` builds it from steps or stages).
 */
export function RecordHead({ stamp, meta, title, intro, status, figures = [], children, dataRole }: {
  stamp?: string; meta?: readonly (string | undefined)[]; title: string; intro?: string | null; status?: HeadStatus;
  figures?: readonly StatItem[]; children?: ReactNode; dataRole?: string;
}) {
  const words = (meta ?? []).filter(Boolean).join(' \u00b7 ');
  return (
    <header className={r.head} data-role={dataRole}>
      <div className={r.headRow}>
        <div className={r.identity}>
          {stamp || words ? <div className={r.eyeline}>{stamp ? <span className={r.stamp}>{stamp}</span> : null}{words ? <span>{words}</span> : null}</div> : null}
          <h1 data-long={title.length > 18 || undefined} data-longest={title.length > 34 || undefined}>{title}</h1>
        </div>
        <div className={r.intro}>
          {intro ? <Intro key={intro} text={plain(intro)} /> : null}
          {children}
        </div>
        {figures.length ? <div className={r.figures}>{figures.map((f) => <Noted key={f.label} note={f.note}><div><b>{f.value}</b><small>{f.label}</small></div></Noted>)}</div> : null}
      </div>
      {status ? <StatusLine x={status} /> : null}
    </header>
  );
}

/** Two lines of the description; a longer one is read on in place. */
function Intro({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = line.current;
    if (!el || open || typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(() => setCut(el.scrollHeight > el.clientHeight + 2));
    seen.observe(el);
    return () => seen.disconnect();
  }, [open]);
  return (
    <>
      <p ref={line} data-open={open || undefined}>{text}</p>
      {cut || open ? <button type="button" className={r.readOn} aria-expanded={open} onClick={() => setOpen((x) => !x)}>{open ? 'Show less' : 'Read on'}</button> : null}
    </>
  );
}

/** The line of `RecordHead`'s `status`, for a page that draws its own heading. */
export function StatusLine({ x }: { x: HeadStatus }) {
  const count = countWords(x);
  return (
    <p className={r.status} data-role="record-status">
      {x.mark ?? <StateFlag state={x.state} />}
      {count ? <b>{count}</b> : null}
      {x.next ? <span className={r.next}>Next: <b>{x.next.name}.</b>{x.next.why ? ` ${plain(x.next.why)}` : ''}</span> : x.why ? <span className={r.next}>{plain(x.why)}</span> : null}
    </p>
  );
}

/** A state with its reason: "Missing. No picture has been made." `name` puts what is judged in front. */
export function StateLine({ state, label, name, children }: { state: string; label?: string; name?: string; children?: ReactNode }) {
  return (
    <div className={r.stateLine}>
      {name ? <b>{name}</b> : null}
      <StateFlag state={state} label={label} />
      {children ? <span className={r.reason}>{typeof children === 'string' ? plain(children) : children}</span> : null}
    </div>
  );
}

/** The facts on which the game's own records differ: each value with where it stands, none of them chosen. */
export function Disagree({ items }: { items: readonly string[] }) {
  return items.length ? <div className={r.disagree} role="note" data-role="sources-disagree"><b>Sources disagree</b><ul>{items.map((x) => <li key={x}>{plain(x)}</li>)}</ul></div> : null;
}

/** A titled block of a record page. */
export function Section({ title, count, action, children, dataRole }: { title: string; count?: number | string; action?: ReactNode; children: ReactNode; dataRole?: string }) {
  return (
    <section className={r.section} data-role={dataRole}>
      <header><h3 aria-level={2}>{title}</h3>{count !== undefined ? <span>{count}</span> : null}{action ? <div>{action}</div> : null}</header>
      {children}
    </section>
  );
}

export function Chips({ items }: { items: readonly string[] }) {
  return items.length ? <ul className={r.chips}>{items.map((x, i) => <li key={`${x}${i}`}>{x}</li>)}</ul> : null;
}

/** Links to other records, each with its picture and why it is linked. Draws nothing when there is none. */
export function LinksRow({ links, onOpen }: {
  links: readonly { entry: { kind: string; key: string; name: string; image?: string }; desc: string }[]; onOpen: (kind: string, key: string) => void;
}) {
  return links.length ? (
    <div className={r.links}>
      {links.map((l) => (
        <XLink key={`${l.entry.kind}:${l.entry.key}`} name={l.entry.name} sub={l.desc} image={l.entry.image} icon={l.entry.kind === 'questmap' || l.entry.kind === 'cast' ? 'book' : 'file'} onClick={() => onOpen(l.entry.kind, l.entry.key)} />
      ))}
    </div>
  ) : null;
}

/** A raw source string (`pipeline_artifacts items/item-1 "Attributes"`) as words a first-time reader understands. */
export function sourceWords(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const step = /"([^"]+)"/.exec(raw)?.[1];
  const parts: string[] = [];
  if (/^seed\b/.test(raw)) parts.push('Starting values from the design catalog, not measured in the running game.');
  if (/pipeline_artifacts/.test(raw)) parts.push(step ? `Values written by the \u201C${step}\u201D production step.` : 'Values written by a production step.');
  if (/combat-lab/.test(raw)) parts.push('Read from the game\u2019s own combat tables.');
  if (/0-100/.test(raw)) parts.push('Shown on a 0\u2013100 display scale.');
  if (parts.length) return parts.join(' ');
  return /[\\/_]|\.\w{2,4}\b/.test(raw) ? undefined : raw;
}
