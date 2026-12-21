/**
 * L0 areas of a game with a status snapshot (registered games: RTAI, Castra Clausa), ported from the L0 stager
 * (`.contest/staging/floorplan-l0-map/stage.mjs`: `invNode`, `actsNode`, `charsNode`, `techNode`, `dimOnly`) and made
 * generic: every rule reads a data shape, never a game id.
 *
 *  - each `production.inventory` group -> an area (group by its kind: weapons -> equipment, environments -> story,
 *    the rest -> assets), measured, with its items (pictures resolved to game paths);
 *  - `production.acts` -> `acts`, `production.characters` -> `characters`, `production.metrics` -> `tech`;
 *  - the quest ledger (when a data id has one) -> `quests`, with the voiced lines (Dialogue merged into Quests,
 *    owner 2026-12-21); the combat lab -> `enemies` and `abilities`; agent-written lore -> `codex`;
 *  - decision dimensions with no count -> `decision-only` areas (economy, controls, AI and difficulty, saving,
 *    combat), each naming its decision area; `vision` reads the decision areas themselves.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { FloorL0Area } from '@/lib/floor/types';
import { compact, tally, trunc } from '../derive';
import type { FloorGame } from '../game';
import { combatTables, questLedger, storedLore, voiceLines, voiceTakes } from '../sources';

type Area = FloorL0Area;
type Inventory = NonNullable<StatusSnapshot['production']>['inventory'][number];

const KIND_GROUP: Readonly<Record<string, string>> = { weapons: 'equipment', environments: 'story' };

/** A snapshot image (`{ path }` or `{ asset }`) as a game path the media route serves, or undefined. */
export function imagePath(game: FloorGame, image: unknown): string | undefined {
  if (!image || typeof image !== 'object') return undefined;
  const im = image as { path?: unknown; asset?: unknown };
  if (typeof im.path === 'string') return im.path;
  if (typeof im.asset === 'string') {
    const row = game.db.prepare('SELECT id, path FROM gs_assets WHERE game_id = ? AND id = ?').get(game.id, im.asset) as { id: string; path: string | null } | undefined;
    return row ? row.path ?? row.id : undefined;
  }
  return undefined;
}

const metricValue = (v: unknown): number | string | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : undefined;

function inventoryArea(game: FloorGame, inv: Inventory): Area {
  return {
    id: inv.id, group: KIND_GROUP[inv.kind ?? ''] ?? 'assets', label: inv.label, state: 'measured',
    metrics: [{ label: inv.label, value: inv.items.length, breakdown: tally(inv.items, (i) => i.state) }],
    // `na` items count in the breakdown but are not listed as work (the plan's items are done / partial / todo).
    items: inv.items.flatMap((x) => (x.state === 'na' ? [] : [compact({ name: x.name, state: x.state, act: x.act, note: trunc(x.note, 4000), image: imagePath(game, x.image) })])),
    source: `status snapshot production.inventory[${inv.id}]`,
  };
}

function decisionsOf(snap: StatusSnapshot, areaId: string): Area['decisions'] {
  const a = snap.areas.find((x) => x.id === areaId);
  return a ? { area: a.label, status: a.status, counts: a.counts, dimensions: a.dimensions } : undefined;
}

/** Decision-only areas: id, group, label, the dimensions that decide it (first is the home), why it has no number. */
const DECISION_AREAS: readonly { id: string; group: string; label: string; dims: readonly string[]; note: string }[] = [
  { id: 'economy', group: 'story', label: 'Economy / progression', dims: ['systems.economy', 'play.progression'], note: 'decision dimensions only; no economy count is served' },
  { id: 'combat', group: 'gameplay', label: 'Combat system', dims: ['systems.combat'], note: 'decision dimension systems.combat only; no count' },
  { id: 'controls', group: 'gameplay', label: 'Movement / controls', dims: ['play.input', 'play.verbs', 'play.camera'], note: 'decision dimension play.input only; no key-binding count' },
  { id: 'ai-difficulty', group: 'gameplay', label: 'AI and difficulty', dims: ['play.difficulty', 'systems.ai'], note: 'decision dimension play.difficulty only; no test source' },
  { id: 'saving', group: 'gameplay', label: 'Saving', dims: ['systems.save'], note: 'decision dimension systems.save only' },
];

function decisionArea(snap: StatusSnapshot, d: (typeof DECISION_AREAS)[number]): Area | undefined {
  const states = d.dims.map((k) => snap.dimensions[k]?.state).filter((s): s is NonNullable<typeof s> => !!s);
  if (!states.length) return undefined;
  if (states.every((s) => s === 'na')) {
    return { id: d.id, group: d.group, label: d.label, state: 'not-in-genre', metrics: [], note: `decided not applicable (${d.dims.join(', ')}: na)` };
  }
  const home = d.dims[0].split('.')[0];
  const decisions = decisionsOf(snap, home);
  return { id: d.id, group: d.group, label: d.label, state: 'decision-only', metrics: [], ...(decisions ? { decisions } : {}), note: d.note, source: `status dimensions ${d.dims.join(', ')}` };
}

