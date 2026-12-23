/** What a group's card shows at the Overview, by measured fit: the name and the area count always, then what fits. */
import { type Face, type Measure } from './text';
import { AREA_STATE, AREA_STATES, type AreaState } from '@/lib/floor/states';
import { tally, type RoomSummary, type StepRung } from './summary';
import { nameOptions } from './words';
import type { RoomFlags } from './types';

export interface GroupFacts {
  areas: number; proposed: number; counted: number;
  /** The areas with no count, by name. */
  uncounted: string[];
  needs: number; held: number; pics: number;
  census: { state: AreaState; n: number }[];
  steps: StepRung[]; proven: number; blocked: number; blockedRooms: number;
}
export function groupFacts(rooms: readonly { id: string; s: RoomSummary }[], flags: ReadonlyMap<string, RoomFlags>): GroupFacts {
  const n = (k: AreaState) => rooms.filter((r) => r.s.state === k).length;
  const steps = rooms.flatMap((r) => r.s.steps ?? []), t = tally(steps);
  return {
    areas: rooms.length - n('proposed'), proposed: n('proposed'), counted: n('measured') + n('partial'), uncounted: rooms.filter((r) => !['measured', 'partial', 'proposed'].includes(r.s.state)).map((r) => r.s.label),
    needs: rooms.filter((r) => flags.get(r.id)?.needs).length, held: rooms.filter((r) => flags.get(r.id)?.held).length,
    pics: rooms.reduce((x, r) => x + r.s.images.length, 0),
    census: AREA_STATES.map((state) => ({ state, n: n(state) })).filter((x) => x.n > 0),
    steps, proven: t.proven, blocked: t.blocked, blockedRooms: rooms.filter((r) => r.s.blocked > 0).length,
  };
}

export interface GroupSpec {
  row: boolean; pic: number; name: number;
  sum: string; /** The areas with no count, on their own line when the summary could not name them. */ uncounted: string; needs: string; held: string; census: boolean; bar: boolean; barWords: string; width: number;
  /** A tile too small for the card (the whole building on a phone): the name, or its first letter, close to the edges. */
  tiny?: 'name' | 'letter';
}
const TINY = { w: 110, h: 60 } as const;
const TEXT: Face = { fam: 'ui', px: 13, w: 500 }, SMALL: Face = { fam: 'ui', px: 12, w: 600 };

