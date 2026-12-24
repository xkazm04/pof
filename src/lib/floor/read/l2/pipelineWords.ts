/**
 * The words of a production step's own result. It is written for the tools as much as for people, so a text loses what
 * only a programmer reads (`internalWords`), a data key becomes its words, and a long text ends at a sentence. Pure.
 */
import { trunc } from '../derive';
import { withUnit } from '@/lib/floor/unitKey';
import { isInternalWording, readable } from '../internalWords';

const KEY_WORDS: Readonly<Record<string, string>> = { tcIn: 'From second', tcOut: 'To second', tc: 'At second', skipped: 'Already in the project', created: 'Made by this step' };
/** A data key as words: `lightAttackReferenceDamage` -> "Light attack reference damage", `sight_m` -> "Sight (m)". */
export const label = (k: string): string => KEY_WORDS[k] ?? withUnit(k, keyWords);
function keyWords(k: string): string {
  const w = k.replace(/^b(?=[A-Z][a-z])/, '').replace(/[_-]+/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').trim();
  const t = w.replace(/\b([a-z]{2,})(\d+)\b/g, '$1 $2').split(' ').map((x) => (/^[A-Z]{2,}\d*$/.test(x) ? x : x.toLowerCase())).join(' ').replace(/\b(hp|ui|sfx|vfx|gpu|vo|npc|hud|uv)\b/g, (x) => x.toUpperCase());
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Whole sentences up to about `n` characters; a text that goes on ends in an ellipsis. */
export function sentences(t: string, n: number): string {
  if (t.length <= n) return t;
  let out = '';
  for (const x of t.split(/(?<=[.!?])\s+/)) { if (out && out.length + x.length > n) break; out += `${out ? ' ' : ''}${x}`; }
  if (out.length > n * 1.6) return trunc(out, n) ?? out; // cut inside a sentence: `trunc` marks it
  return out.length < t.trim().length ? `${out} \u2026` : out;
}

const REFERENCE = /\s*\((?:[^()]*(?:\w_\w|::|\b[a-z]+[A-Z]|\u00b7|\bstep\b)[^()]*)\)/g;
const ENGINE = /\b(?!PoF\b)(?:[A-Z]{1,4}_\w+|\w+::\w+|[A-Z]\w+(?:\.[A-Z]\w+)+|[a-z]+[A-Z]\w*|[A-Z][a-z]+[A-Z]\w*)\b/g;
/** A sentence about which event or function runs says nothing to a player of the game. */
const CALL = /\b(?:AnimNotify_?|(?:On|Execute|Apply|Get|Set|Handle|Spawn|Begin|End|Try|Notify|Broadcast)[A-Z])\w*/;
/** Engine names as words, and the sentences that are only about them left out when plain ones remain. */
export function calm(t: string): string {
  const all = t.replace(REFERENCE, '').split(/(?<=[.!?;])\s+/), plain = all.filter((x) => (x.match(ENGINE) ?? []).length < 3 && !CALL.test(x));
  const words = (x: string) => label(x.replace(/^[A-Z]{1,4}_/, '').split(/::|\./).pop() ?? x).toLowerCase();
  const out = (plain.length ? plain : all).join(' ').replace(ENGINE, words).replace(/;$/, '.');
  return out.replace(/(^|(?<!\b(?:i\.e|e\.g|vs))[.!?] )([a-z])/g, (_, gap: string, c: string) => gap + c.toUpperCase());
}
/** A sentence for the headline: whole when it fits two lines, else ended at its last clause that does. */
export function headline(t: string | undefined, max = 165): string | undefined {
  if (!t || t.length <= max) return t;
  const cut = ([[' \u2014 ', 40], [': ', 40], ['; ', 40], [', ', 100]] as const).map(([x, from]) => ({ i: t.lastIndexOf(x, max - 1), from })).filter((x) => x.i >= x.from).map((x) => x.i);
  return cut.length ? `${t.slice(0, Math.max(...cut))}.` : trunc(t, max);
}

/** A name that is only its words, joined for a file or a field: `A_Hero_Fall_StandUp`, `spring_arm`, `lightAttack`. */
const NAMED = /^(?:[A-Z]{1,4}_[A-Z][A-Za-z0-9]*(?:_[A-Z0-9][A-Za-z0-9]*)*|[a-z]+\d*(?:_[a-z0-9]+)+|[a-z]{2,}(?:[A-Z][a-z]+)+)$/;

/**
 * What a reader can read of a text: a lone name as its words; else the sentences without code names, else the clauses
 * without them. Undefined when it is only for the engine or the tools (then it is a note, read under Sources).
 */
export function legible(t: string): string | undefined {
  if (!isInternalWording(t)) return t;
  const name = t.trim();
  if (!/\s/.test(name)) { const w = NAMED.test(name) ? label(name.replace(/^[A-Z]{1,4}_/, '')) : undefined; return w && !isInternalWording(w) ? w : undefined; }
  const whole = readable(t);
  if (whole) return whole;
  const parts = t.replace(/\s*[([][^()[\]]*[)\]]/g, (b) => (isInternalWording(b) ? '' : b)).split(/\s+\u2014\s+|\s+\u00b7\s+|[;:]\s+/).map((x) => x.trim());
  const kept = parts.filter((x) => x.length > 24 && !isInternalWording(x) && !/\b(?:the|a|an|of|to|and|or|is|are|by|in|on|as|which|that)$/.test(x)).map((x) => `${x.charAt(0).toUpperCase()}${x.slice(1).replace(/[.,]$/, '')}.`);
  return kept.length ? kept.join(' ') : undefined;
}
