/**
 * The Hall's docket (prototype `docket.js`, ported as a pure function): one entry per real record of `FloorHall`
 * (a decision with its Studio rounds, a character's casting, an operation), with the words the queue shows and the
 * evidence each matter needs attached. No game id, record id or copy is hard-coded (Q0 S10): a conflict finds its two
 * answers from the data (the problem's decision, and the decision whose history names the problem).
 */
import type { FloorHall, FloorL0, HallDecision, HallExploration, HallOperation, HallVoice } from '@/lib/floor/types';
import { DECISION_STATE, OPERATION_KIND, type DecisionState } from '@/lib/floor/states';
import type { HallKind } from '@/lib/floor/url';
import { voiceHref } from '@/components/voice/voiceAddress';
import { aboutRecords } from '@/lib/dispatch/recordOpen';
import { arr, at, atArr, atNum, atStr, bool, num, obj, str } from './json';
import { cap, count, norm } from './format';
import { symbolFor } from '../plan/symbols';

export type EntryKind = 'decision' | 'voice' | 'op';

export interface Media {
  path: string; kind: string; width?: number; height?: number; seconds?: number; originalSeconds?: number;
  trimmed?: boolean; poster?: string; posterCaveat?: string;
}
export interface Variant {
  id: string; label: string; ref: string; round: number; kind: string; summary: string; body?: string;
  recommended: boolean; verdict: 'keep' | 'drop' | 'none'; picked: boolean; ownerNote?: string; maker?: string;
  media: Media[]; cover?: Media; clip?: Media; spike: boolean;
  /** The page of a playable option. `longer`: `body` is its start. `holds` / `unshown`: its files. */
  entry?: string; longer?: boolean; holds?: number; unshown?: number;
  /** Whose game the option is, to ask for the whole of it. */
  gameId: string;
  /** It was picked, and the decision has been answered differently since. */
  pickedEarlier?: boolean;
}
export interface Round { id: string; n: number; direction?: string; by: string; blind: boolean; createdAt: string; variants: Variant[] }
export interface Take {
  id: string; label: string; ref: string; round: number; verdict?: string; note?: string; description?: string;
  audio?: { path: string; seconds?: number; trimmed?: boolean; originalSeconds?: number; variant?: string; peaks?: number[] };
  /** A TEMP stock line (not a candidate, never cast). */
  line?: { lineId: string; beat: string; text: string; quest?: string };
}
export interface VoiceRound { n: number; status: string; id?: string; gameId?: string; writable?: boolean; brief?: string; sampleText?: string; ownerNote?: string; createdAt?: string; takes: Take[] }
/** One side of a conflict: the choice, and the real study that shows it. */
export interface Choice { id: string; label: string; title: string; then?: string; study?: Variant; studyOf?: string; baseId?: string; studyPicks?: number }

export interface Entry {
  id: string; kind: EntryKind; urlKind: HallKind; name: string; sub: string; state: string; bucket: string;
  rank: number; waiting: boolean; area?: string; rooms: string[]; pic?: string; symbol: string; search: string;
  fresh: boolean; visual: boolean; gate: boolean; stale: boolean;
  /** How many unsettled decisions wait for this one, directly or through another. */
  holds?: number;
  decision?: HallDecision; exploration?: HallExploration; rounds: Round[]; variants: Variant[];
  voice?: HallVoice; voiceRounds: VoiceRound[]; temp: Take[];
  /** The owner's standing request for voices, and the game whose doors take this character's writes. */
  voiceAsk?: { direction?: string; askedAt?: string }; voiceStore?: string;
  /** This part on the game's Voice page (`/voice?...&cast=`); absent when the game has none. */
  castIn?: string;
  op?: HallOperation; linkedId?: string; otherId?: string; choices: Choice[];
  /** A thought's variant choices made in the Decision Studio: exploration id -> the newest round's variants. */
  studies?: Record<string, Variant[]>;
  /** What the owner already answered here, in the door's words: a choice the agent has not applied yet, or a failed check. */
  answered?: string;
}

