/**
 * L1 collections of a game with a status snapshot, ported from `derivations/l1/stage-l1.mjs` (`inventoryCollection`,
 * `charactersCollection`, `actsCollection`, `techInfo`, `decisionInfo`) and made generic (no game ids; game-specific
 * document probes became sources Poof holds: the lore room's character facets, the voice tables).
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Facet, FloorL0Area, FloorL1, Row } from '@/lib/floor/types';
import { meetsTarget } from '@/lib/floor/model/target';
import { compact, itemCoverage, roll, rowId, trunc } from '../derive';
import type { FloorGame } from '../game';
import { imagePath, missingImagesNote } from '../l0/snapshotAreas';
import { storedLore, voiceCoverage, voicesByCharacter } from '../sources';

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

export function inventoryCollection(game: FloorGame, inv: Inventory, area: FloorL0Area | undefined): L1 {
  const owner = OWNER_FACETS[inv.kind ?? ''] ?? [['asset', 'Produced']];
  const facets = owner.map(([k, l], i) => (i === 0
    ? F(k, l, `real: status snapshot production.inventory[${inv.id}].items[].state (done/partial/todo); the note says what it covers`, { measured: true })
    : F(k, l, 'unknown: nothing in the status snapshot measures it per item', { measured: false })));
  const rows: Row[] = inv.items.map((it, i) => compact({
    id: rowId.inventory(inv.id, i), name: it.name, subtitle: trunc(it.note, 4000), act: it.act, state: it.state,
    image: imagePath(game, it.image),
    coverage: Object.fromEntries(facets.map((f, j) => [f.key, j === 0 ? (it.state === 'na' ? 'n/a' : itemCoverage(it.state)) : 'unknown'])),
  }) as Row);
  return {
    gameId: game.id, node: inv.id, title: area?.label ?? inv.label, source: `GET /api/games/${game.id}/status production.inventory[${inv.id}]`,
    real: true, kindHint: 'library', rows, facets,
    facts: [{ label: inv.label, value: rows.length, source: 'status snapshot' }],
    ...(missingImagesNote(game, inv.items.map((x) => x.image)) ? { note: missingImagesNote(game, inv.items.map((x) => x.image)) } : {}),
  };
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
      ? 'derived: the lore room (setLore) character facets for the row (all written -> done, some -> partial, none written but measured -> missing); a character the lore does not list -> unknown'
      : 'unknown: no lore is written for this game yet (setLore)', { measured: !!lore }),
    F('art', 'Art', 'real: status snapshot production.characters[].facets.visual.items[] rolled up (all done -> done, all todo -> missing, else partial)', { measured: true }),
    F('animations', 'Animations', 'real: facets.animation.items[] rolled up', { measured: true }),
    F('audio', 'Audio', 'real: facets.sound.items[] rolled up', { measured: true }),
    ...(hasVoice ? [F('voice', 'Voice cast', 'real: voice_voices for the character: a voice with status cast -> done, candidates only -> partial, none -> missing', { measured: true })] : []),
    F('moveset', 'Moveset', 'unknown: no per-character moveset record is served (enemy kinds carry one in the Enemies collection)', { measured: false }),
    F('ai', 'AI designed', 'unknown: no per-character AI record is served', { measured: false }),
  ];
  const rows: Row[] = cs.map((c) => {
    const items = (k: string) => (c.facets as Record<string, { items?: { label: string; state: string; note?: string }[] } | undefined> | undefined)?.[k]?.items ?? [];
    const l = loreById.get(c.id);
    const loreStates = l ? Object.values(l.facets).map((f) => f.state) : [];
    const cov: Record<string, ReturnType<typeof roll>> = {
      lore: l ? roll(loreStates) : 'unknown',
      art: roll(items('visual').map((i) => i.state)),
      animations: roll(items('animation').map((i) => i.state)),
      audio: roll(items('sound').map((i) => i.state)),
      moveset: 'unknown', ai: 'unknown',
    };
    if (hasVoice) cov.voice = voiceCoverage(voices.get(c.id));
    // Keyed by the coverage column it explains, so a cell can show what stands behind its state.
    const detail = compact(Object.fromEntries(([['art', 'visual'], ['animations', 'animation'], ['audio', 'sound']] as const).map(([col, k]) => [col, trunc(items(k).map((i) => `${i.label}: ${i.state}`).join('; '), 4000)])));
    return compact({ id: c.id, name: c.name, subtitle: trunc(c.role, 4000), role: trunc(c.role, 4000), acts: c.acts, image: imagePath(game, c.image), coverage: cov, detail }) as Row;
  });
  return { gameId: game.id, node: 'characters', title: area?.label ?? 'Characters', source: `GET /api/games/${game.id}/status production.characters`, real: true, kindHint: 'library', rows, facets };
}

/** Acts and beats as nested story rows; quest rows (with their own coverage) join their act. */
export function actsCollection(game: FloorGame, snap: Snap, area: FloorL0Area | undefined, quests: Row[]): L1 | null {
  const acts = snap.production?.acts ?? [];
  if (!acts.length) return null;
  const rows: Row[] = [];
  const hasQuests = quests.length > 0;
  for (const a of acts) {
    const beats = a.beats ?? [];
    const byState: Record<string, number> = {};
    for (const b of beats) byState[b.state] = (byState[b.state] ?? 0) + 1;
    rows.push(compact({
      id: rowId.act(a.id), kind: 'act', name: a.label, subtitle: trunc(a.summary, 4000), act: a.id, minutes: a.minutes, beats: beats.length, byState,
      coverage: { beats: roll(beats.map((b) => itemCoverage(b.state))), ...(hasQuests ? { quest: 'n/a' } : {}) },
    }) as Row);
    beats.forEach((b, i) => rows.push(compact({
      id: rowId.beat(a.id, i), kind: 'beat', name: b.label, subtitle: trunc(b.note, 4000), act: a.id, order: i + 1, state: b.state,
      coverage: { beats: itemCoverage(b.state), ...(hasQuests ? { quest: 'n/a' } : {}) },
    }) as Row));
  }
  for (const q of quests) rows.push({ ...q, coverage: { beats: 'n/a', ...q.coverage } });
  return {
    gameId: game.id, node: 'acts', title: area?.label ?? 'Story acts and beats',
    source: `GET /api/games/${game.id}/status production.acts${hasQuests ? ' + the quest ledger' : ''}`, real: true, kindHint: 'story', rows,
    facets: [
      F('beats', 'Beat state', 'real: production.acts[].beats[].state (done/partial/todo -> done/partial/missing); an act row rolls up its beats', { measured: true }),
      ...(hasQuests ? [F('quest', 'Quest acceptance', 'real: the quest ledger steps[].acceptance', { measured: true })] : []),
    ],
    groups: { by: 'act', order: acts.map((a) => ({ id: a.id, label: a.label })) },
  };
}

