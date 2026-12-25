/**
 * What the Hall's tile says, by measured fit: first what waits for the owner (how many things, the first one by name),
 * then the pending decisions and the working agents in one line each. A number nobody has read yet is said so, never 0.
 */
import { firstFit, wrap, type Face, type Measure } from './text';
import type { Problem } from './blockers';
import type { HallRead } from '../shell/needsYou';
import type { HallWaiting } from './types';
import type { FloorL0 } from '@/lib/floor/types';

export type HallFig = 'waiting' | 'decisions' | 'agents';
export interface HallTop { num: string; numPx: number; label: string[]; px: number; first: string[]; firstPx: number }
export interface HallRow { id: 'decisions' | 'agents'; num: string; label: string; small: string; demo: boolean }
export interface HallSpec { aside: string; asideNote?: string; top: HallTop; rows: HallRow[]; rowH: number; rowPx: number; numW: number; tight: boolean; /** The whole building on a phone: only what waits, as a number. */ tiny: boolean }

/** Below `tight` the first thing's name takes the whole width under its count, and the two rows share one line. */
export const HALL = { pad: 11, gap: 8, eye: 14, tight: 176, inset: 8, head: 26, tiny: 120 } as const;

/** What stands where nothing is queued and story holes still wait: longest first. The count stays the queue's. */
function holeWords(n: number): Omit<WaitingWords, 'n' | 'item'> {
  const holes = `${n} story ${n === 1 ? 'hole' : 'holes'}`;
  return { label: ['in your queue', 'queued'], first: `${holes} ${n === 1 ? 'needs' : 'need'} you`, shorter: [holes, `${n} ${n === 1 ? 'hole' : 'holes'}`] };
}

const LORE_WORDS = { label: ['in your queue', 'queued'], first: 'The lore could not be read', shorter: ['Lore not read'] };

/** `shorter`: other wordings of `first`, for a tile too small for it. */
export interface WaitingWords { n: number | null; label: string[]; first: string; shorter?: string[]; item: HallWaiting['top'] }

/** The queue when it is read; until then the recorded problems only the owner can move, under their own name. */
export function waitingWords(w: HallWaiting | undefined, asks: readonly Problem[], read?: HallRead): WaitingWords {
  if (w && !w.count && w.holes) return { n: 0, item: undefined, ...holeWords(w.holes) };
  if (w && !w.count && w.loreUnread) return { n: 0, item: undefined, ...LORE_WORDS };
  if (w) return { n: w.count, label: [w.count === 1 ? 'waits for you' : 'wait for you', 'for you'], first: w.top?.name ?? (w.count ? '' : 'Nothing needs you now'), item: w.top };
  if (asks.length) return { n: asks.length, label: [asks.length === 1 ? 'problem waits for you' : 'problems wait for you', 'for you'], first: asks[0].name, item: { kind: 'operation', id: asks[0].id, name: asks[0].name } };
  if (read === 'reading') return { n: null, label: ['Counting what waits', 'Counting\u2026'], first: '', item: undefined };
  if (read === 'unread') return { n: null, label: ['The Hall could not be read', 'Hall not read'], first: 'What waits for you is not known', item: undefined };
  return { n: null, label: ['What waits for you', 'For you'], first: 'Not counted yet', item: undefined };
}

const clock = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** When Poof last checked, long to short; without a check of its own (sample data), when the model was read. */
function readAt(asOf: string, checked: number | undefined): string[] {
  const d = new Date(checked ?? asOf);
  if (Number.isNaN(d.getTime())) return [asOf];
  const verb = checked === undefined ? 'read' : 'checked';
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return [`${verb} ${day}, ${clock(d)}`, `${verb} ${clock(d)}`, clock(d)];
}

/** An unchanged answer keeps the model's own time: the two together say how long nothing has changed. */
function checkedNote(asOf: string, checked: number | undefined): string | undefined {
  const d = new Date(asOf);
  if (checked === undefined || Number.isNaN(d.getTime()) || checked - d.getTime() < 60_000) return undefined;
  return `Poof checked at ${clock(new Date(checked))} and found nothing new since ${clock(d)}`;
}