export interface Docket {
  gameId: string; entries: Entry[]; byId: Map<string, Entry>;
  decisions: Entry[]; visuals: Entry[]; voices: Entry[]; ops: Entry[];
  /** Open operations on the agent's move. */
  agentOps: Entry[];
  hasDecisionSource: boolean;
  areaName: (id: string | undefined) => string | undefined;
  roomLabel: (id: string) => string | undefined;
}

/** What the owner reads for a request's state. */
export const requestWord = (state: string | undefined) => (state === 'pending' ? 'With the agent' : state === 'failed' ? 'Declined' : 'Done');

const AREA_ART: Record<string, string> = { vision: 'vision', play: 'controls', look: 'graphics', story: 'story', systems: 'ai', tech: 'tech', ship: 'store', rights: 'codex' };
const DIM_ART: Record<string, string> = {
  art: 'graphics', camera: 'photo', input: 'controls', animation: 'cutscenes', ui: 'hud', feeling: 'vision', cast: 'characters',
  cadence: 'agent', setting: 'districts', combat: 'weapons', dialogue: 'voice', music: 'music', sfx: 'sfx', save: 'saving',
  economy: 'economy', loop: 'quests', performance: 'tech', agents: 'agent', structure: 'story', ai: 'ai', verbs: 'abilities', world: 'districts',
};
const decisionArt = (d: HallDecision) => DIM_ART[d.dimension.split('.')[1] ?? ''] ?? AREA_ART[d.area] ?? 'vision';

function mediaOf(v: unknown): Media[] {
  return arr(v).flatMap((m) => {
    // A served URL (`url`, e.g. the Studio file route) wins over a path under the game's media root.
    const path = atStr(m, 'url') ?? atStr(m, 'path');
    const kind = atStr(m, 'kind');
    if (!path || !kind) return [];
    return [{ path, kind, width: atNum(m, 'width'), height: atNum(m, 'height'), seconds: atNum(m, 'seconds'), originalSeconds: atNum(m, 'originalSeconds'),
      trimmed: bool(at(m, 'trimmed')), poster: atStr(m, 'poster'), posterCaveat: atStr(m, 'posterCaveat') }];
  });
}
const PICTURE = new Set(['image', 'page-poster', 'video-poster']);
export const picturesOf = (v: Variant | undefined) => v?.media.filter((m) => PICTURE.has(m.kind)) ?? [];
export const coverOf = (v: Variant | undefined) => picturesOf(v)[0];
/** A variant shows a picture or a clip (a clip-only variant has no poster: the player shows its first frame). */
export const hasVisual = (v: Variant | undefined) => !!v && (!!v.cover || !!v.clip);
export const clipOf = (v: Variant | undefined) => v?.media.find((m) => m.kind === 'video-clip');

function roundsOf(ex: HallExploration | undefined): Round[] {
  return (ex?.rounds ?? []).map((r) => ({
    id: r.id, n: r.n, direction: r.direction, by: r.by, blind: r.blind, createdAt: r.createdAt,
    variants: r.variants.map((b) => {
      const media = mediaOf(b.media);
      const v: Variant = {
        id: b.id, label: b.label, ref: `R${r.n} · ${b.label}`, round: r.n, kind: b.kind, summary: b.summary ?? b.label, body: b.body,
        recommended: b.recommended, verdict: b.verdict, picked: b.picked && !ex?.superseded, pickedEarlier: b.picked && !!ex?.superseded, ownerNote: b.ownerNote, maker: atStr(b, 'maker'), media, spike: b.kind === 'spike',
        gameId: ex?.decisionId.split(':')[0] ?? '', entry: atStr(b, 'entry'), longer: bool(at(b, 'longer')), holds: atNum(b, 'holds'), unshown: atNum(b, 'unshown'),
      };
      return { ...v, cover: coverOf(v), clip: clipOf(v) };
    }),
  }));
}