export function groupSpec(label: string, f: GroupFacts, cw: number, ch: number, m: Measure): GroupSpec {
  const W = cw - 28, H = ch - 20;
  const row = cw >= ch * 1.15 && (cw >= 220 || ch < 150);
  const count = `${f.areas} ${f.areas === 1 ? 'area' : 'areas'}`;
  const more = f.proposed ? ` \u00B7 ${f.proposed} proposed` : '', not = f.uncounted.map((x) => nameOptions(x)[1] ?? x);
  const sums = [
    ...(f.counted === f.areas ? [`${count} \u00B7 all counted${more}`] : [...(f.uncounted.length <= 3 ? [`${count} \u00B7 not counted: ${f.uncounted.join(', ')}${more}`, `${count} \u00B7 no count: ${not.join(', ')}`, `${f.areas}, no count: ${not.join(', ')}`] : []), `${count} \u00B7 ${f.counted ? `${f.counted} counted` : 'none counted yet'}${more}`]),
    ...(f.counted && f.counted < f.areas ? [`${f.counted} of ${f.areas} counted`] : []),
    count,
  ];
  const names = f.uncounted.length > 0 && f.uncounted.length <= 3;
  const says = (x: string) => /count: |counted: /.test(x);
  const first = Math.round(row ? Math.min(H, W * 0.36, 190) : Math.min(H * 0.42, W * 0.75, 180));
  // Areas with no count are worth more than the picture and the size of the name: first name them (2), then at least say
  // how many are counted (1), then settle for the number of areas (0).
  for (const insist of f.uncounted.length ? (names ? [2, 1, 0] : [1, 0]) : [0]) for (let pic = first; ; pic = pic > 44 ? Math.max(40, Math.round(pic * 0.8)) : 0) {
    const max = row ? W - (pic ? pic + 18 : 0) : W, high = row ? H : H - (pic ? pic + 10 : 0);
    const sum = sums.find((x) => m(x, TEXT) <= max - 1);
    const naming = names && sum && !says(sum) ? [`No count: ${f.uncounted.join(', ')}`, `No count: ${not.join(', ')}`].find((x) => m(x, SMALL) <= max - 1) ?? '' : '';
    const line = insist === 2 && naming ? 18 : 0;
    let name = 0;
    for (const px of [44, 40, 36, 32, 28, 24, 20]) if (m(label.toUpperCase(), { fam: 'display', px, w: 400, ls: 0.015 }) <= max - 2 && px * 1.05 + 22 + line <= high) { name = px; break; }
    if (name && sum && (insist === 0 || (insist === 1 ? sum !== count : naming || says(sum)))) {
      let left = high - name * 1.05 - 22;
      const take = (h: number, ok = true) => { if (!ok || left < h) return false; left -= h; return true; };
      const uncounted = take(18, !!naming) ? naming : '';
      const fits = (options: readonly string[]) => options.find((x) => m(x, SMALL) <= max - 26) ?? '';
      const needs = f.needs ? fits([`${f.needs} ${f.needs === 1 ? 'room needs' : 'rooms need'} you`, 'Needs you']) : '';
      const showNeeds = !!needs && take(28);
      // What did not pass is the last thing a narrow card drops.
      const bad = f.blocked ? `${f.blocked} not passed` : '', done = `${f.proven} of ${f.steps.length}`;
      const words = !f.steps.length ? [] : bad ? [`${done} steps done \u00B7 ${bad}`, `${done} done \u00B7 ${bad}`, bad] : [`${done} steps done`, `${done} done`];
      const barWords = words.find((x) => m(x, SMALL) <= max - 1) ?? '';
      const bar = take(32, !!barWords);
      const census = take(28, f.census.reduce((x, c) => x + 44 + m(String(c.n), SMALL) + 6, -6) <= max && (f.census.length > 1 || !bar));
      const heldText = f.held ? fits([`An agent holds a problem in ${f.held} ${f.held === 1 ? 'room' : 'rooms'}`, `Agent holds ${f.held}`]) : '';
      return { row, pic, name, sum, uncounted, needs: showNeeds ? needs : '', bar, barWords, census, held: take(20, !!heldText) ? heldText : '', width: Math.floor(Math.min(max, 280)) };
    }
    if (pic <= 0) break;
  }
  if (cw < TINY.w || ch < TINY.h) {
    const w = cw - 8, h = ch - 6, size = (t: string) => [20, 18, 16, 14, 12].find((px) => m(t, { fam: 'display', px, w: 400, ls: 0.015 }) <= w && px * 1.05 <= h);
    const px = size(label.toUpperCase());
    const sum = px && m(count, TEXT) <= w && px * 1.05 + 20 <= h ? count : '';
    return { row, pic: 0, name: px ?? size(label.charAt(0)) ?? 12, sum, uncounted: '', needs: '', held: '', census: false, bar: false, barWords: '', width: Math.floor(w), tiny: px ? 'name' : 'letter' };
  }
  return { row, pic: 0, name: 20, sum: count, uncounted: '', needs: '', held: '', census: false, bar: false, barWords: '', width: Math.floor(W) };
}

export const groupAria = (long: string, f: GroupFacts): string => [
  `${long} group, ${f.areas} ${f.areas === 1 ? 'area' : 'areas'}, ${f.counted} counted`,
  ...(f.uncounted.length ? [`No count: ${f.uncounted.join(', ')}`] : []),
  f.census.map((c) => `${c.n} ${(AREA_STATE[c.state].short ?? AREA_STATE[c.state].word).toLowerCase()}`).join(', '),
  ...(f.steps.length ? [`${f.proven} of ${f.steps.length} steps done, ${f.blocked} not passed in ${f.blockedRooms} ${f.blockedRooms === 1 ? 'room' : 'rooms'}`] : []),
  ...(f.needs ? [`${f.needs} ${f.needs === 1 ? 'room needs' : 'rooms need'} you`] : []),
].join('. ') + '.';
