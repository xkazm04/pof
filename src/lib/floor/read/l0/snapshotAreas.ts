/**
 * L0 areas of a registered game (RTAI, Castra Clausa) from its status snapshot and its own files, ported from the L0 stager
 * (`.contest/staging/floorplan-l0-map/stage.mjs`: `invNode`, `actsNode`, `charsNode`, `techNode`, `dimOnly`) and made
 * generic: every rule reads a data shape, never a game id.
 *
 *  - each `production.inventory` group -> an area (group by its kind: weapons -> equipment, environments -> story,
 *    the rest -> assets), measured, with its items (pictures resolved to game paths);
 *  - `production.acts` -> `acts`, `production.characters` -> `characters`, `production.metrics` -> `tech`;
 *  - the quest ledger (when a data id has one) -> `quests`, with the voiced lines (Dialogue merged into Quests,
 *    owner 2026-12-21); the combat lab -> `enemies` and `abilities`; agent-written lore -> `codex`;
 *  - decision dimensions with no count -> `decision-only` areas (economy, controls, AI and difficulty, saving,
 *    combat), each naming its decision area; `vision` reads the decision areas themselves;
 *  - `production.achievements` -> `achievements` (`./productionAreas`), and the economy area's note counts the items
 *    written in `production.economy`. Voice lines are no area of their own: they are the Quests area's figures
 *    (Dialogue merged into Quests, owner 2026-12-21; `foldMergedAreas` in `./index` folds any other source's dialogue).
 *
 * A game nobody has reported on yet has no snapshot: it still shows what Poof reads itself (quests, enemies, abilities,
 * lore). Only its decisions are left out, because nothing says what they are.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { FloorL0Area } from '@/lib/floor/types';
import { compact, tally, trunc } from '../derive';
import type { FloorGame } from '../game';
import { reviewedChecks } from '../gates';
import { checkKey } from '@/lib/game-status/proof';
import { combatTables, LORE_BROKEN, loreBroken, questLedger, questLedgerId, storedLore, voiceLines } from '../sources';
import { catalogsOf } from '../l2/catalog';
import { resolveOnce } from '../once';
import { achievementsArea } from './productionAreas';
import { claimState, proofReader } from '../claims';
import { isSettled, type DecisionState } from '@/lib/floor/states';
import { dimensionsOf } from './roomDimensions';
import { itemState } from '../l2/artState';
import { enemyTables } from '../l2/enemyTables';
import { enemyCoverage } from '../l2/enemyChecks';
import { questDocs } from '../l2/questDocs';
import { countVoices, questVoices, voiceProgress } from '../l2/questVoice';

type Area = FloorL0Area;
type Inventory = NonNullable<StatusSnapshot['production']>['inventory'][number];

const KIND_GROUP: Readonly<Record<string, string>> = { weapons: 'equipment', environments: 'story' };

/** The game path a snapshot image (`{ path }` or `{ asset }`) names, whether or not the file is there. */
export function namedImagePath(game: FloorGame, image: unknown): string | undefined {
  if (!image || typeof image !== 'object') return undefined;
  const im = image as { path?: unknown; asset?: unknown };
  if (typeof im.path === 'string') return im.path;
  if (typeof im.asset === 'string') {
    const row = game.db.prepare('SELECT id, path FROM gs_assets WHERE game_id = ? AND id = ?').get(game.id, im.asset) as { id: string; path: string | null } | undefined;
    return row ? row.path ?? row.id : undefined;
  }
  return undefined;
}

/** True when the media route serves `rel` for the game (same resolver, so a listed picture never 404s). */
export function imageServed(game: FloorGame, rel: string): boolean {
  try { return resolveOnce(game, rel).ok; } catch { return false; }
}

/**
 * A snapshot image as a game path the media route serves, or undefined: a picture the production names but neither
 * place holds (deleted or moved in the game repo since the agent wrote it) is left out, never served as a 404; the
 * area's note counts them (`goneCount`).
 */
export function imagePath(game: FloorGame, image: unknown): string | undefined {
  const p = namedImagePath(game, image);
  return p && imageServed(game, p) ? p : undefined;
}

/** How many of the named pictures are gone, or undefined when all are served: the plan's note, and how the room's begins (`l1/pictures`). */
export function goneCount(game: FloorGame, images: readonly unknown[]): string | undefined {
  const named = images.map((im) => namedImagePath(game, im)).filter((p): p is string => !!p);
  const gone = named.filter((p) => !imageServed(game, p)).length;
  return gone ? `${gone} of ${named.length} picture files are gone from the game folder` : undefined;
}

const metricValue = (v: unknown): number | string | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : undefined;

/** A note that tells of loss is the area's `damage` as well: the same sentence, never a second wording. */
const lost = (words: string | undefined): { note?: string; damage?: string } => (words ? { note: words, damage: words } : {});

