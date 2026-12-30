/**
 * L1 collections of a game with a status snapshot, ported from `derivations/l1/stage-l1.mjs` (`inventoryCollection`,
 * `charactersCollection`, `actsCollection`, `techInfo`, `decisionInfo`) and made generic (no game ids; game-specific
 * document probes became sources Poof holds: the lore room's character facets, the voice tables).
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Facet, FloorL0Area, FloorL1, Row } from '@/lib/floor/types';
import { meetsTarget } from '@/lib/floor/model/target';
import { claimClause, claimState, claimWords, proofReader } from '../claims';
import { compact, dayWords, itemCoverage, roll, rowId, trunc } from '../derive';
import type { FloorGame } from '../game';
import { goneNote, rowPicture } from './pictures';
import { storedLore, voiceCoverage, voicesByCharacter } from '../sources';
import { noteWords, questDocs } from '../l2/quest';
import { artState, itemState } from '../l2/artState';
import { checkList } from '../ownChecks';
import { displayName, plainNote } from '../l2/noteWords';

type Snap = StatusSnapshot;
type Inventory = NonNullable<Snap['production']>['inventory'][number];
type L1 = FloorL1;

export const F = (key: string, label: string, source: string, extra: Partial<Facet> = {}): Facet => ({ key, label, source, ...extra });

/** The owner's facets per inventory kind (the first is measured by the item's state; the rest no source measures). */
const OWNER_FACETS: Readonly<Record<string, readonly [string, string][]>> = {
  props: [['art', 'Art'], ['mesh', 'Mesh or sprite'], ['inEngine', 'In engine']],
  weapons: [['art', 'Art / icon'], ['inEngine', 'In engine']],
  effects: [['art', 'Effect art / frames'], ['inEngine', 'In engine']],
  environments: [['art', 'Environment art'], ['inEngine', 'In engine']],
  hud: [['art', 'Art'], ['inEngine', 'In engine']],
  marketing: [['art', 'Art']],
  music: [['asset', 'Audio produced']],
  sfx: [['asset', 'Audio produced']],
  ambience: [['asset', 'Audio produced']],
  voice: [['asset', 'Lines recorded']],
};

/** Who wrote the production last, and on which day. It is written whole, so this is no entry's own date. */
function written(snap: Snap | null): string {
  const p = snap?.production;
  return p ? ` The whole production record was last written by ${p.by} on ${dayWords(p.updatedAt)}; that is not the date of any one entry.` : '';
}

export function inventoryCollection(game: FloorGame, inv: Inventory, area: FloorL0Area | undefined): L1 {
  const owner = OWNER_FACETS[inv.kind ?? ''] ?? [['asset', 'Produced']];
  const facets = owner.map(([k, l], i) => (i === 0
    ? F(k, l, 'real: the state recorded for each item in the game\'s status record; its note says what it covers', { measured: true })
    : F(k, l, 'unknown: the game\'s status record does not say this per item', { measured: false })));
  const docs = questDocs(game);
  const rows: Row[] = inv.items.map((it, i) => compact({
    id: rowId.inventory(inv.id, i), name: displayName(it.name), ...(displayName(it.name) === it.name ? {} : { code: it.name }), ...noteOf(it.note, docs), act: it.act, state: itemState(game, it),
    ...rowPicture(game, it.image),
    coverage: Object.fromEntries(facets.map((f, j) => [f.key, j === 0 ? artState(game, it).state : 'unknown'])),
    detail: said(game, it) ? { [facets[0].key]: said(game, it) } : undefined,
  }) as Row);
  const note = goneNote(game, inv.items.map((x) => x.image), rows);
  return {
    gameId: game.id, node: inv.id, title: area?.label ?? inv.label, source: `The game's status record: its list "${inv.label}".${written(game.snapshot)}`,
    real: true, kindHint: 'library', rows, facets,
    facts: [{ label: inv.label, value: rows.length, source: 'The game\'s status record' }],
    ...(note ? { note } : {}),
  };
}