export function snapshotAreas(game: FloorGame): Area[] {
  const snap = game.snapshot;
  if (!snap) return [];
  const prod = snap.production;
  const out: Area[] = [];
  const inv = prod?.inventory ?? [];
  // equipment first, then story, then the rest (the stager's order within groups follows the snapshot's).
  for (const g of ['equipment', 'story', 'assets']) for (const i of inv) if ((KIND_GROUP[i.kind ?? ''] ?? 'assets') === g) out.push(inventoryArea(game, i));

  if (prod?.acts.length) {
    const acts = prod.acts.map((a) => ({ id: a.id, label: a.label, beats: (a.beats ?? []).length, byState: tally(a.beats ?? [], (b) => b.state) }));
    const all = prod.acts.flatMap((a) => a.beats ?? []);
    out.push({
      id: 'acts', group: 'story', label: 'Story acts and beats', state: 'measured',
      metrics: [{ label: 'acts', value: acts.length }, { label: 'beats', value: all.length, breakdown: tally(all, (b) => b.state) }],
      perAct: acts, source: 'status snapshot production.acts',
    });
  }

  const ledger = questLedger(game);
  if (ledger) {
    const lines = voiceLines(game);
    const takes = voiceTakes(game);
    const voiced = lines.filter((l) => (takes.get(l.lineId)?.n ?? 0) > 0).length;
    out.push({
      id: 'quests', group: 'story', label: 'Quests', state: ledger.quests.length ? 'measured' : 'partial',
      metrics: [
        { label: 'authored quests', value: ledger.quests.length, breakdown: tally(ledger.quests, (q) => q.act ?? undefined) },
        ...(lines.length ? [{ label: 'dialogue lines', value: lines.length, breakdown: { recorded: voiced, 'not recorded': lines.length - voiced } }] : []),
      ],
      note: lines.length ? 'Dialogue and voice are a view of Quests (owner, 2026-12-21)' : undefined,
      source: `quest ledger (GET /api/games/${ledger.gameId}/quests) + voice_lines / voice_takes`,
    });
  }

  const lore = storedLore(game);
  if (lore) {
    const c = lore.lore.counts;
    const cells = c.characters.facets.cells + c.places.facets.cells + c.factions.facets.cells;
    const done = c.characters.facets.all.done + c.places.facets.all.done + c.factions.facets.all.done;
    const started = c.characters.facets.all.partial + c.places.facets.all.partial + c.factions.facets.all.partial;
    out.push({
      id: 'codex', group: 'story', label: 'Codex / lore', state: 'measured',
      metrics: [
        { label: 'lore entries', value: c.characters.total + c.places.total + c.factions.total + c.threads.total },
        { label: 'facets written', value: cells ? Math.round((100 * done) / cells) : 0, unit: '%', of: cells, breakdown: { written: done, started, 'not written': cells - done - started } },
        { label: 'holes', value: c.gaps.total },
      ],
      source: `lore written by ${lore.by} (setLore, ${lore.at})`,
    });
  } else {
    out.push({ id: 'codex', group: 'story', label: 'Codex / lore', state: 'no-source', metrics: [], note: 'no lore written yet (an agent writes it with setLore)' });
  }

  if (prod?.characters.length) {
    const cs = prod.characters;
    const facet = (f: string) => {
      const items = cs.flatMap((c) => (c.facets as Record<string, { items?: { state: string }[] } | undefined> | undefined)?.[f]?.items ?? []);
      return items.length ? [{ label: `${f} items`, breakdown: tally(items, (i) => i.state) }] : [];
    };
    out.push({
      id: 'characters', group: 'assets', label: 'Characters', state: 'measured',
      metrics: [{ label: 'characters', value: cs.length }, ...facet('visual'), ...facet('animation'), ...facet('sound')],
      roster: cs.map((c) => ({ ...compact({ id: c.id, name: c.name, role: c.role, image: imagePath(game, c.image) }), acts: c.acts ?? [] })),
      source: 'status snapshot production.characters',
    });
  }

  const combat = combatTables(game);
  if (combat) {
    const enemies = combat.tables.enemies ?? [];
    if (enemies.length) out.push({ id: 'enemies', group: 'assets', label: 'Enemies', state: 'measured', metrics: [{ label: 'combat-lab enemies', value: enemies.length }], source: `combat lab (GET /api/games/${combat.gameId}/combat-lab) tables.enemies` });
    const powers = combat.tables.powers ?? [];
    const melee = combat.tables.melee ?? [];
    if (powers.length + melee.length) {
      out.push({ id: 'abilities', group: 'gameplay', label: 'Abilities', state: 'measured', metrics: [{ label: 'powers', value: powers.length }, { label: 'melee moves', value: melee.length }], source: `combat lab (GET /api/games/${combat.gameId}/combat-lab) tables.powers + tables.melee` });
    }
  }

  for (const d of DECISION_AREAS) {
    if (out.some((a) => a.id === d.id)) continue;
    const a = decisionArea(snap, d);
    if (a) out.push(a);
  }

  const metrics = prod?.metrics ?? [];
  const measures = metrics.filter((m) => m.kind !== 'stack');
  if (metrics.length) {
    out.push({
      id: 'tech', group: 'core', label: 'Tech', state: measures.length ? 'measured' : 'partial',
      metrics: measures.map((m) => compact({ label: m.label, value: metricValue(m.value), unit: m.unit, target: m.target, better: m.better, kind: m.kind, note: trunc(m.note, 4000) })),
      stack: metrics.filter((m) => m.kind === 'stack').map((m) => ({ label: m.label, value: String(m.value).slice(0, 600) })),
      ...(measures.length ? {} : { note: 'only the stack is recorded; nothing measures performance yet' }),
      source: 'status snapshot production.metrics',
    });
  }

  const vision = decisionsOf(snap, 'vision');
  out.push({
    id: 'vision', group: 'core', label: 'Vision', state: 'measured', metrics: [],
    ...(vision ? { decisions: vision } : {}),
    allAreas: snap.areas.map((a) => ({ id: a.id, label: a.label, dimensions: a.dimensions, counts: a.counts, status: a.status })),
    source: 'status snapshot areas',
  });
  return out;
}
