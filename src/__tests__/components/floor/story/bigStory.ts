/**
 * An invented story of any size for the Story map's tests: the same story for the same size. 240 is the size the owner
 * expects, 800 the size the map must still hold. Every state, a loop, a need that comes later and quests with a fact missing
 * are in it from 60 quests on.
 */
import type { FloorStory, StoryQuest } from '@/lib/floor/model/story';
import type { CoverageState } from '@/lib/floor/states';

const ACTS = ['Prologue', 'Clock-Out', 'Act 1', 'Act 2', 'Act 3', 'Act 4', 'Finale'];
const PLACES = ['Harbour', 'Old Town', 'Foundry Row', 'The Heights', 'Railyard', 'Canal Side', 'Night Market', 'Airfield'];
const WHO = ['Marta', 'Oskar', 'Nadia', 'Pavel', 'Greta', 'Tomas', 'Lena', 'Viktor', 'Ida', 'Bruno', 'Wanda', 'Emil', 'Rosa', 'Karel', 'Dora', 'Felix'];
const VERB = ['Find', 'Hide', 'Return', 'Follow', 'Repair', 'Guard', 'Deliver', 'Wake', 'Steal', 'Trade', 'Burn', 'Rescue'];
const NOUN = ['the brass key', 'the last ledger', 'a quiet witness', 'the night train', 'the empty crate', 'the red coat', 'a stolen badge', 'the signal lamp', 'the river gate', 'a sealed letter', 'the silent alarm'];
const STATES: readonly CoverageState[] = ['done', 'reported', 'partial', 'missing', 'unknown'];

function random(seed: number): () => number {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function bigStory(size: number, gameId = 'smoke-run'): FloorStory {
  const next = random(20261224 + size), pick = <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)];
  const quests: StoryQuest[] = [], lines: FloorStory['lines'] = [];
  const add = (q: Pick<StoryQuest, 'id' | 'title' | 'kind' | 'act' | 'place' | 'line' | 'needs' | 'state'>) => {
    quests.push({ after: [], source: 'invented for a test', page: { room: 'quests', kind: 'record', key: q.id }, tell: { room: 'quests', id: q.id, name: q.title }, steps: [`${pick(VERB)} ${pick(NOUN)}`, `${pick(VERB)} ${pick(NOUN)}`], ...q });
    return quests[quests.length - 1];
  };
  for (let i = 0; i < Math.min(size, 13); i++) add({ id: `main-${i}`, title: `Scene ${i + 1}: ${pick(VERB)} ${pick(NOUN)}`, kind: 'main', act: `a${Math.min(6, Math.floor(i / 2))}`, place: null, line: null, needs: i ? [`main-${i - 1}`] : [], state: pick(STATES) });
  for (let k = 0; quests.length < size; k++) {
    const place = `p${(k * 3) % PLACES.length}`, line = `l${k}`, start = Math.floor(next() * 5), len = Math.min(size - quests.length, 4 + Math.floor(next() * 9));
    lines.push({ id: line, name: `${WHO[k % WHO.length]}${k >= WHO.length ? ` ${Math.floor(k / WHO.length) + 1}` : ''}`, place });
    let last: StoryQuest | undefined;
    for (let i = 0; i < len; i++) {
      const act = Math.min(6, start + Math.floor((i * 3) / len)), needs = [last && next() < 0.8 ? last.id : `main-${Math.min(12, act * 2)}`];
      const other = next() < 0.16 ? quests.find((q) => q.kind === 'quest' && q.line !== line && Number(q.act?.slice(1)) <= act && !needs.includes(q.id)) : undefined;
      last = add({ id: `q${k}-${i}`, title: `${pick(VERB)} ${pick(NOUN)} ${k}.${i + 1}`, kind: 'quest', act: `a${act}`, place, line, needs: other ? [...needs, other.id] : needs, state: pick(STATES) });
    }
  }
  const problems: FloorStory['problems'] = [];
  if (size >= 60) {
    const side = quests.filter((q) => q.kind === 'quest'), early = side.find((q) => q.act === 'a1') ?? side[0], late = side.find((q) => q.act === 'a5' && q.line !== early.line) ?? side[side.length - 1];
    early.needs = [late.id];
    const say = `It needs \u201C${late.title}\u201D, which comes later.`;
    early.stuck = { kind: 'cause', say };
    problems.push({ id: `needs-later:${early.id}`, kind: 'needs-later', say: `\u201C${early.title}\u201D needs \u201C${late.title}\u201D, which comes later.`, quests: [early.id, late.id] });
    for (const q of side) if (q.needs.includes(early.id)) q.stuck = { kind: 'after', say: `\u201C${early.title}\u201D before it can not be reached.` };
    side[7].you = { say: 'Which of two versions do you want?', hall: { kind: 'decision', id: 'two-versions' } };
    side[11].choice = true;
    // Choices with every verdict, more than the six a pane shows first, and one of long names.
    side[11].choices = [
      { ask: 'Do you take the money?', verdict: 'later', on: [side[12].id, side[13].id], more: 3, answers: [{ say: 'Take it', to: [side[12].id], parts: ['A quiet shrug'] }, { say: 'Leave it', to: [side[13].id] }] },
      { ask: 'Who do you tell?', verdict: 'ending', answers: [{ say: 'Nobody', opens: ['Going home'] }, { say: 'The harbour master', closes: ['Going home'] }] },
      { ask: 'Which road?', verdict: 'nothing', answers: [{ say: 'By the quay' }, { say: 'By the hill' }] },
      { ask: 'Do you wait?', unsaid: true, answers: [{ say: 'Wait' }, { say: 'Go now' }] },
      ...[1, 2, 3].map((n) => ({ ask: `A small question ${n}`, verdict: 'nothing' as const, here: true, answers: [{ say: 'Yes' }, { say: 'No' }] })),
    ];
    Object.assign(side[20], { act: null }); Object.assign(side[21], { place: null, line: null });
  }
  const endings: FloorStory['endings'] = size >= 60
    ? ['Going home', 'The long night', 'A quiet year', 'The last boat', 'Ashes', 'Nobody knows', 'The open gate'].map((name, i) => ({ id: `ending-${i + 1}`, name, from: i === 5 ? [] : [quests[quests.length - 1 - i].id], ...(i === 5 ? { unreached: true } : {}) }))
    : undefined;
  const lacks = (f: (q: StoryQuest) => boolean) => quests.filter(f).length;
  return {
    gameId, acts: ACTS.map((title, i) => ({ id: `a${i}`, title })), places: PLACES.map((name, i) => ({ id: `p${i}`, name })).filter((p) => lines.some((l) => l.place === p.id)), lines, quests, problems, ...(endings ? { endings } : {}),
    notRecorded: { act: lacks((q) => q.act === null), place: lacks((q) => q.kind === 'quest' && q.place === null), line: lacks((q) => q.kind === 'quest' && q.line === null), needs: 0, order: 0 },
    sources: ['An invented story'], notes: [],
  };
}