/** What stands beside an item's state: why it is not done, else the proof it names. */
function said(game: FloorGame, it: Inventory['items'][number]): string | undefined {
  return artState(game, it).why ?? (it.proof ? claimWords(it, proofReader(game)) : undefined);
}

/** A record's note for a reader; the note as written stays with the row for search and Sources. */
function noteOf(note: string | undefined, docs: ReturnType<typeof questDocs>): { subtitle?: string; note?: string } {
  const said = plainNote(noteWords(note, docs));
  return { subtitle: trunc(said, 4000), ...(note && said !== note ? { note: trunc(note, 4000) } : {}) };
}

export function charactersCollection(game: FloorGame, snap: Snap, area: FloorL0Area | undefined): L1 | null {
  const cs = snap.production?.characters ?? [];
  if (!cs.length) return null;
  const lore = storedLore(game)?.lore;
  const loreById = new Map((lore?.characters ?? []).filter((c) => c.l1?.node === 'characters').map((c) => [c.l1?.id ?? c.id, c]));
  const voices = voicesByCharacter(game);
  const hasVoice = voices.size > 0;
  const facets: Facet[] = [
    F('lore', 'Lore known', lore
      ? 'derived: how many parts of this character the lore has written (all: done; some: partial; none: missing). A character the lore does not list is unknown'
      : 'unknown: no lore is written for this game yet', { measured: !!lore }),
    F('art', 'Art', 'real: the picture items of each character in the game\'s status record (all done: done; none begun: missing; else partial)', { measured: true }),
    F('animations', 'Animations', 'real: the animation items of each character in the game\'s status record', { measured: true }),
    F('audio', 'Audio', 'real: the sound items of each character in the game\'s status record', { measured: true }),
    ...(hasVoice ? [F('voice', 'Voice cast', 'real: the voice store (a voice is cast: done; only candidates: partial; none: missing)', { measured: true })] : []),
    F('moveset', 'Moveset', 'unknown: nobody records a moveset per character; enemy kinds have theirs in the Enemies room', { measured: false }),
    F('ai', 'AI designed', 'unknown: nobody records behaviour per character', { measured: false }),
  ];
  const read = proofReader(game);
  const rows: Row[] = cs.map((c) => {
    const items = (k: string) => (c.facets as Record<string, { items?: { label: string; state: string; note?: string; proof?: string }[] } | undefined> | undefined)?.[k]?.items ?? [];
    const rolled = (k: string) => roll(items(k).map((i) => claimState(i, read)));
    const l = loreById.get(c.id);
    const loreStates = l ? Object.values(l.facets).map((f) => f.state) : [];
    const cov: Record<string, ReturnType<typeof roll>> = {
      lore: l ? roll(loreStates) : 'unknown',
      art: rolled('visual'),
      animations: rolled('animation'),
      audio: rolled('sound'),
      moveset: 'unknown', ai: 'unknown',
    };
    if (hasVoice) cov.voice = voiceCoverage(voices.get(c.id));
    // Keyed by the coverage column it explains, so a cell can show what stands behind its state.
    const detail = compact(Object.fromEntries(([['art', 'visual'], ['animations', 'animation'], ['audio', 'sound']] as const).map(([col, k]) => [col, trunc(items(k).map((i) => `${i.label.replace(/ \([A-Z][a-z]+[A-Z]\w*\)$/, '')}: ${claimClause(i, read)}`).join('; '), 4000)])));
    return compact({ id: c.id, name: c.name, subtitle: trunc(c.role, 4000), role: trunc(c.role, 4000), acts: c.acts, ...rowPicture(game, c.image), coverage: cov, detail }) as Row;
  });
  const note = goneNote(game, cs.map((c) => c.image), rows);
  return { gameId: game.id, node: 'characters', title: area?.label ?? 'Characters', source: `The characters in the game\u2019s status record, with the lore and the voice store.${written(snap)}`, real: true, kindHint: 'library', rows, facets, ...(note ? { note } : {}) };
}