export function techInfo(game: FloorGame, snap: Snap, area: FloorL0Area | undefined): L1 | null {
  const m = snap.production?.metrics ?? [];
  if (!m.length) return null;
  const cards = m.filter((x) => typeof x.value === 'number' && typeof x.target === 'number' && x.better).map((x) => {
    const v = x.value as number;
    const t = x.target as number;
    return { title: x.label, body: `${v} ${x.unit ?? ''} against target ${t} (${x.better} is better)`.replace(/\s+/g, ' ').trim(), state: x.better && meetsTarget(v, t, x.better) ? 'meets' : 'misses', source: `production.metrics["${x.id}"]` };
  });
  const lists = [
    { title: 'Stack', items: m.filter((x) => x.kind === 'stack').map((x) => `${x.label} ${x.value}`), source: 'production.metrics kind stack' },
    { title: 'Quality gates', items: m.filter((x) => x.kind === 'quality').map((x) => `${x.label}: ${x.value}`), source: 'production.metrics kind quality' },
    { title: 'Open blockers (tech)', items: snap.blockers.filter((b) => b.area === 'tech').map((b) => trunc(b.title, 4000) ?? b.id), source: 'status blockers[area=tech]' },
  ].filter((l) => l.items.length);
  return {
    gameId: game.id, node: 'tech', title: area?.label ?? 'Tech', real: true, kindHint: 'info',
    source: `GET /api/games/${game.id}/status production.metrics + dimensions tech.*`, rows: [], facets: [],
    facts: m.map((x) => compact({ label: x.label, value: typeof x.value === 'number' ? x.value : trunc(String(x.value), 600), unit: x.unit, kind: x.kind, note: trunc(x.note, 4000), at: x.at?.slice(0, 40), ...(typeof x.target === 'number' && x.better ? { target: x.target, better: x.better } : {}), source: `GET /api/games/${game.id}/status production.metrics["${x.id}"]` })),
    lists, cards: [...cards, ...decisionCards(game, snap, ['tech'])],
  };
}

/** The decision cards under some dimension prefixes (`systems.economy`, `play`). */
export function decisionCards(game: FloorGame, snap: Snap, prefixes: readonly string[]): NonNullable<L1['cards']> {
  return Object.entries(snap.dimensions)
    .filter(([k]) => prefixes.some((p) => k === p || k.startsWith(`${p}.`)))
    .map(([k, v]) => compact({
      title: v.label, body: trunc(v.proposal ?? v.answer ?? v.question, 4000) ?? v.label, state: v.state, key: k,
      question: trunc(v.question, 4000), source: `GET /api/games/${game.id}/status dimensions["${k}"]`,
    }));
}

/** An info room over decisions; null when no decision falls under the prefixes. */
export function decisionInfo(game: FloorGame, snap: Snap, node: string, title: string, prefixes: readonly string[], extra: Partial<L1> = {}): L1 | null {
  const cards = decisionCards(game, snap, prefixes);
  if (!cards.length) return null;
  const byState: Record<string, number> = {};
  for (const c of cards) byState[c.state] = (byState[c.state] ?? 0) + 1;
  return {
    gameId: game.id, node, title, real: true, kindHint: 'info', source: `GET /api/games/${game.id}/status dimensions ${prefixes.join(', ')}`, rows: [], facets: [],
    facts: [{ label: 'decisions shown', value: cards.length, source: 'status dimensions' }, ...Object.entries(byState).map(([k, v]) => ({ label: `state ${k}`, value: v, source: 'status dimensions[].state' }))],
    cards, ...extra,
  };
}

/** Decision prefixes per decision-only area (the stager's `decisionInfo` calls, generic). */
export const DECISION_ROOMS: Readonly<Record<string, readonly string[]>> = {
  vision: ['vision', 'ship', 'rights'],
  controls: ['play.input', 'play.verbs', 'play.camera', 'systems.accessibility'],
  'ai-difficulty': ['play.difficulty', 'systems.ai', 'play.playtest'],
  saving: ['systems.save'],
  combat: ['systems.combat', 'play.verbs', 'play.loop'],
  economy: ['systems.economy', 'play.progression', 'play.loop'],
};

export function visionLists(snap: Snap): NonNullable<L1['lists']> {
  return [{
    title: 'Decision areas',
    items: snap.areas.map((a) => `${a.label}: ${a.dimensions} dimensions, ${Object.entries(a.counts).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(', ')}`),
    source: 'status areas',
  }];
}
