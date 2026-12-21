/**
 * Server-only: a production step's free-form result as typed blocks. The pipeline's own view descriptor names the main
 * field, which goes first; working notes (prompts, provenance, engine wiring, derivations) are counted, not drawn. A
 * long text is cut at a sentence and a long list says how many entries it leaves out.
 */
import type { Block, Rgb } from '@/lib/floor/model/l2/pipelineBlocks';
import { trunc } from '../derive';
import { obj } from './catalog';
import { prose, type Json, type RecordCtx } from './rules/record';

const NOISE = /^(_.*|id|index|ok|file|task|fieldsPopulated|runDirExists|commandLine|test(?:Address|Kind)|\w+[a-z]Ids?|\w*[pP]aths?|produceDirection|genHistory|links|crossReferences?|wiringContract|provenance|evidence|python|selected\w*|iconBinding|source|sourceStep|questDir|runDir|path|parsed|tunables|costProvenance|measurementStatus)$|(Derivation|Provenance|Chain|Basis|ledgerRef|LedgerRef|Meaning|Means|Source)$|^gateTruth$|^contractDeviations$|^derivations?$/;
const isColour = (k: string) => /colou?r|tint|hex|swatch|accent/i.test(k);
const scalar = (v: unknown): v is string | number | boolean => typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean';

const KEY_WORDS: Readonly<Record<string, string>> = { tcIn: 'From second', tcOut: 'To second', tc: 'At second' };
const NAMES = ['name', 'title', 'label', 'asset', 'layer', 'system', 'check', 'criterion', 'state', 'clip', 'track', 'phase', 'beat', 'element', 'token'];
const SAYS = ['note', 'description', 'text', 'summary', 'reads', 'message', 'meaning'];