/** Acts and beats as nested story rows; quest rows (with their own coverage) join their act. */
export function actsCollection(game: FloorGame, snap: Snap, area: FloorL0Area | undefined, quests: Row[]): L1 | null {
  const acts = snap.production?.acts ?? [];
  if (!acts.length) return null;
  const rows: Row[] = [];
  const hasQuests = quests.length > 0;
  const docs = questDocs(game);
  const read = proofReader(game);
  for (const a of acts) {
    const beats = a.beats ?? [];
    const states = beats.map((b) => claimState(b, read));
    const byState: Record<string, number> = {};
    for (const s of states) byState[s] = (byState[s] ?? 0) + 1;
    rows.push(compact({
      id: rowId.act(a.id), kind: 'act', name: a.label, subtitle: trunc(plainNote(noteWords(a.summary)), 4000), act: a.id, minutes: a.minutes, beats: beats.length, byState,
      coverage: { beats: roll(states.map(itemCoverage)), ...(hasQuests ? { quest: 'n/a' } : {}) },
    }) as Row);
    beats.forEach((b, i) => rows.push(compact({
      id: rowId.beat(a.id, i), kind: 'beat', name: b.label, ...noteOf(b.note, docs), act: a.id, order: i + 1, state: states[i],
      coverage: { beats: itemCoverage(states[i]), ...(hasQuests ? { quest: 'n/a' } : {}) },
      detail: claimWords(b, read) && (states[i] === 'reported' || b.proof) ? { beats: claimWords(b, read) } : undefined,
    }) as Row));
  }
  // An act beat and the quest beat its note names are one moment: the act beat's row stands for both.
  const listed = new Set(rows.map((r) => r.id));
  for (const q of quests) if (!(typeof q.actBeat === 'string' && listed.has(q.actBeat))) rows.push({ ...q, coverage: { beats: 'n/a', ...q.coverage } });
  return {
    gameId: game.id, node: 'acts', title: area?.label ?? 'Story acts and beats',
    source: `The acts and beats in the game's status record${hasQuests ? ', and the game\'s quest packages' : ''}.${written(snap)}`, real: true, kindHint: 'story', rows,
    facets: [
      F('beats', 'Beat state', 'real: the state recorded for each beat; an act sums up its beats', { measured: true }),
      ...(hasQuests ? [F('quest', 'Quest acceptance', 'real: the steps each quest has passed', { measured: true })] : []),
    ],
    groups: { by: 'act', order: acts.map((a) => ({ id: a.id, label: a.label })) },
  };
}