function takeOf(c: unknown, round: number, i: number): Take | null {
  const id = atStr(c, 'voiceId');
  if (!id) return null;
  const a = at(c, 'audio');
  const path = atStr(a, 'url') ?? atStr(a, 'path');
  const peaks = atArr(a, 'peaks').map(num).filter((x): x is number => x !== undefined);
  return {
    id, label: atStr(c, 'label') ?? id, ref: `R${round} · ${i + 1}`, round, verdict: atStr(c, 'verdict'), note: atStr(c, 'note'), description: atStr(c, 'description'),
    audio: path ? { path, seconds: atNum(a, 'seconds'), trimmed: bool(at(a, 'trimmed')), originalSeconds: atNum(a, 'originalSeconds'), variant: atStr(a, 'variant'), peaks: peaks.length ? peaks : undefined } : undefined,
  };
}

/**
 * The Studio question a decision is answered through. A decision can have several, oldest first, and only one is ever
 * open: that one takes the pick. A closed one is what the decision was picked from; behind a newer draft it is history.
 */
function explorationFor(hall: FloorHall, d: HallDecision): HallExploration | undefined {
  const mine = hall.explorations.filter((x) => x.decisionId === d.id);
  return mine.find((x) => x.state === 'exploring') ?? (d.proposal && !d.settled ? undefined : mine.at(-1));
}

/**
 * The queue's order of decisions, by the group they are shown in: what takes one press before what has to be written,
 * and what another decision has to settle first at the end.
 */
const DECISION_RANK: Readonly<Record<string, number>> = {
  'New rounds': 2, 'Choose an option': 3, 'Asked now': 3.5, 'Asked to reopen': 4, 'Drafts to confirm': 5, 'Open question': 6, 'Depends on a decision': 7,
};

/** Decision -> how many unsettled decisions can not be settled well before it, directly or through another. */
function heldUp(decisions: readonly HallDecision[]): Map<string, number> {
  const open = new Map(decisions.filter((d) => !d.settled).map((d) => [d.dimension, d]));
  const waits = new Map<string, Set<string>>();
  for (const d of open.values()) {
    const next = [...d.blockedBy];
    for (let k = next.pop(); k; k = next.pop()) {
      const by = waits.get(k) ?? new Set<string>();
      if (k === d.dimension || by.has(d.dimension)) continue;
      waits.set(k, by.add(d.dimension));
      next.push(...(open.get(k)?.blockedBy ?? []));
    }
  }
  return new Map([...waits].map(([k, by]) => [k, by.size]));
}

/** The decision another one names among what it rests on or unblocks: those lists hold subjects, not Hall ids. */
export const decisionOf = (d: Pick<Docket, 'gameId' | 'byId'>, dimension: string): Entry | undefined => d.byId.get(`${d.gameId}:${dimension}`);

interface Ctx { l0: FloorL0 | null }
const roomOf = (c: Ctx, id: string) => c.l0?.areas.find((a) => a.id === id);

function rosterImage(c: Ctx, rowId: string | undefined): string | undefined {
  if (!rowId || !c.l0) return undefined;
  for (const a of c.l0.areas) {
    const r = a.roster?.find((x) => x.id === rowId);
    if (r?.image) return c.l0.images?.[r.image] ?? r.image;
  }
  return undefined;
}

/**
 * A decision with an open question: does the question wait for the agent to put options up, did the agent ask to
 * reopen what the owner had settled, or was it settled elsewhere since the question was asked.
 */
export function questionState(d: HallDecision, ex: HallExploration | undefined) {
  const open = ex?.state === 'exploring';
  const empty = open && !ex.rounds.length;
  const reopen = open && d.settled && (!d.answeredAt || ex.createdAt >= d.answeredAt);
  return { open, empty, reopen };
}