function inventoryArea(game: FloorGame, inv: Inventory): Area {
  return {
    id: inv.id, group: KIND_GROUP[inv.kind ?? ''] ?? 'assets', label: inv.label, state: 'measured',
    metrics: [{ label: inv.label, value: inv.items.length, breakdown: tally(inv.items, (i) => itemState(game, i)) }],
    // `na` items count in the breakdown but are not listed as work (the plan's items are done / partial / todo).
    items: inv.items.flatMap((x) => (x.state === 'na' ? [] : [compact({ name: x.name, state: itemState(game, x) as Exclude<ReturnType<typeof itemState>, 'na'>, act: x.act, note: trunc(x.note, 4000), image: imagePath(game, x.image) })])),
    source: `status snapshot production.inventory[${inv.id}]`,
    ...lost(goneCount(game, inv.items.map((x) => x.image))),
  };
}

/** The decisions a room lists, by state. The room shows one card for each of them, so the plan and the room agree. */
function decisionsOf(snap: StatusSnapshot, room: string, label: string, reviewed: ReadonlySet<string>): Area['decisions'] {
  const ids = dimensionsOf(room, Object.keys(snap.dimensions)), states = ids.map((k) => snap.dimensions[k].state);
  if (!states.length) return undefined;
  const counts = tally(states, (s) => s), settled = states.filter(isSettled).length;
  const names = ids.flatMap((k) => (snap.dimensions[k].failing ?? []).filter((name) => !reviewed.has(checkKey(k, name))).map((name) => name.slice(0, 600)));
  const failing = names.length ? { failing: { names: names.slice(0, 8), ...(names.length > 8 ? { total: names.length } : {}) } } : {};
  return { area: label, status: settled === states.length ? 'done' : settled ? 'partial' : 'open', counts, dimensions: states.length, ...failing };
}

/** Decision-only areas: id, group, label, the dimensions that decide it (first is the home), why it has no number (`designNote` says how far the design is). */
const DECISION_AREAS: readonly { id: string; group: string; label: string; dims: readonly string[]; note: string }[] = [
  { id: 'economy', group: 'story', label: 'Economy / progression', dims: ['systems.economy', 'play.progression'], note: 'nothing counts the economy yet' },
  { id: 'combat', group: 'gameplay', label: 'Combat system', dims: ['systems.combat'], note: 'nothing counts it yet' },
  { id: 'controls', group: 'gameplay', label: 'Movement / controls', dims: ['play.input', 'play.verbs', 'play.camera'], note: 'the key bindings are not counted yet' },
  { id: 'ai-difficulty', group: 'gameplay', label: 'AI and difficulty', dims: ['play.difficulty', 'systems.ai'], note: 'nothing tests it yet' },
  { id: 'saving', group: 'gameplay', label: 'Saving', dims: ['systems.save'], note: 'nothing counts it yet' },
];

/** How far the design of a room without figures is: only a settled decision is called decided. */
function designNote(d: Area['decisions'], why: string): string {
  const of = d?.dimensions ?? 0;
  const settled = Object.entries(d?.counts ?? {}).reduce((n, [s, x]) => n + (isSettled(s as DecisionState) ? x : 0), 0);
  const lead = !settled ? (d?.counts.proposed ? 'Proposed, not decided yet' : 'Not decided yet')
    : settled < of ? `Decided on paper in part (${settled} of ${of})` : 'Decided on paper';
  return `${lead}; ${why}`;
}

function decisionArea(snap: StatusSnapshot, d: (typeof DECISION_AREAS)[number], reviewed: ReadonlySet<string>): Area | undefined {
  const states = d.dims.map((k) => snap.dimensions[k]?.state).filter((s): s is NonNullable<typeof s> => !!s);
  if (!states.length) return undefined;
  if (states.every((s) => s === 'na')) {
    return { id: d.id, group: d.group, label: d.label, state: 'not-in-genre', metrics: [], note: 'Decided: this game does not have it', source: `status dimensions ${d.dims.join(', ')} (not applicable)` };
  }
  const decisions = decisionsOf(snap, d.id, d.label, reviewed);
  return { id: d.id, group: d.group, label: d.label, state: 'decision-only', metrics: [], ...(decisions ? { decisions } : {}), note: designNote(decisions, d.note), source: `status dimensions ${d.dims.join(', ')}` };
}