/** The room Tech: what agents measured, and the checks the game runs on itself, which need no report. */
export function techInfo(game: FloorGame, snap: Snap | null, area: FloorL0Area | undefined): L1 | null {
  const m = snap?.production?.metrics ?? [];
  const checks = checkList(game);
  if (!m.length && !checks) return null;
  const cards = m.filter((x) => typeof x.value === 'number' && typeof x.target === 'number' && x.better).map((x) => {
    const v = x.value as number;
    const t = x.target as number;
    return { title: x.label, body: `${x.device ? `${x.device}: ` : ''}${v} ${x.unit ?? ''} against target ${t} (${x.better} is better)`.replace(/\s+/g, ' ').trim(), state: x.better && meetsTarget(v, t, x.better) ? 'meets' : 'misses', source: 'The game\'s status record, its measurements' };
  });
  const lists = [
    { title: 'Stack', items: m.filter((x) => x.kind === 'stack').map((x) => `${x.label} ${x.value}`), source: 'The game\'s status record, its measurements' },
    { title: 'Quality gates', items: m.filter((x) => x.kind === 'quality').map((x) => `${x.label}: ${x.value}`), source: 'The game\'s status record, its measurements' },
    { title: 'Open blockers (tech)', items: (snap?.blockers ?? []).filter((b) => b.area === 'tech').map((b) => trunc(b.title, 4000) ?? b.id), source: 'The game\'s status record, its open problems' },
  ].filter((l) => l.items.length);
  return {
    gameId: game.id, node: 'tech', title: area?.label ?? 'Tech', real: true, kindHint: 'info',
    source: [snap ? 'The game\'s status record: its measurements and its tech decisions.' : '', checks ? `The results of the game's own checks, one file each in ${checks.items[0].file.replace(/\/[^/]*$/, '')}.` : ''].filter(Boolean).join(' '), rows: [], facets: [],
    ...(checks ? { checks } : {}),
    facts: m.map((x) => compact({ label: x.label, value: typeof x.value === 'number' ? x.value : trunc(String(x.value), 600), unit: x.unit, kind: x.kind, note: trunc(x.note, 4000), at: x.at?.slice(0, 40), device: x.device, ...(typeof x.target === 'number' ? (x.better ? { target: x.target, better: x.better } : {}) : x.better ? { better: x.better } : {}), history: x.history?.map((h) => ({ at: h.at.slice(0, 40), value: h.value })), source: `The game's status record, measurement "${x.label}"${x.device ? ` on ${x.device}` : ''}` })),
    lists, cards: [...cards, ...(snap ? decisionCards(game, snap, ['tech']) : [])],
  };
}

/** The decision cards under some dimension prefixes (`systems.economy`, `play`). */
export function decisionCards(game: FloorGame, snap: Snap, prefixes: readonly string[]): NonNullable<L1['cards']> {
  return Object.entries(snap.dimensions)
    .filter(([k]) => prefixes.some((p) => k === p || k.startsWith(`${p}.`)))
    .map(([k, v]) => compact({
      title: v.label, body: trunc(v.proposal ?? v.answer ?? v.question, 4000) ?? v.label, state: v.state, key: k,
      question: trunc(v.question, 4000), source: `The game's decision record, "${v.label}"`,
    }));
}

/** An info room over decisions; null when no decision falls under the prefixes. */
export function decisionInfo(game: FloorGame, snap: Snap, node: string, title: string, prefixes: readonly string[], extra: Partial<L1> = {}): L1 | null {
  const cards = decisionCards(game, snap, prefixes);
  if (!cards.length) return null;
  const byState: Record<string, number> = {};
  for (const c of cards) byState[c.state] = (byState[c.state] ?? 0) + 1;
  return {
    gameId: game.id, node, title, real: true, kindHint: 'info', source: 'The game\'s decision record.', rows: [], facets: [],
    facts: [{ label: 'decisions shown', value: cards.length, source: 'status dimensions' }, ...Object.entries(byState).map(([k, v]) => ({ label: `state ${k}`, value: v, source: 'status dimensions[].state' }))],
    cards, ...(node === 'vision' ? timelineOf(snap) : {}), ...extra,
  };
}

/** The launch date and the steps to it, as stored; absent when none is. */
function timelineOf(snap: Snap): { timeline?: L1['timeline'] } {
  const { launchAt, launchLabel, milestones } = snap.meta ?? {};
  if (!launchAt && !launchLabel && !milestones?.length) return {};
  return { timeline: compact({ launchAt: launchAt?.slice(0, 40), launchLabel, milestones: milestones?.length ? milestones : undefined }) as L1['timeline'] };
}

/** The decisions each decision room lists: the same table the plan's tiles are counted from. */
export { ROOM_DIMENSIONS as DECISION_ROOMS } from '../l0/roomDimensions';

export function visionLists(snap: Snap): NonNullable<L1['lists']> {
  return [{
    title: 'Decision areas',
    items: snap.areas.map((a) => `${a.label}: ${a.dimensions} decisions, ${Object.entries(a.counts).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(', ')}`),
    source: 'The game\'s decision record',
  }];
}