/** Builds the docket. `l0` gives room labels, symbols and roster pictures; without it the links stay plain. */
export function buildDocket(hall: FloorHall, l0: FloorL0 | null): Docket {
  const c: Ctx = { l0 };
  const byId = new Map<string, Entry>();
  const entries: Entry[] = [];
  const areaName = (id: string | undefined) => (id ? hall.areas.find((a) => a.id === id)?.label : undefined);
  const roomLabel = (id: string) => roomOf(c, id)?.label;
  const add = (e: Omit<Entry, 'rooms' | 'search'>, l0Links: string[], raw: unknown): Entry => {
    const rooms = l0Links.filter((k) => !l0 || roomOf(c, k));
    const search = norm([e.name, e.state, e.sub, e.kind, e.area, e.bucket, areaName(e.area), ...rooms.map(roomLabel), JSON.stringify(raw)].join(' '));
    const entry: Entry = { ...e, rooms, search };
    byId.set(entry.id, entry);
    entries.push(entry);
    return entry;
  };
  const base = { visual: false, fresh: false, gate: false, stale: false, rounds: [], variants: [], voiceRounds: [], temp: [], choices: [] };

  const held = heldUp(hall.decisions);
  // Questions the owner left to the agent, which has not answered yet. A click nobody read expires, and the question waits again.
  const left = new Set(hall.operations.filter((o) => o.kind === 'inbox' && o.subKind === 'decide-for-me' && o.status === 'pending').map((o) => atStr(o.links, 'decision')));
  for (const d of hall.decisions) {
    const ex = explorationFor(hall, d);
    const { open: choosing, empty, reopen } = questionState(d, ex);
    const draft = !d.settled && !!d.proposal;
    const aside = ex?.state === 'parked' && !d.settled;
    const fresh = ex?.studioStatus === 'new-round';
    // Asked for and not back yet: the owner can still open it and answer, but it does not wait on them.
    const mine = !choosing && !d.settled && !draft && left.has(d.id);
    const away = mine ? 'With the agent' : !choosing ? undefined : ex?.studioStatus === 'generating' ? 'Council working' : ex?.studioStatus === 'with-agent' ? 'With the agent' : undefined;
    const rounds = roundsOf(ex);
    const variants = rounds.flatMap((r) => r.variants);
    const last = rounds.at(-1);
    const clips = last?.variants.filter((b) => b.clip).length ?? 0;
    const shown = last?.variants.find((b) => b.picked) ?? last?.variants.find((b) => b.verdict === 'keep') ?? last?.variants.find((b) => b.cover);
    const noOptions = empty && !draft && !d.settled;
    const state = fresh ? 'New round' : aside ? 'Set aside' : reopen ? 'Agent asks to reopen' : away ?? (noOptions ? 'No options yet' : d.stateLabel || DECISION_STATE[d.state as DecisionState].word);
    // Marks saved with nothing picked and nothing asked: the question is still the owner's, and says so.
    const marked = choosing && !away && variants.some((b) => b.verdict !== 'none' || b.ownerNote);
    const sub = last
      ? [clips ? count(clips, 'clip') : last.variants.some((b) => b.cover) ? count(last.variants.length, 'option') : count(last.variants.length, 'draft'), `Round ${last.n}`, away, marked ? 'Marks saved, still waits' : undefined].filter(Boolean).join(' · ')
      : `${d.areaLabel} · ${state}`;
    // A question without options waits for the agent, unless a draft waits for the owner; a reopen waits once it has some.
    // Answered, and held by an open problem: nothing here is left to confirm. A problem the owner must decide is its own
    // item. One the agent asks again has an answer too, and waits for another.
    const stopped = d.state === 'blocked' && !draft && !choosing && !!d.answer;
    const waits = empty ? draft : reopen ? !away : !d.settled && !aside && !away && !stopped;
    const waiting = fresh || waits, holds = waiting ? held.get(d.dimension) : undefined;
    const bucket = fresh ? 'New rounds' : aside ? 'Set aside' : reopen && !empty && !away ? 'Asked to reopen' : away || stopped || noOptions || (reopen && empty) ? 'With the agent' : d.settled ? 'Settled' : d.blockedBy.length ? 'Depends on a decision' : choosing && !empty ? 'Choose an option' : d.state === 'asked' ? 'Asked now' : draft ? 'Drafts to confirm' : 'Open question';
    add({
      ...base, id: d.id, kind: 'decision', urlKind: 'decision', name: d.label, sub: holds ? `Holds up ${holds} · ${sub}` : sub, state, area: d.area,
      bucket, rank: DECISION_RANK[bucket] ?? 6, holds, waiting, pic: coverOf(shown)?.path, symbol: decisionArt(d), visual: variants.some(hasVisual), fresh,
      decision: d, exploration: ex, rounds, variants, ...(mine ? { answered: 'You left this to the agent' } : {}),
    }, d.links.l0 ?? [], d);
  }

  const voicePage = Boolean(l0?.workRooms?.includes('voice'));
  for (const v of hall.voice) {
    // The staged model carries `links.l1.rowId`; the live one `l1.id`.
    const rowId = atStr(at(at(v, 'links'), 'l1'), 'rowId') ?? atStr(at(v, 'l1'), 'id') ?? v.characterId;
    const voiceRounds: VoiceRound[] = v.rounds.map((r) => ({
      n: r.n, status: r.status, id: atStr(r, 'id'), gameId: atStr(r, 'gameId'), writable: bool(at(r, 'writable')), brief: atStr(r, 'brief'), sampleText: atStr(r, 'sampleText'), ownerNote: atStr(r, 'ownerNote'), createdAt: atStr(r, 'createdAt'),
      takes: r.candidates.map((x, i) => takeOf(x, r.n, i)).filter((t): t is Take => t !== null),
    }));
    const inGame = obj(at(v, 'inGame'));
    const temp: Take[] = (inGame ? arr(inGame.lines) : atArr(v, 'lines')).flatMap((l, i) => {
      const lineId = atStr(l, 'lineId');
      if (!lineId) return [];
      const a = at(l, 'audio');
      const path = atStr(a, 'url') ?? atStr(a, 'path');
      return [{ id: lineId, label: atStr(l, 'beat') ?? `TEMP ${i + 1}`, ref: `TEMP ${i + 1}`, round: 0,
        line: { lineId, beat: atStr(l, 'beat') ?? `Line ${i + 1}`, text: atStr(l, 'text') ?? '', quest: atStr(l, 'quest') },
        audio: path ? { path, seconds: atNum(a, 'seconds'), trimmed: bool(at(a, 'trimmed')), originalSeconds: atNum(a, 'originalSeconds') } : undefined }];
    });
    const takes = voiceRounds.flatMap((r) => r.takes);
    const cast = obj(at(v, 'cast'));
    // An open round with voices is the owner's to judge, also for a character who already has a voice.
    const judging = voiceRounds.find((r) => r.status === 'open' && r.takes.length);
    const asked = obj(at(v, 'request'));
    // Asked for, or a round sent with nobody cast: the next round is the agent's move.
    const away = !judging && (!!asked || (!cast && voiceRounds.length > 0));
    const state = judging ? 'Your verdicts' : asked ? 'Voices asked for' : away ? 'With the agent' : { temp: 'TEMP', picked: 'Cast', open: 'Open' }[v.state];
    add({
      ...base, id: v.id, kind: 'voice', urlKind: 'voice', name: v.name, state,
      sub: judging ? `${cast ? `Cast: ${str(cast.label) ?? 'a voice'}` : 'Nobody cast'} · Round ${judging.n} · ${count(judging.takes.length, 'voice')} to judge`
        : away ? [cast ? `Cast: ${str(cast.label) ?? 'a voice'}` : 'Nobody cast', asked ? 'With the agent' : count(v.rounds.length, 'round')].join(' · ')
        : cast ? `${count(takes.length, 'voice')} · ${count(v.rounds.length, 'round')}` : temp.length ? `TEMP · ${count(temp.length, 'line')}` : takes.length ? `${count(takes.length, 'voice')} · Open` : 'Open · No samples',
      bucket: away ? 'With the agent' : cast ? 'Auditions' : v.state === 'temp' ? 'TEMP voices' : 'Uncast', rank: v.state === 'temp' ? 4 : 4.5, waiting: !!judging || (!cast && !away),
      ...(asked ? { voiceAsk: { direction: atStr(asked, 'direction'), askedAt: atStr(asked, 'askedAt') } } : {}), voiceStore: atStr(v, 'store'),
      pic: rosterImage(c, rowId), symbol: 'voice', voice: v, voiceRounds, temp, ...(voicePage ? { castIn: voiceHref({ gameId: hall.gameId, from: { layer: 'hall', item: { kind: 'voice', id: v.id } }, cast: v.characterId }) } : {}),
    }, (atArr(at(v, 'links'), 'l0').map(str).filter((x): x is string => !!x)), v);
  }

  const decisionsById = new Map(hall.decisions.map((d) => [d.id, d]));
  for (const o of hall.operations) {
    const links = obj(o.links) ?? {};
    const linkedId = str(links.decision);
    const linked = linkedId ? byId.get(linkedId) : undefined;
    const gate = o.kind === 'failing-gate';
    const stale = bool(at(o, 'stale'));
    const conflict = o.kind === 'ask' && o.open;
    const short = o.id.slice(o.id.lastIndexOf(':') + 1);
    const other = conflict ? hall.decisions.find((d) => d.id !== linkedId && (JSON.stringify(d.history).includes(short) || o.detail?.includes(d.dimension))) : undefined;
    const otherEntry = other ? byId.get(other.id) : undefined;
    const choices: Choice[] = conflict ? atArr(at(o, 'action'), 'choices').map((ch, i) => {
      const pool = otherEntry?.variants.filter(hasVisual) ?? [];
      const study = i === 0 ? pool.find((b) => b.picked) ?? pool[0] : pool.find((b) => !b.picked);
      const title = atStr(ch, 'label') ?? `Choice ${i + 1}`;
      // Named by its words, not its place: a kept pick must not turn into another choice when the agent reorders them.
      return { id: `${o.id}#${title}`, label: String.fromCharCode(65 + i), title, then: atStr(ch, 'then'), study,
        studyOf: otherEntry?.name, studyPicks: pool.filter((b) => b.picked).length, baseId: i === 0 ? other?.id : linkedId };
    }) : [];
    const click = conflict ? hall.operations.find((x) => x.kind === 'inbox' && x.status === 'pending' && atStr(x.links, 'problem') === o.id) : undefined;
    const failing = atArr(o, 'failing');
    // An ask that offers nothing to choose between is a question, not two answers that disagree.
    const thought = o.kind === 'thought-recipe';
    const handed = thought ? at(o, 'handed') : undefined;
    const word = o.kind === 'ask' && !atArr(at(o, 'action'), 'choices').length ? 'Question' : OPERATION_KIND[o.kind].word;
    const studies = thought ? Object.fromEntries(atArr(o, 'parts').flatMap((p) => atArr(p, 'items')).flatMap((i) => {
      const ex = hall.explorations.find((x) => x.id === atStr(i, 'explorationId'));
      return ex ? [[ex.id, roundsOf(ex).at(-1)?.variants ?? []] as const] : [];
    })) : undefined;
    // A judge review names its catalog, which is the area id on a pipeline game's plan.
    const named = atArr(links, 'l0').map(str).filter((x): x is string => !!x);
    const l0Links = named.length ? named : [str(links.catalog), str(links.room)].filter((x): x is string => !!x);
    const roomName = l0Links[0] ? roomLabel(l0Links[0]) : undefined;
    const name = conflict ? atStr(at(o, 'action'), 'what') ?? o.title
      : stale ? roomName ?? cap(atStr(links, 'catalog')) ?? o.title
        : gate && o.open ? linked?.name ?? `${word} · ${areaName(str(links.area)) ?? o.title}`
          : o.kind === 'inbox' && linked ? linked.name : o.title;
    const sub = click ? `${click.title} · With the agent` : conflict ? [decisionsById.get(linkedId ?? '')?.label, other?.label].filter(Boolean).join(' × ') || word
      : stale ? `${count(failing.length, 'failure')} · ${atNum(o, 'ageDays') ?? '?'}d old`
        : `${word} · ${cap(o.status)}${handed ? ` · ${aboutRecords(atArr(handed, 'items').length, atStr(handed, 'roomName') ?? 'a room')}` : ''}`;
    add({
      ...base, id: o.id, kind: 'op', urlKind: 'operation', name, sub, state: word, area: str(links.area), gate, stale,
      bucket: conflict ? (choices.length ? 'Conflicting answers' : 'Questions to answer') : stale ? 'Stale judge reviews' : gate ? 'Checks to review' : word,
      rank: conflict ? (atNum(at(o, 'urgency'), 'rank') ?? 10) / 10 : 1,
      waiting: o.open && o.needs !== 'none' && !click, answered: click?.title ?? atStr(o, 'ownerAnswer'), pic: conflict ? coverOf(choices[0]?.study)?.path : linked?.pic,
      symbol: (() => { const a = l0Links[0] ? roomOf(c, l0Links[0]) : undefined; return a ? symbolFor(a) : linked?.symbol ?? 'agent'; })(),
      op: o, linkedId, otherId: other?.id, choices, studies,
    }, l0Links, o);
  }

  const of = (k: EntryKind) => entries.filter((e) => e.kind === k);
  const decisions = of('decision');
  const ops = of('op');
  return {
    gameId: hall.gameId, entries, byId, decisions, visuals: decisions.filter((e) => e.visual), voices: of('voice'), ops,
    agentOps: ops.filter((e) => e.op?.open && !e.waiting),
    hasDecisionSource: !hall.game.decisions && hall.decisions.length > 0,
    areaName, roomLabel,
  };
}

