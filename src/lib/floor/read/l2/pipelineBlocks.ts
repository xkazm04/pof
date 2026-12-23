/**
 * Server-only: a production step's free-form result as typed blocks. The pipeline's own view descriptor names the main
 * field, which goes first; working notes (prompts, provenance, engine wiring, derivations) are counted, not drawn. A
 * long text is cut at a sentence and a long list says how many entries it leaves out.
 */
import type { Block, Rgb } from '@/lib/floor/model/l2/pipelineBlocks';
import { trunc } from '../derive';
import { obj } from './catalog';
import { calm, label, legible, sentences } from './pipelineWords';
import { prose, type Json, type RecordCtx } from './rules/record';

export { calm, headline, label, sentences } from './pipelineWords';

const NOISE = /^(_.*|id|index|ok|file|task|fieldsPopulated|runDirExists|commandLine|test(?:Address|Kind)|\w+[a-z]Ids?|\w*[pP]aths?|produceDirection|genHistory|links|crossReferences?|wiringContract|provenance|evidence|python|selected\w*|iconBinding|source|sourceStep|questDir|runDir|path|parsed|tunables|costProvenance|measurementStatus)$|(Derivation|Provenance|Chain|Basis|ledgerRef|LedgerRef|Meaning|Means|Source)$|^gateTruth$|^contractDeviations$|^derivations?$/;
const isColour = (k: string) => /colou?r|tint|hex|swatch|accent/i.test(k);
const scalar = (v: unknown): v is string | number | boolean => typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean';

const NAMES = ['name', 'title', 'label', 'asset', 'layer', 'system', 'check', 'criterion', 'state', 'clip', 'track', 'phase', 'beat', 'element', 'token'];
const SAYS = ['note', 'description', 'text', 'summary', 'reads', 'message', 'meaning'];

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

export interface Say {
  (v: unknown, n?: number): string | undefined;
  /** The game's own data: every field is told, under its own name, and lists run longer. */
  whole?: true;
}
/** A field the page leaves out: a private one, or in a step's result what only the tools read. */
const hidden = (say: Say, k: string): boolean => (say.whole ? k.startsWith('_') : NOISE.test(k));
export const sayer = (ctx: RecordCtx): Say => (v, n = 900) => {
  const t = typeof v === 'string' ? prose(ctx, v, 4000)?.replace(/[ \t]{2,}/g, ' ') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : typeof v === 'number' ? String(v) : undefined;
  return t ? sentences(t, n) : undefined;
};

/** The same for the opening view: engine names told as words, and what is still only for the engine left out. */
export const plainSayer = (ctx: RecordCtx): Say => { const say = sayer(ctx); return (v, n = 900) => { const t = say(v, 4000), c = t && legible(calm(t)); return c ? sentences(c, n) : undefined; }; };

/** The same for a step's own result: what only the engine or the tools read goes into `notes`, as it was written. */
const notingSayer = (ctx: RecordCtx, notes: Set<string>): Say => {
  const say = sayer(ctx);
  return (v, n = 900) => {
    const t = say(v, 4000);
    if (!t) return undefined;
    const c = legible(t);
    if (!c) notes.add(t);
    return c && sentences(c, n);
  };
};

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
  const xs = Object.entries(o).filter(([k, x]) => !hidden(say, k) && x !== null).map(([k, x]) => { const t = flat(say, x, 120); return t ? `${label(k)}: ${t}` : undefined; }).filter((x): x is string => !!x);
  return xs.length ? trunc(xs.slice(0, 6).join('; '), n) : undefined;
}

const maxRows = (say: Say): number => (say.whole ? 60 : 14);

const blank = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);

