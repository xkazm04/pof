/** The studio's model spend as figures: the read model's lines ("judge-content: 2582 runs, 745.21 USD") parsed. Pure. */
import type { FloorL1 } from '@/lib/floor/types';

export interface SpendRow { key: string; label: string; what?: string; usd: number; runs: number }
export interface SpendModel { usd?: number; runs?: number; tokens?: number; tasks: SpendRow[]; days: SpendRow[]; rest: string[] }

const TASKS: Readonly<Record<string, [string, string]>> = {
  'judge-content': ['Judging content', 'A model grades generated items, quests and text'],
  'judge-visual': ['Judging pictures', 'A model looks at renders and screenshots'],
  'thought-part': ['Working on your thoughts', 'One part of a thought you handed over'],
  'studio-turn': ['Decision Studio', 'Making the options you choose from'],
};
const LINE = /^(.+?): (?:([\d.,]+) runs?, ([\d.,]+) USD|([\d.,]+) USD, ([\d.,]+) runs?)$/;
const num = (t: string | undefined): number => Number((t ?? '0').replace(/,/g, ''));

export function spendModel(c: FloorL1): SpendModel {
  const fact = (re: RegExp) => { const v = c.facts?.find((f) => re.test(f.label))?.value; return typeof v === 'number' ? v : undefined; };
  const out: SpendModel = { usd: fact(/spend/i), runs: fact(/runs/i), tokens: fact(/tokens/i), tasks: [], days: [], rest: [] };
  for (const l of c.lists ?? []) for (const line of l.items) {
    const m = LINE.exec(line);
    if (!m) { out.rest.push(line); continue; }
    const row = { key: m[1], usd: num(m[3] ?? m[4]), runs: num(m[2] ?? m[5]) };
    if (/^\d{4}-\d\d-\d\d$/.test(m[1])) out.days.push({ ...row, label: m[1] });
    else out.tasks.push({ ...row, label: TASKS[m[1]]?.[0] ?? m[1].replace(/-/g, ' '), what: TASKS[m[1]]?.[1] });
  }
  out.tasks.sort((a, b) => b.usd - a.usd);
  return out;
}
export const usd = (n: number): string => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** `5.87 million`, `12,300`. */
export const big = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} million` : n.toLocaleString('en-US'));