/** The owner's queue: waiting and not yet recorded this session, most urgent first; in a group, what holds up the most others. */
export function queueOf(d: Docket, done: ReadonlySet<string>): Entry[] {
  const score = (e: Entry) => atNum(atArr(e.op, 'failing')[0], 'score') ?? 0;
  return d.entries.filter((e) => e.waiting && !done.has(e.id)).sort((a, b) => a.rank - b.rank || (b.holds ?? 0) - (a.holds ?? 0) || score(a) - score(b));
}

/** Open, unsettled decisions the session did not decide (feedback and a request for a new round decide nothing). */
export function pendingDecisions(d: Docket, decided: ReadonlySet<string>): number {
  return d.decisions.filter((e) => !e.decision?.settled && !decided.has(e.id)).length;
}

/** What the session recorded on one item. */
export interface Recorded { entryId: string; action: string; at: string; decides: boolean }

/** When a failed check's newest result came in. The judge's store writes UTC times without a zone. */
const resultTime = (e: Entry) => {
  const at = e.op?.at ?? '';
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(at) ? at : `${at.replace(' ', 'T')}Z`);
};

/** The game moved past what was sent: a newer round or draft to look at, or a click the agent could not apply. */
function cameBack(d: Docket, e: Entry, sentAt: number): boolean {
  // A thought that changed since the send is read as it is now, with what its new state allows.
  if (e.op?.kind === 'thought-recipe' && Date.parse(atStr(e.op, 'updatedAt') ?? '') >= sentAt) return true;
  if (e.fresh && Date.parse(e.rounds.at(-1)?.createdAt ?? '') > sentAt) return true;
  if (e.decision?.proposal && !e.decision.settled && Date.parse(atStr(e.decision, 'updatedAt') ?? '') > sentAt) return true;
  if (e.voiceRounds.some((r) => r.status === 'open' && Date.parse(r.createdAt ?? '') > sentAt)) return true;
  // The agent closed what was asked, with or without a new round.
  if (e.waiting && e.exploration?.requests?.some((r) => Date.parse(r.settledAt ?? '') > sentAt)) return true;
  // A failed check waits again: its answer ran out, or a newer failure came in.
  if (e.gate && e.waiting && resultTime(e) > sentAt) return true;
  const about = (o: HallOperation) => atStr(o.links, 'problem') === e.id || atStr(o.links, 'gate') === e.id || (o.subKind === 'decide-for-me' && atStr(o.links, 'decision') === e.id);
  return d.ops.some((o) => o.op?.kind === 'inbox' && about(o.op) && (o.op.status === 'failed' || o.op.status === 'expired')
    && atStr(o.op, 'settledNote') !== 'superseded' && Date.parse(o.op.at ?? '') >= sentAt);
}

/** Item -> the last thing recorded on it, for the items that are not back with the owner. `log` is newest first. */
export function recordedNow(d: Docket, log: readonly Recorded[]): Map<string, Recorded> {
  const last = new Map([...log].reverse().map((l) => [l.entryId, l] as const));
  for (const [id, l] of last) {
    const e = d.byId.get(id);
    if (e && cameBack(d, e, Date.parse(l.at))) last.delete(id);
  }
  return last;
}
