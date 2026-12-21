/**
 * How a table shares its width, so that nothing is cut without a cue: the name first (as wide as the page's names
 * need), then the states, then the fields, then the line about each record. When the width runs out the line goes
 * first (it is in the name's hint), then the state words (the marks stay, their names stay in the head), then the
 * pipeline bars. What is left on a wide screen is spread, so a state never stands far from its name. Pure.
 */
import { fitColumns, type AttributeColumn } from './columns';

export const NAME_MIN = 210;
const NAME_NARROW = 160;
/** The most a name column takes; one very long name is cut (its hint has it) rather than pushing the states away. */
const NAME_MAX = 320;
const ABOUT_MIN = 150;
/** A line reads to about here; wider, it only pushes the states away from the name. */
const ABOUT_MAX = 640;
export const CUE_W = 34;

export interface FacetNeed {
  label: string;
  /** The longest state word the column shows ("Partial"). */
  word: number;
  /** Its sort arrow is on. */
  sorted: boolean;
  /** Small marks drawn after the state (a quest's steps). */
  marks: number;
}

export interface TableNeeds {
  width: number;
  /** The widest name of the page, px. */
  name: number;
  /** The names are sentences (lines of dialogue): they share the width with the line instead of taking what they need. */
  sentence: boolean;
  lined: boolean;
  /** The longest line of the page, px. */
  line: number;
  /** The name's share beside the line, for names that are sentences. */
  share: number;
  attrs: readonly AttributeColumn[];
  pre: readonly string[];
  post: readonly string[];
  facets: readonly FacetNeed[];
  steps: number;
}

export interface TableLayout {
  template: string;
  minWidth: number;
  attrs: AttributeColumn[];
  lined: boolean;
  /** States as marks only. */
  compact: boolean;
  spark: boolean;
}

/** The least a story column's own width asks for: `minmax(190px,1fr)` -> 190. */
const least = (w: string): number => Number(/(\d+)px/.exec(w)?.[1] ?? 100);
const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);

const wide = (f: FacetNeed): number => Math.max(Math.round(f.label.length * 7.5) + 42 + (f.sorted ? 15 : 0), Math.round(f.word * 7.4) + 38 + (f.marks ? 12 + f.marks * 12 : 0), 92);
const narrow = (f: FacetNeed): number => Math.max(44, Math.round(f.label.length * 7.5) + 18 + (f.sorted ? 15 : 0));

export function layoutTable(n: TableNeeds): TableLayout {
  const extras = sum([...n.pre, ...n.post].map(least));
  const sparkW = n.steps ? 22 + n.steps * 8 : 0;
  const rest = extras + CUE_W;
  const full = sum(n.facets.map(wide));
  const compact = NAME_MIN + full + sparkW + rest > n.width;
  const facetW = n.facets.map(compact ? narrow : wide);
  const nameMin = compact ? NAME_NARROW : NAME_MIN;
  const spark = n.steps > 0 && nameMin + sum(facetW) + sparkW + rest <= n.width;
  const fixed = sum(facetW) + (spark ? sparkW : 0) + rest;
  const { sentence } = n;
  const nameW = Math.max(nameMin, Math.min(NAME_MAX, Math.ceil(n.name)));
  // A name in full comes before a field.
  const spare = n.width - fixed - (sentence ? nameMin : nameW);
  // The fields leave room for the line; without that room there is no line, and the fields may take it.
  const withLine = fitColumns(n.attrs, spare - ABOUT_MIN);
  const lined = n.lined && spare - sum(withLine.map((a) => a.width)) >= ABOUT_MIN;
  const attrs = lined ? withLine : fitColumns(n.attrs, spare);
  const template = [
    sentence ? `minmax(${nameMin}px,${lined ? n.share * 3 : 3}fr)` : `minmax(${nameMin}px,${nameW}px)`,
    ...(lined ? [sentence ? `minmax(${ABOUT_MIN}px,3fr)` : `minmax(${ABOUT_MIN}px,${Math.max(ABOUT_MIN, Math.min(ABOUT_MAX, Math.ceil(n.line)))}px)`] : []),
    ...attrs.map((a) => (lined ? `${a.width}px` : `minmax(${a.width}px,${Math.round(a.width * 1.4)}px)`)),
    ...n.pre,
    ...facetW.map((w) => `minmax(${w}px,1fr)`),
    ...n.post,
    ...(spark ? [`${sparkW}px`] : []),
    `${CUE_W}px`,
  ].join(' ');
  return { template, minWidth: nameMin + (lined ? ABOUT_MIN : 0) + sum(attrs.map((a) => a.width)) + fixed, attrs, lined, compact, spark };
}
