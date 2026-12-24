/**
 * A room of a list the game keeps itself, at the Detail zoom: how far each step is, the records by name, their
 * pictures, and what is lost. In that order, as space allows; what does not fit is counted. What is lost has its space
 * kept first, so it is never the thing that drops off.
 */
import type { OwnContents } from '@/lib/floor/model/l0';
import { fmt, type RoomSummary } from './summary';
import { wholeSentences, wrap, type Measure } from './text';
import { NOTE_FACE } from './planFit';
import { BOLD, DETAIL, WORDS, headed, picsSection, rowsSection, type RawRow, type Section, type StepRow } from './detailRows';

type Step = OwnContents['steps'][number];
const WORD = { done: 'Done', reported: 'Reported done', partial: 'Partial', missing: 'Missing', na: 'Not needed', unreadable: 'Can not be read' } as const;
const many = (n: number, one: string) => `${fmt(n)} ${n === 1 ? one : `${one}s`}`;

/** What one step says, long to short. "Of" counts only the records it applies to. */
export function stepWords(s: Step, total: number): string[] {
  const applies = total - s.na, said = s.done + s.reported + s.partial + s.missing;
  if (applies <= 0) return ['not needed'];
  if (!said) return ['nobody has reported', 'not reported'];
  const lead = `${fmt(s.done)} of ${fmt(applies)} done`, rest = applies - said;
  const all = [s.reported ? `${fmt(s.reported)} reported done` : '', s.partial ? `${fmt(s.partial)} partial` : '', s.missing ? `${fmt(s.missing)} missing` : '', rest > 0 ? `${fmt(rest)} not reported` : ''].filter(Boolean);
  return [[lead, ...all].join(' \u00B7 '), ...(all.length > 1 ? [[lead, all[0]].join(' \u00B7 ')] : []), lead];
}

function stepsSection(c: OwnContents, w: number, h: number, m: Measure): { section: Section; used: number } | null {
  const aside = many(c.total, 'record'), head = headed('Steps', aside, w, m) ? DETAIL.head : 0;
  const rows: StepRow[] = [];
  let left = h - head;
  for (const [i, s] of c.steps.entries()) {
    const words = stepWords(s, c.total);
    const beside = words.find((x) => wrap(s.label, NOTE_FACE, w - m(x, BOLD) - 12, 1, m));
    const lines = beside ? [s.label] : wrap(s.label, NOTE_FACE, w, 2, m);
    const under = beside ?? words.find((x) => m(x, BOLD) <= w);
    if (!lines || !under) continue;
    const high = lines.length * DETAIL.line + (beside ? 0 : DETAIL.line) + 9;
    // A line is kept for the count of the steps that do not fit.
    if (high > left - (i < c.steps.length - 1 ? 18 : 0)) break;
    left -= high;
    const rest = c.total - s.na - s.done - s.reported - s.partial - s.missing;
    rows.push({ lines, words: under, below: !beside, parts: [{ k: 'done', n: s.done }, { k: 'reported', n: s.reported }, { k: 'progress', n: s.partial }, { k: 'todo', n: s.missing }, { k: 'unknown', n: Math.max(0, rest) }] });
  }
  if (!rows.length) return null;
  const more = rows.length < c.steps.length ? `and ${many(c.steps.length - rows.length, 'more step')}` : '';
  return { section: { kind: 'steps', title: head ? 'Steps' : '', aside: head ? aside : '', rows, more }, used: h - left + (more ? 18 : 0) };
}

const high = (x: Section): number => (x.kind === 'rows' ? (x.title ? DETAIL.head : 0) + Math.max(...x.columns.map((col) => col.reduce((n, r) => n + DETAIL.row + (r.lines.length - 1) * DETAIL.line, 0))) + (x.more ? 20 : 0) : 0);

function recordsSection(c: OwnContents, w: number, h: number, m: Measure): Section | null {
  const graded = c.records.some((r) => r.state);
  const rows = c.records.map((r): RawRow => {
    const v = !graded ? '' : r.state ? `${r.state === 'done' ? '\u2713 ' : ''}${WORD[r.state]}` : 'Not graded';
    return { k: r.name, v, short: r.state ? WORD[r.state] : v, tone: r.state === 'done' ? 'p' : r.state === 'unreadable' ? 'b' : '' };
  });
  const long = !graded ? `${fmt(c.total)}, nobody has graded them` : fmt(c.total);
  const aside = headed('Records', long, w, m) ? long : !graded ? `${fmt(c.total)}, not graded` : fmt(c.total);
  return rowsSection('Records', aside, rows, w, h, m, c.total);
}

export function contentsSections(s: RoomSummary, c: OwnContents, w: number, h: number, m: Measure): Section[] {
  const words = (t: string, px: number): { section: Section; used: number } | null => {
    const lines = wholeSentences(t, WORDS, w, px, m);
    return lines.length ? { section: { kind: 'words', paras: [lines] }, used: lines.length * 18 } : null;
  };
  const lost = s.area.damage ? words(s.area.damage, Math.max(1, Math.min(3, Math.floor((h - 10) / 18)))) : null;
  if (!c.total) { const empty = words('Nothing is in this list yet.', 2); return [empty, lost].flatMap((x) => (x ? [x.section] : [])); }
  const out: Section[] = [], pictures = s.images.length ? s.images : s.kept ?? [];
  let left = h - (lost ? lost.used + 10 : 0);
  // Steps take at most about half, so the records are still named.
  const steps = c.steps.length ? stepsSection(c, w, c.records.length ? Math.min(left, Math.max(84, left * 0.55)) : left, m) : null;
  if (steps) { out.push(steps.section); left -= steps.used + 10; }
  // A row of pictures is kept for them where there is height for both.
  const keep = pictures.length && left >= 190 ? 96 : 0;
  const records = recordsSection(c, w, left - keep, m);
  if (records) { out.push(records); left -= high(records) + 10; }
  const title = !s.images.length ? 'Pictures kept by Poof' : 'The game\u2019s own pictures';
  const aside = c.pictured > pictures.length ? `${pictures.length} of ${fmt(c.pictured)}` : String(pictures.length);
  const pics = pictures.length ? picsSection(pictures, title, aside, w, Math.min(left, 260), m) : null;
  if (pics) out.push(pics);
  if (lost) out.push(lost.section);
  return out;
}
