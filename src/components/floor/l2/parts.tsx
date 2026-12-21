/**
 * Small pieces every Desk page draws (prototype `detail.js` `state`, `note`, `heading`, `fields`, `fold`, `human`,
 * `metrics`; Q0 D06 / D25 / D20). States come from the one state module; a state is never colour alone.
 */
import type { ReactNode } from 'react';
import { COVERAGE_STATE, STEP_STATE, normalizeState, type StateLook } from '@/lib/floor/states';
import type { JsonValue } from '@/lib/floor/types';
import { Icon } from '../media/Icon';
import s from './L2Page.module.css';

/** The look of a raw state word: `todo` keeps its own word ("To do"), everything else goes through the normaliser. */
export function stateLook(raw: string): { key: string; look: StateLook } {
  if (raw === 'todo') return { key: 'todo', look: STEP_STATE.todo };
  const c = normalizeState(raw);
  return { key: c === 'n/a' ? 'na' : c, look: COVERAGE_STATE[c] };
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
  size: 'Size', hp: 'HP', npcs: 'NPCs', rof_hz: 'Rate · Hz', move_mps: 'Move · m/s', speed_mps: 'Speed · m/s', damage_type: 'Damage type',
  range_m: 'Range · m', reach_m: 'Reach · m', radius_m: 'Radius · m', splash_radius_m: 'Splash · m', reload_s: 'Reload · s', dot_dps: 'DoT · DPS',
  spread_deg: 'Spread · °', knockback_mps: 'Knockback · m/s', manaCost: 'Mana cost', swing_damage: 'Swing damage', cooldown_s: 'Cooldown · s',
  active_s: 'Active · s', tell_s: 'Tell · s', mp: 'MP', zoneStats: 'Zone statistics',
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

/** A record link (`xlink`): picture or icon, name, subtitle, arrow. */
export function XLink({ name, sub, image, icon = 'file', onClick }: { name: string; sub?: string; image?: string; icon?: 'file' | 'book'; onClick: () => void }) {
  return (
    <button type="button" className={s.xlink} onClick={onClick}>
      {image
        // A game picture served as-is (thumbnail of a record); next/image would re-encode it.
        // eslint-disable-next-line @next/next/no-img-element
        ? <img className={s.face} src={image} alt="" loading="lazy" />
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
