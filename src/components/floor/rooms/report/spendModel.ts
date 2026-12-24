/** The studio's model spend as figures: the read model's lines ("judge-content: 2582 runs, 745.21 USD") parsed. Pure. */
import type { FloorL1 } from '@/lib/floor/types';

export interface SpendRow {
  key: string; label: string; what?: string; usd: number; runs: number;
  /** Runs of this row whose cost is not known; `noCost` when that is all of them (`usd` then says nothing). */
  unknown?: number; noCost?: boolean;
}
/** An amount, or the words the read model gave instead of one. */
export type Amount = number | string;
export interface SpendModel {
  usd?: Amount; game?: Amount; gameRuns?: number; unnamed?: Amount;
  runs?: number; unknown?: number; tokens?: number; seenTokens?: number; tasks: SpendRow[]; days: SpendRow[]; rest: string[];
}

const TASKS: Readonly<Record<string, [string, string]>> = {
  'judge-content': ['Judging content', 'A model grades generated items, quests and text'],
  'judge-visual': ['Judging pictures', 'A model looks at renders and screenshots'],
  'thought-part': ['Working on your thoughts', 'One part of a thought you handed over'],
  'studio-turn': ['Decision Studio', 'Making the options you choose from'],
};
const LINE = /^(.+?): (?:([\d.,]+) runs?, (?:([\d.,]+) USD|cost not known)|(?:([\d.,]+) USD|cost not known), ([\d.,]+) runs?)(?:, ([\d.,]+) with cost not known)?$/;
const num = (t: string | undefined): number => Number((t ?? '0').replace(/,/g, ''));

export function spendModel(c: FloorL1): SpendModel {
  const said = (re: RegExp): Amount | undefined => { const v = c.facts?.find((f) => re.test(f.label))?.value; return typeof v === 'number' || typeof v === 'string' ? v : undefined; };
  const fact = (re: RegExp) => { const v = said(re); return typeof v === 'number' ? v : undefined; };
  const out: SpendModel = {
    usd: said(/spend/i), game: said(/^this game/i), gameRuns: fact(/name this game/i), unnamed: said(/name no game/i),
    runs: fact(/^model runs$/i) ?? fact(/runs/i), unknown: fact(/^runs with cost not known$/i),
    tokens: fact(/^tokens written$/i) ?? fact(/tokens/i), seenTokens: fact(/^tokens seen/i), tasks: [], days: [], rest: [],
  };
  for (const l of c.lists ?? []) for (const line of l.items) {
    const m = LINE.exec(line);
    if (!m) { out.rest.push(line); continue; }
    const amount = m[3] ?? m[4], runs = num(m[2] ?? m[5]);
    const unknown = m[6] ? num(m[6]) : amount === undefined ? runs : 0;
    const row = { key: m[1], usd: num(amount), runs, ...(unknown ? { unknown } : {}), ...(amount === undefined ? { noCost: true } : {}) };
    if (/^\d{4}-\d\d-\d\d$/.test(m[1])) out.days.push({ ...row, label: m[1] });
    else out.tasks.push({ ...row, label: TASKS[m[1]]?.[0] ?? m[1].replace(/-/g, ' '), what: TASKS[m[1]]?.[1] });
  }
  out.tasks.sort((a, b) => b.usd - a.usd);
  return out;
}
export const usd = (n: number): string => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** `5.87 million`, `12,300`. */
export const big = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} million` : n.toLocaleString('en-US'));