/** A data key as words: `lightAttackReferenceDamage` -> "Light attack reference damage". */
export function label(k: string): string {
  if (KEY_WORDS[k]) return KEY_WORDS[k];
  const w = k.replace(/[_-]+/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').trim();
  const t = w.replace(/\b([a-z]{2,})(\d+)\b/g, '$1 $2').split(' ').map((x) => (/^[A-Z]{2,}\d*$/.test(x) ? x : x.toLowerCase())).join(' ').replace(/\b(hp|ui|sfx|vfx|gpu|vo|npc|hud|uv)\b/g, (x) => x.toUpperCase());
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Whole sentences up to about `n` characters. */
export function sentences(t: string, n: number): string {
  if (t.length <= n) return t;
  let out = '';
  for (const x of t.split(/(?<=[.!?])\s+/)) { if (out && out.length + x.length > n) break; out += `${out ? ' ' : ''}${x}`; }
  return out.length > n * 1.6 ? trunc(out, n) ?? out : out;
}

const REFERENCE = /\s*\((?:[^()]*(?:\w_\w|::|\b[a-z]+[A-Z]|\u00b7|\bstep\b)[^()]*)\)/g;
const ENGINE = /\b(?!PoF\b)(?:[A-Z]{1,4}_\w+|\w+::\w+|[A-Z]\w+(?:\.[A-Z]\w+)+|[a-z]+[A-Z]\w*|[A-Z][a-z]+[A-Z]\w*)\b/g;
/** Engine names as words, and the sentences that are only about them left out when plain ones remain. */
export function calm(t: string): string {
  const all = t.replace(REFERENCE, '').split(/(?<=[.!?;])\s+/), plain = all.filter((x) => (x.match(ENGINE) ?? []).length < 3);
  const words = (x: string) => label(x.replace(/^[A-Z]{1,4}_/, '').split(/::|\./).pop() ?? x).toLowerCase();
  const out = (plain.length ? plain : all).join(' ').replace(ENGINE, words).replace(/;$/, '.');
  return out.replace(/(^|[.!?] )([a-z])/g, (_, gap: string, c: string) => gap + c.toUpperCase());
}
/** A sentence for the headline: whole when it fits two lines, else ended at its last clause that does. */
export function headline(t: string | undefined, max = 165): string | undefined {
  if (!t || t.length <= max) return t;
  const cut = ([[' \u2014 ', 40], [': ', 40], ['; ', 40], [', ', 100]] as const).map(([x, from]) => ({ i: t.lastIndexOf(x, max - 1), from })).filter((x) => x.i >= x.from).map((x) => x.i);
  return cut.length ? `${t.slice(0, Math.max(...cut))}.` : trunc(t, max);
}

export function rgbOf(v: unknown): Rgb | undefined {
  if (typeof v === 'string') {
    const m = /#([0-9a-f]{6})\b/i.exec(v);
    if (!m) return undefined;
    const n = parseInt(m[1], 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  if (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && x >= 0 && x <= 1)) {
    // Engine tints are linear light; a screen colour is sRGB.
    const s = (x: number) => Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
    return [s(v[0] as number), s(v[1] as number), s(v[2] as number)];
  }
  return undefined;
}

export interface Say { (v: unknown, n?: number): string | undefined }
export const sayer = (ctx: RecordCtx): Say => (v, n = 900) => {
  const t = typeof v === 'string' ? prose(ctx, v, 4000)?.replace(/[ \t]{2,}/g, ' ') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : typeof v === 'number' ? String(v) : undefined;
  return t ? sentences(t, n) : undefined;
};

/** The same for the opening view: engine names told as words. */
export const plainSayer = (ctx: RecordCtx): Say => { const say = sayer(ctx); return (v, n = 900) => { const t = say(v, 4000); return t ? sentences(calm(t), n) : undefined; }; };

function flat(say: Say, v: unknown, n = 300): string | undefined {
  if (scalar(v)) return say(v, n);
  if (Array.isArray(v)) {
    const xs = v.map((x) => flat(say, x, 140)).filter((x): x is string => !!x);
    return xs.length ? trunc(xs.slice(0, 8).join(' \u00b7 ') + (xs.length > 8 ? ` and ${xs.length - 8} more` : ''), n) : undefined;
  }
  const o = obj(v);
  if (!o) return undefined;
  const said = SAYS.find((k) => typeof o[k] === 'string'), named = NAMES.find((k) => typeof o[k] === 'string');
  if (said) return trunc([named && say(o[named], 80), say(o[said], n)].filter(Boolean).join(': '), n);
  const xs = Object.entries(o).filter(([k, x]) => !NOISE.test(k) && x !== null).map(([k, x]) => { const t = flat(say, x, 120); return t ? `${label(k)}: ${t}` : undefined; }).filter((x): x is string => !!x);
  return xs.length ? trunc(xs.slice(0, 6).join('; '), n) : undefined;
}

const MAX_ROWS = 14;

function ofObjects(say: Say, title: string, rows: readonly Json[], total = rows.length): Block | undefined {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => !NOISE.test(k) && rows.some((r) => r[k] !== null && r[k] !== undefined));
  if (!keys.length) return undefined;
  const cells = rows.slice(0, MAX_ROWS).map((r) => keys.map((k) => flat(say, r[k], 220) ?? ''));
  const width = keys.map((_, i) => Math.max(...cells.map((c) => c[i].length)));
  const more = total > MAX_ROWS ? { more: total - MAX_ROWS } : {};
  if (keys.length <= 6 && width.reduce((a, b) => a + Math.min(b, 90), 0) <= 300 && width.every((w) => w <= 160)) {
    return { t: 'table', title, columns: keys.map(label), rows: cells, wide: keys.length > 4 || width.reduce((a, b) => a + b, 0) > 90, ...more };
  }
  const nameAt = keys.indexOf(NAMES.find((k) => keys.includes(k)) ?? '');
  return {
    t: 'cards', title, wide: rows.length > 2, ...more,
    items: cells.map((c, i) => ({ name: (nameAt < 0 ? undefined : trunc(c[nameAt], 160)) ?? `${title.replace(/s$/, '')} ${i + 1}`, facts: keys.flatMap((k, j) => (j !== nameAt && c[j] ? [{ label: label(k), text: c[j] }] : [])).slice(0, 6) })),
  };
}

/** The blocks of one named value. */
function ofValue(say: Say, key: string, v: unknown, depth: number): Block[] {
  const title = label(key);
  if (Array.isArray(v)) {
    const colour = isColour(key) ? rgbOf(v) : undefined;
    if (colour) return [{ t: 'swatches', items: [{ name: title, rgb: colour }] }];
    const objs = v.map(obj).filter((x): x is Json => !!x);
    if (objs.length && objs.length === v.length) { const b = ofObjects(say, title, objs); return b ? [b] : []; }
    const xs = v.map((x) => flat(say, x, 420)).filter((x): x is string => !!x);
    if (!xs.length) return [];
    const long = Math.max(...xs.map((x) => x.length)) > 120;
    return [{ t: 'list', title, items: xs.slice(0, MAX_ROWS), wide: long && xs.length > 4, ...(xs.length > MAX_ROWS ? { more: xs.length - MAX_ROWS } : {}) }];
  }
  const o = obj(v);
  if (!o) return [];
  const entries = Object.entries(o).filter(([k, x]) => !NOISE.test(k) && x !== null && x !== undefined);
  const kids = entries.map(([, x]) => obj(x));
  if (entries.length > 1 && kids.every(Boolean)) { const b = ofObjects(say, title, entries.map(([k, x]) => ({ name: label(k), ...obj(x) }))); return b ? [b] : []; }
  return ofFields(say, entries, depth + 1, title);
}

/** Loose fields: numbers as figures, colours as swatches, words as labelled rows (a long text by its first sentences). */
function ofFields(say: Say, entries: readonly (readonly [string, unknown])[], depth: number, title?: string): Block[] {
  const figures: { label: string; value: string | number }[] = [], facts: { label: string; text: string }[] = [], swatches: { name: string; rgb: Rgb }[] = [];
  const nested: Block[] = [];
  for (const [k, v] of entries) {
    if (scalar(v)) {
      const colour = typeof v === 'string' && v.length < 40 && isColour(k) ? rgbOf(v) : undefined;
      const t = say(v, entries.length === 1 ? 900 : 280);
      if (colour) swatches.push({ name: label(k), rgb: colour });
      else if (typeof v === 'number') figures.push({ label: label(k), value: v });
      else if (t && entries.length === 1 && t.length > 120) return [{ t: 'prose', title: title ?? label(k), text: t }];
      else if (t) facts.push({ label: label(k), text: t });
    } else if (depth < 2 || Array.isArray(v)) nested.push(...ofValue(say, k, v, depth));
    else { const t = flat(say, v); if (t) facts.push({ label: label(k), text: t }); }
  }
  const out: Block[] = [];
  const own = title ? { title } : {};
  if (figures.length > 1 || (figures.length && !facts.length)) out.push({ t: 'figures', ...own, items: figures.slice(0, 12) });
  else facts.unshift(...figures.map((f) => ({ label: f.label, text: String(f.value) })));
  if (swatches.length) out.push({ t: 'swatches', ...(out.length ? {} : own), items: swatches });
  if (facts.length) out.push({ t: 'facts', ...(out.length ? {} : title ? own : { title: 'In short' }), rows: facts.slice(0, 10) });
  return [...out, ...nested];
}

const MAX_BLOCKS = 8;

/** What a step wrote, main field first. `left` counts the parts the page does not draw. */
export function blocksOf(ctx: RecordCtx, data: Json, main: string | undefined): { blocks: Block[]; left: number } {
  const say = sayer(ctx);
  const all = Object.entries(data).filter(([k, v]) => k !== 'produceDirection' && k !== '_provenance' && k !== 'genHistory' && v !== null && v !== undefined);
  const kept = all.filter(([k]) => !NOISE.test(k));
  const first = kept.filter(([k]) => k === main), rest = kept.filter(([k]) => k !== main);
  const text = first.length && typeof first[0][1] === 'string' ? say(first[0][1], 2600) : undefined;
  const blocks: Block[] = text ? [{ t: 'prose', text, lead: true, wide: true }] : first.length ? ofValue(say, first[0][0], first[0][1], 0) : [];
  const loose = rest.filter(([, v]) => scalar(v)), deep = rest.filter(([, v]) => !scalar(v));
  const own = ofFields(say, loose, 0);
  blocks.push(...own.filter((b) => b.t !== 'facts'), ...deep.flatMap(([k, v]) => ofValue(say, k, v, 0)));
  blocks.splice(MAX_BLOCKS - 1, 0, ...own.filter((b) => b.t === 'facts'));
  return { blocks: blocks.slice(0, MAX_BLOCKS), left: all.length - kept.length + Math.max(0, blocks.length - MAX_BLOCKS) };
}