export function snapshotAreas(game: FloorGame): Area[] {
  const snap = game.snapshot;
  const prod = snap?.production;
  const out: Area[] = [];
  const inv = prod?.inventory ?? [];
  // equipment first, then story, then the rest (the stager's order within groups follows the snapshot's).
  for (const g of ['equipment', 'story', 'assets']) for (const i of inv) if ((KIND_GROUP[i.kind ?? ''] ?? 'assets') === g) out.push(inventoryArea(game, i));

  if (prod?.acts.length) {
    const read = proofReader(game);
    const acts = prod.acts.map((a) => ({ id: a.id, label: a.label, beats: (a.beats ?? []).length, byState: tally(a.beats ?? [], (b) => claimState(b, read)) }));
    const all = prod.acts.flatMap((a) => a.beats ?? []);
    out.push({
      id: 'acts', group: 'story', label: 'Story acts and beats', state: 'measured',
      metrics: [{ label: 'acts', value: acts.length }, { label: 'beats', value: all.length, breakdown: tally(all, (b) => claimState(b, read)) }],
      perAct: acts, source: 'status snapshot production.acts',
    });
  }

  const ledger = questLedger(game);
  if (ledger) {
    // The lines the Quests room counts, with the voices its rows and pages read (`l2/questVoice`).
    const docs = questDocs(game).filter((d) => ledger.quests.some((q) => q.questId === d.id));
    const written = docs.flatMap((d) => d.lines.map((l) => ({ quest: d.id, line: l.id })));
    const said = questVoices(game);
    const voices = countVoices((written.length ? written : voiceLines(game).map((l) => ({ quest: l.questId, line: l.lineId }))).map((x) => said.line(x.quest, x.line)));
    out.push({
      id: 'quests', group: 'story', label: 'Quests', state: ledger.quests.length ? 'measured' : 'partial',
      metrics: [
        { label: 'authored quests', value: ledger.quests.length, breakdown: tally(ledger.quests, (q) => q.act ?? undefined) },
        ...(voices.lines ? [{ label: 'dialogue lines', value: voices.lines, breakdown: { final: voices.final, ...(voices.approved ? { [voices.unplaced ? 'approved' : 'approved, not in the game']: voices.approved } : {}), ...(voices.outdated ? { 'approval no longer counts': voices.outdated } : {}), recorded: voices.recorded, temporary: voices.temporary, [voices.unsearched ? 'not known' : 'not recorded']: voices.none }, note: voiceProgress(voices).text }] : []),
      ],
      note: voices.lines ? 'Dialogue and voice are shown inside Quests' : undefined,
      source: `quest ledger (GET /api/games/${ledger.gameId}/quests) + the voices of its lines (read/l2/questVoice)`,
    });
  } else if (questLedgerId(game)) {
    out.push({ id: 'quests', group: 'story', label: 'Quests', state: 'no-source', metrics: [], ...lost('The game\u2019s quest files could not be read, so nobody can say how many quests there are') });
  }

  const lore = storedLore(game);
  if (lore) {
    const c = lore.lore.counts;
    const cells = c.characters.facets.cells + c.places.facets.cells + c.factions.facets.cells;
    const done = c.characters.facets.all.done + c.places.facets.all.done + c.factions.facets.all.done;
    const started = c.characters.facets.all.partial + c.places.facets.all.partial + c.factions.facets.all.partial;
    const missing = c.characters.facets.all.missing + c.places.facets.all.missing + c.factions.facets.all.missing;
    const entries = c.characters.total + c.places.total + c.factions.total + c.threads.total;
    const pct = cells ? Math.round((100 * done) / cells) : 0;
    out.push({
      id: 'codex', group: 'story', label: 'Lore', state: 'measured',
      // The prototype's lore-l0: measured from the lore document (what it says, not what is built); the written share
      // is written facets over all facet cells. Not written = the document says it is absent; a facet nobody has read
      // for is not known, and never counts as absent.
      note: `${pct}% of details written (${done} of ${cells}, ${started} started); ${c.gaps.total} holes. Measured from the lore document: what it says, not what is built`,
      metrics: [
        { label: 'lore entries', value: entries, breakdown: { characters: c.characters.total, places: c.places.total, factions: c.factions.total, threads: c.threads.total } },
        { label: 'details written', value: cells ? Math.round((100 * done) / cells) : 0, unit: '%', of: cells, breakdown: { written: done, started, 'not written': missing, 'not known': Math.max(0, cells - done - started - missing) } },
        { label: 'holes', value: c.gaps.total },
      ],
      source: `lore written by ${lore.by} (setLore, ${lore.at}): ${c.characters.total} characters, ${c.places.total} places, ${c.threads.total} threads, ${c.factions.total} factions; ${c.gaps.total} holes`,
    });
  } else if (loreBroken(game) || ((snap || out.length) && !catalogsOf(game).some((c) => c.catalogId === 'codex' && c.entityCount !== 0))) {
    // Records in a `codex` catalog keep that room: an empty lore room would only take its place.
    out.push({ id: 'codex', group: 'story', label: 'Lore', state: 'no-source', metrics: [], ...(loreBroken(game) ? lost(LORE_BROKEN) : { note: 'No agent has read this game\u2019s story documents yet' }) });
  }
  const achievements = achievementsArea(prod?.achievements, proofReader(game));
  if (achievements) out.push(achievements);

  if (prod?.characters.length) {
    const cs = prod.characters;
    const facet = (f: string) => {
      const items = cs.flatMap((c) => (c.facets as Record<string, { items?: { state: string; proof?: string }[] } | undefined> | undefined)?.[f]?.items ?? []);
      return items.length ? [{ label: `${f} items`, breakdown: tally(items, (i) => claimState(i, proofReader(game))) }] : [];
    };
    out.push({
      id: 'characters', group: 'assets', label: 'Characters', state: 'measured',
      metrics: [{ label: 'characters', value: cs.length }, ...facet('visual'), ...facet('animation'), ...facet('sound')],
      roster: cs.map((c) => ({ ...compact({ id: c.id, name: c.name, role: c.role, image: imagePath(game, c.image) }), acts: c.acts ?? [] })),
      ...lost(goneCount(game, cs.map((c) => c.image))),
      source: 'status snapshot production.characters',
    });
  }

  const combat = combatTables(game);
  if (combat) {
    const enemies = combat.tables.enemies ?? [];
    // Graded by the register's checks, as the room's rows and the enemy's page are; an enemy it does not list is unknown.
    const reg = enemyTables(game)?.sibling('enemy_register');
    const far = tally(enemies, (e) => { const st = enemyCoverage(reg, String(e.values.id ?? ''))?.state ?? 'unknown'; return st === 'missing' ? 'todo' : st; });
    if (enemies.length) out.push({ id: 'enemies', group: 'assets', label: 'Enemies', state: 'measured', metrics: [{ label: 'combat-lab enemies', unit: 'enemies', value: enemies.length, ...(far.unknown === enemies.length ? {} : { breakdown: far }) }], note: far.unknown === enemies.length ? 'Nothing checks how far each enemy is yet' : 'Each enemy goes through the same list of checks', source: `combat lab (GET /api/games/${combat.gameId}/combat-lab) tables.enemies` });
    else if (combat.unread.has('enemies')) out.push({ id: 'enemies', group: 'assets', label: 'Enemies', state: 'no-source', metrics: [], ...lost('The game\u2019s enemy table could not be read, so nobody can say how many enemies there are'), source: `combat lab (GET /api/games/${combat.gameId}/combat-lab) tables.enemies` });
    const powers = combat.tables.powers ?? [];
    const melee = combat.tables.melee ?? [];
    if (powers.length + melee.length) {
      // A table that can not be read has no count: never zero.
      const metrics = [['powers', 'powers', powers] as const, ['melee', 'melee moves', melee] as const]
        .filter(([key]) => !combat.unread.has(key)).map(([, label, rows]) => ({ label, value: rows.length, counts: 'moves' }));
      const short = combat.unread.has('powers') ? 'powers' : combat.unread.has('melee') ? 'close-combat' : undefined;
      out.push({ id: 'abilities', group: 'gameplay', label: 'Abilities', state: 'measured', metrics, ...(short ? lost(`The game\u2019s ${short} table could not be read, so its moves are not counted`) : {}), source: `combat lab (GET /api/games/${combat.gameId}/combat-lab) tables.powers + tables.melee` });
    } else if (combat.unread.has('powers') || combat.unread.has('melee')) {
      out.push({ id: 'abilities', group: 'gameplay', label: 'Abilities', state: 'no-source', metrics: [], ...lost('The game\u2019s powers or close-combat table could not be read, so nobody can say how many moves there are'), source: `combat lab (GET /api/games/${combat.gameId}/combat-lab) tables.powers + tables.melee` });
    }
  }

  if (!snap) return out;
  const reviewed = reviewedChecks(game);
  for (const d of DECISION_AREAS) {
    if (out.some((a) => a.id === d.id)) continue;
    const a = decisionArea(snap, d, reviewed);
    const eco = d.id === 'economy' ? prod?.economy ?? [] : [];
    if (a && eco.length && a.state === 'decision-only') {
      const valued = eco.filter((e) => e.value !== undefined).length;
      a.note = `${eco.length} items read from the decisions, ${valued} with a stated value; nothing counts the economy itself yet`;
    }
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

  const vision = decisionsOf(snap, 'vision', 'Vision', reviewed);
  out.push({
    id: 'vision', group: 'core', label: 'Vision', state: 'measured', metrics: [],
    ...(vision ? { decisions: vision } : {}),
    allAreas: snap.areas.map((a) => ({ id: a.id, label: a.label, dimensions: a.dimensions, counts: a.counts, status: a.status })),
    source: 'status snapshot areas',
  });
  return out;
}