/** The wording stands in full: nothing was cut off or left out. */
const whole = (top: HallTop) => !!top.first.length && !top.first[top.first.length - 1].endsWith('\u2026');

/** The first thing's name, ended early with an ellipsis rather than left out. */
function shortened(text: string, face: Face, max: number, lines: number, m: Measure): string[] {
  if (lines < 1 || !text) return [];
  const words = text.split(/\s+/);
  for (let n = Math.min(words.length, 40); n > 0; n--) {
    const l = wrap(n < words.length ? `${words.slice(0, n).join(' ')}\u2026` : text, face, max, lines, m);
    if (l) return l;
  }
  for (let n = Math.min(words[0].length - 1, 40); n > 2; n--) { const l = wrap(`${words[0].slice(0, n)}\u2026`, face, max, 1, m); if (l) return l; }
  return [];
}

function fitTop(n: string, words: readonly string[], first: string, w: number, h: number, m: Measure): HallTop {
  const num = (px: number): Face => ({ fam: 'display', px, w: 400, ls: 0.01 });
  // The largest number that still leaves the first thing its name; a bigger number never costs a word.
  let bare: HallTop | null = null;
  for (const numPx of [...(h > 300 ? [210, 170] : []), 120, 96, 76, 60, 48, 40, 34, 28]) {
    const max = w - 26 - (n ? m(n, num(numPx)) : 28) - 12;
    if (numPx > h - 14 || max < 60) continue;
    for (const px of h > 300 ? [36, 30, 24, 20] : h > 170 ? [22, 20, 17, 15, 14] : h > 96 ? [17, 15, 14, 13] : [14, 13]) for (const label of words) {
      const l = wrap(label, { fam: 'ui', px, w: 650 }, max, 1, m);
      if (!l) continue;
      const left = h - 10 - px * 1.2;
      for (const firstPx of h > 300 ? [24, 20, 17, 15] : h > 170 ? [15, 14, 13, 12] : [13, 12]) {
        const f = first ? wrap(first, { fam: 'ui', px: firstPx, w: 400 }, max, Math.min(4, Math.floor(left / (firstPx + 4))), m) : [];
        if (f) return { num: n, numPx, label: l, px, first: f, firstPx };
      }
      const cut = shortened(first, { fam: 'ui', px: 12, w: 400 }, max, Math.min(4, Math.floor(left / 16)), m);
      if (!bare || cut.join('').length > bare.first.join('').length) bare = { num: n, numPx, label: l, px, first: cut, firstPx: 12 };
    }
  }
  return bare ?? { num: n, numPx: 28, label: [words[words.length - 1]], px: 12, first: [], firstPx: 12 };
}

function fitTight(n: string, words: readonly string[], first: string, w: number, h: number, m: Measure): HallTop {
  const numPx = 24, inner = w - 2 * HALL.inset - 2, left = inner - (n ? m(n, { fam: 'display', px: numPx, w: 400, ls: 0.01 }) : 28) - 9, at = (x: string) => [14, 13, 12].find((px) => m(x, { fam: 'ui', px, w: 650 }) <= left - 1);
  const label = words.find((x) => at(x)) ?? words[words.length - 1];
  const face: Face = { fam: 'ui', px: 12, w: 400 }, lines = Math.max(0, Math.floor((h - HALL.head - 6) / 15));
  return { num: n, numPx, label: [label], px: at(label) ?? 12, first: wrap(first, face, inner, lines, m) ?? shortened(first, face, inner, lines, m), firstPx: 12 };
}

/** The first wording that stands in full; else the shortest, cut where it has to be. */
function fitWords(fit: typeof fitTop, words: WaitingWords, w: number, h: number, m: Measure): HallTop {
  const num = words.n === null ? '' : String(words.n);
  let top = fit(num, words.label, words.first, w, h, m);
  for (const shorter of words.shorter ?? []) {
    if (whole(top)) break;
    top = fit(num, words.label, shorter, w, h, m);
  }
  return top;
}