function ofObjects(say: Say, title: string, rows: readonly Json[], total = rows.length): Block | undefined {
  const found = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => !hidden(say, k) && rows.some((r) => r[k] !== null && r[k] !== undefined));
  const max = maxRows(say), shown = rows.slice(0, max), all = shown.map((r) => found.map((k) => flat(say, r[k], 220) ?? ''));
  // What was written and is not told is a code name: a column of mostly those is a note for the engine, and so is a row that lost its name.
  const lost = (i: number, j: number) => !all[i][j] && !blank(shown[i][found[j]]);
  const at = found.map((_, j) => j).filter((j) => { const told = all.filter((c) => c[j]).length; return told > 0 && told > shown.filter((_, i) => lost(i, j)).length; });
  const keys = at.map((j) => found[j]), named = Math.max(0, keys.findIndex((k) => NAMES.includes(k)));
  const cells = all.flatMap((c, i) => (at.length && !lost(i, at[named]) && at.some((j) => c[j]) ? [at.map((j) => c[j])] : []));
  if (!cells.length) return undefined;
  const width = keys.map((_, i) => Math.max(...cells.map((c) => c[i].length)));
  const more = total > max ? { more: total - max } : {};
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
    const xs = [...new Set(v.map((x) => flat(say, x, 420)).filter((x): x is string => !!x))];
    if (!xs.length) return [];
    const long = Math.max(...xs.map((x) => x.length)) > 120;
    return [{ t: 'list', title, items: xs.slice(0, maxRows(say)), wide: long && xs.length > 4, ...(xs.length > maxRows(say) ? { more: xs.length - maxRows(say) } : {}) }];
  }
  const o = obj(v);
  if (!o) return [];
  const entries = Object.entries(o).filter(([k, x]) => !hidden(say, k) && x !== null && x !== undefined);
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

/** What a step wrote, main field first. `left` counts the parts the page does not draw; `notes` are those in engine words. */
export function blocksOf(ctx: RecordCtx, data: Json, main: string | undefined): { blocks: Block[]; left: number; notes: string[] } {
  const notes = new Set<string>(), say = notingSayer(ctx, notes);
  const all = Object.entries(data).filter(([k, v]) => k !== 'produceDirection' && k !== '_provenance' && k !== 'genHistory' && v !== null && v !== undefined);
  const kept = all.filter(([k]) => !NOISE.test(k));
  const first = kept.filter(([k]) => k === main), rest = kept.filter(([k]) => k !== main);
  const text = first.length && typeof first[0][1] === 'string' ? say(first[0][1], 2600) : undefined;
  const blocks: Block[] = text ? [{ t: 'prose', text, lead: true, wide: true }] : first.length ? ofValue(say, first[0][0], first[0][1], 0) : [];
  const loose = rest.filter(([, v]) => scalar(v)), deep = rest.filter(([, v]) => !scalar(v));
  const own = ofFields(say, loose, 0);
  blocks.push(...own.filter((b) => b.t !== 'facts'), ...deep.flatMap(([k, v]) => ofValue(say, k, v, 0)));
  blocks.splice(MAX_BLOCKS - 1, 0, ...own.filter((b) => b.t === 'facts'));
  return { blocks: blocks.slice(0, MAX_BLOCKS), left: all.length - kept.length + Math.max(0, blocks.length - MAX_BLOCKS) + notes.size, notes: [...notes] };
}

const asWritten: Say = Object.assign((v: unknown, n = 900) => {
  const t = typeof v === 'string' ? v.trim() : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : typeof v === 'number' ? String(v) : '';
  return t ? sentences(t, n) : undefined;
}, { whole: true as const });
/** More blocks than this make no page; the rest is said to be in the record. */
const WHOLE_MAX = 40;

/** A game's own data as blocks, in the order and with the names it was written in. */
export function plainBlocks(data: Json): Block[] {
  const all = ofFields(asWritten, Object.entries(data).filter(([k]) => !hidden(asWritten, k)), 0);
  return all.length <= WHOLE_MAX ? all : [...all.slice(0, WHOLE_MAX), { t: 'prose', text: `${all.length - WHOLE_MAX} more parts are in the stored record.` }];
}
