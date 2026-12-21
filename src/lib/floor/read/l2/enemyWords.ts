/**
 * The enemy tables in plain words: names, the developer note without its code references, and each behaviour the tables
 * switch on as one sentence. A behaviour this file has no sentence for keeps its own name; nothing is guessed.
 */
import { titleOf } from './entry';
import { num, type Raw } from './enemyTables';
import { obj, str } from './catalog';

/** `pistol_whip` -> `Pistol whip`. */
export function wordsOf(id: string): string {
  const w = id.replace(/[_-]+/g, ' ').trim().toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** An enemy's name; the police unit is an acronym. */
export const enemyName = (id: string): string => (id === 'swat' ? 'SWAT' : titleOf(id));

const CODE = /\b\w+_\w+\b|--\w|\b[a-z]+\.[a-z]\w*|\bschema\b|\.(?:json|gd|md|mjs|py)\b|\b[A-Z][a-z]+[A-Z]\w*/;

/** The row's note for a reader: the leading name and the sentences that only name code are dropped. */
export function plainDoc(doc: string | undefined): string | undefined {
  if (!doc) return undefined;
  const body = doc.replace(/^[^:.]{1,48}:\s+/, '');
  const kept = body.split(/(?<=[.!?])\s+/).filter((t) => !CODE.test(t));
  const text = kept.join(' ').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : undefined;
}

/** A register note short enough and plain enough to print, else nothing (the raw note stays in the game's register). */
export function plainNote(note: string | undefined): string | undefined {
  const t = note?.replace(/^n\d+ \w+:\s*/i, '').trim();
  if (!t || t.length > 180 || CODE.test(t) || /[/\\]/.test(t)) return undefined;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const s = (v: unknown) => `${num(v) ?? '?'} s`;
const m = (v: unknown) => `${num(v) ?? '?'} m`;
const pct = (v: unknown) => `${Math.round((num(v) ?? 0) * 100)}%`;

/** The movement that makes the kind recognisable (`signature.kind`). */
const SIGNATURE: Readonly<Record<string, (g: Raw) => string>> = {
  peek: (g) => `Hides behind a box for ${s(g.hide_s)}, then fires a burst from its edge.`,
  wall: (g) => `Riot cops form one shield line, ${m(g.wall_gap_m)} apart, and advance together.`,
  pair: (g) => `One holds the firing lane while its partner runs to the next flank; they swap every ${s(g.swap_s)}.`,
  charge: () => 'Walks around whatever blocks its view, then charges straight in once it sees the player.',
  plant: (g) => `Plants its feet for ${s(g.plant_s)}, fires ${num(g.burst_rounds) ?? 'several'} rounds along one line, then steps ${m(g.side_step_m)} sideways.`,
  shift: (g) => `Changes its firing angle by ${num(g.shift_deg) ?? '?'}\u00B0 after every burst, gun up while it strafes.`,
  still: (g) => `Punishes standing still: ${s(g.still_s)} without moving shortens its warning to ${s(g.still_tell_s)}.`,
  scan: (g) => `Its head sweeps ${num(g.scan_deg) ?? '?'}\u00B0 to each side and it only fires at what stands in its beam. Cross behind the sweep.`,
  screen: (g) => `Steps between the player and the nearest ally within ${m(g.ally_m)} to shield it.`,
  siege: (g) => `Marches for ${s(g.march_s)} with the cannon cold, then stands for ${s(g.plant_s)} and fires once.`,
};

/** `off`: the tables carry it, but the game does not run it as it stands. */
export interface Trait { name: string; text: string; off?: boolean }

/** `optional`: the game runs its answers to the player's hands only when a switch is turned on (its schema says so). */
export function traitsOf(row: Raw, squad: Raw, optional: boolean): Trait[] {
  const out: Trait[] = [];
  const id = str(row.id) ?? '';
  const sig = obj(row.signature);
  const kind = str(sig?.kind);
  if (sig && kind) {
    const on = (str(squad.signature) ?? '').split('+').includes(id);
    const say = SIGNATURE[kind];
    out.push({ name: 'Signature move', text: `${say ? say(sig) : wordsOf(kind)}`, ...(on ? {} : { off: true }) });
  }
  const reacts = obj(row.reacts);
  const opt = optional ? { off: true } : {};
  const evade = obj(reacts?.evade), punish = obj(reacts?.punish), push = obj(reacts?.push);
  if (evade) {
    out.push({
      name: 'When the player winds up',
      text: str(evade.mode) === 'brace'
        ? `${pct(evade.chance)} of the time it turns and braces, within ${m(evade.range_m)}. Then not again for ${s(evade.cooldown_s)}.`
        : `${pct(evade.chance)} of the time it sidesteps ${m(evade.step_m)}, within ${m(evade.range_m)}. Then not again for ${s(evade.cooldown_s)}.`,
      ...opt,
    });
  }
  if (punish) out.push({ name: 'When the player misses', text: `${pct(punish.chance)} of the time it attacks at once, within ${m(punish.range_m)}. Then not again for ${s(punish.cooldown_s)}.`, ...opt });
  if (push) out.push({ name: 'When the player reloads', text: `It closes in from up to ${m(push.range_m)} away.`, ...opt });
  const stagger = num(row.stagger_s);
  if (stagger !== undefined) out.push({ name: 'When it is hit', text: stagger ? `Flinches for ${s(stagger)}, which cancels an attack it was winding up.` : 'Never flinches: a hit does not interrupt its attack.' });
  const danger = num(row.danger_m);
  if (danger) out.push({ name: 'When the player gets close', text: `Runs once the player is inside ${m(danger)}, and does not fire while running.` });
  const morale = num(row.morale);
  if (morale !== undefined) out.push({ name: 'Nerve', text: morale >= 1 ? 'Never panics.' : `Panics once ${pct(morale)} of its squad is down.` });
  if (row.uses_cover === true || row.flanks === true) out.push({ name: 'Positioning', text: [row.uses_cover === true ? 'takes cover' : '', row.flanks === true ? 'works around to the side' : ''].filter(Boolean).join(' and ').replace(/^./, (c) => c.toUpperCase()) + '.' });
  return out;
}