export interface HallInput {
  W: number; H: number; hall: FloorL0['hall']; asOf: string; demo: boolean;
  waiting: HallWaiting | undefined; asks: readonly Problem[]; held: number; m: Measure;
  /** Where the count stands, and when it was last checked. */
  read?: HallRead; checked?: number;
}

export function hallSpec({ W, H, hall, asOf, demo, waiting, asks, held, m, read, checked }: HallInput): HallSpec {
  const w = W - 2 * HALL.pad, body = H - 2 * HALL.pad - HALL.eye - HALL.gap, pd = hall.pendingDecisions, wa = hall.workingAgents;
  const agents = demo && wa.demo ? wa.demo.agents.length : null, n = agents ?? wa.value;
  const tight = H < HALL.tight;
  const rowH = tight ? 20 : Math.round(Math.max(20, Math.min(40, body * 0.155))), rowPx = rowH >= 34 ? 17 : rowH >= 28 ? 15 : rowH >= 23 ? 13 : 12;
  const face: Face = { fam: 'ui', px: rowPx, w: 600 }, small: Face = { fam: 'ui', px: 12, w: 400 }, num: Face = { fam: 'display', px: rowPx + 5, w: 400, ls: 0.01 };
  const nums = [pd.state === 'measured' ? String(pd.value) : '?', String(n)], numW = Math.ceil(Math.max(18, ...nums.map((x) => m(x, num)))) + 2;
  const max = tight ? w / 2 - numW - 8 : w - numW - 8;
  const row = (id: HallRow['id'], v: string, labels: readonly string[], smalls: readonly string[], tag: number): HallRow => {
    const pick = (list: readonly string[], used: number) => firstFit(list, small, max - used - 12, 1, m)?.[0] ?? '';
    // The longest label beside which its small words still stand; else the longest label alone.
    if (!tight) for (const label of labels) { const lw = m(label, face) + tag, s = lw <= max ? pick(smalls, lw) : ''; if (s) return { id, num: v, label, small: s, demo: tag > 0 }; }
    return { id, num: v, label: labels.find((l) => m(l, face) + tag <= max) ?? labels[labels.length - 1], small: '', demo: tag > 0 };
  };
  const rows = [
    pd.state === 'measured'
      ? row('decisions', nums[0], [pd.value === 1 ? 'pending decision' : 'pending decisions', 'decisions'], pd.of !== undefined ? [`of ${pd.of}`] : [], 0)
      : row('decisions', nums[0], ['No decisions recorded', 'Decisions'], ['not the same as none', 'not known'], 0),
    row('agents', nums[1], [n === 1 ? 'agent working' : 'agents working', n === 1 ? 'agent' : 'agents'], agents !== null ? ['invented, not live'] : wa.value === 0 ? ['all idle'] : [], agents !== null ? 46 : 0),
  ];
  const words = waitingWords(waiting, asks, read), topH = body - (tight ? 1 : 2) * rowH - HALL.gap;
  const eye = m('The hall', { fam: 'label', px: 12, w: 700, ls: 0.12, caps: true }), room = w - eye - 18, line: Face = { fam: 'ui', px: 12, w: 600 };
  const heldText = held ? firstFit([`An agent holds ${held}`, `\u2192 ${held} held`, `\u2192 ${held}`], line, room, 1, m)?.[0] ?? '' : '';
  // With recorded asks standing in for the count, the corner says where the count itself stands.
  const state = !waiting && asks.length && read ? firstFit(read === 'reading' ? ['counting\u2026'] : ['Hall not read', 'not read'], line, room, 1, m)?.[0] ?? '' : '';
  const time = state || heldText ? '' : readAt(asOf, checked).find((t) => m(t, line) <= room) ?? '';
  return {
    aside: state || heldText || time, asideNote: heldText && !state ? 'Recorded problems an agent holds that no room shows' : time ? checkedNote(asOf, checked) : undefined,
    top: fitWords(tight ? fitTight : fitTop, words, w, topH, m), rows, rowH, rowPx, numW, tight, tiny: W < HALL.tiny,
  };
}
