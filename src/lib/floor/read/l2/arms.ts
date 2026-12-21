/**
 * Weapon, ability and spell pages (port of the prototype's `weapon` / `ability` / `spell` entries): stats and the
 * pipeline read left to right, stats, concept, look in game, look equipped, attack, impact.
 *
 *  - snapshot games: every item of an inventory group of kind `weapons` is a weapon row (`<group>-<n>`); its stats are
 *    the combat lab's weapons row of the same id (the name lowercased, brackets dropped: `Gloria (nail gun)` ->
 *    `gloria`), read from the game's combat-lab tables when the game (or a built-in game bound to the same folder)
 *    declares one. Abilities are the combat lab's powers (`power:<id>`) and melee moves (`melee:<id>`).
 *  - catalog games: catalog `items` rows whose type is Weapon, and the `spellbook` (step artifacts + seed values).
 * Pictures and clips are registered files only (stage keys `concept`, `ingame`, `equipped`, `attack`, `impact`); a
 * stage with nothing registered is `unknown` (nothing measures it), never `missing`.
 */
import type { InventoryGroup } from '@pof-std/contracts';
import type { Stage } from '@/lib/floor/types';
import { gameRootFor } from '@/lib/games/gameRoot';
import { builtInGame } from '@/lib/games/registry';
import { readCombatLab } from '@/lib/games/combatLab/readCombatLab';
import type { CombatTable, CombatTableKey } from '@/lib/games/combatLab/combatTypes';
import { compact, itemCoverage, rowId, trunc } from '../derive';
import type { FloorGame } from '../game';
import { asItem, titleOf, type L2Ctx, type L2Entry } from './entry';
import { arr, catalogEntities, gameCatalogs, obj, scalars, stepArtifact, str } from './catalog';
import { openBecause, stepReader } from './stepGrade';
import { mediaItems, mediaOf, snapshotImage, some, someKeys, stage } from './media';
import { plainNote } from './noteWords';
import { writer } from './written';

type Values = Record<string, string | number | boolean>;

/** The combat-lab tables of the game, read from the game root of the first id in `dataIds` that declares a lab. */
export function combatTables(game: FloorGame): { tables: Partial<Record<CombatTableKey, CombatTable>>; from?: string } {
  for (const id of game.dataIds) {
    const cfg = builtInGame(id)?.combatLab;
    const root = cfg ? gameRootFor(id) : null;
    if (!cfg || !root) continue;
    const read = readCombatLab(id, cfg, [{ id: 'main', label: 'game root (main)', root }], [], 'main', game.now);
    const tables: Partial<Record<CombatTableKey, CombatTable>> = {};
    for (const t of read.tables) if (t.state === 'ok') tables[t.key] = t;
    return { tables, from: id };
  }
  return { tables: {} };
}

const weaponKey = (name: string) => name.toLowerCase().replace(/\(.*\)/, '').trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

const MEDIA_STAGES: readonly (readonly [string, string])[] = [
  ['concept', 'Art concept'], ['ingame', 'Look in game'], ['equipped', 'Look equipped'], ['attack', 'Attack animation (GIF)'], ['impact', 'Impact reactions (GIFs)'],
];

function mediaStages(ctx: L2Ctx, node: string, id: string, overrides: Partial<Record<string, Stage>> = {}, extra: Partial<Record<string, ReturnType<typeof snapshotImage>[]>> = {}): Stage[] {
  return MEDIA_STAGES.map(([key, label]) => {
    if (overrides[key]) return overrides[key] as Stage;
    const media = [...mediaItems(ctx.game, mediaOf(ctx.media, node, id, key)), ...(extra[key] ?? [])].filter((m) => m !== undefined);
    return stage(key, label, media.length ? 'done' : 'unknown', {
      media, note: media.length ? (key === 'concept' ? 'Concept art is not the in-game look.' : undefined) : 'Nothing is attached here, and whether it was made is not recorded.',
      source: media.length ? 'registered files (importAssets media)' : `registered files (importAssets media, stage ${key}): none`,
    });
  });
}

function snapshotWeapon(ctx: L2Ctx, g: InventoryGroup, i: number, rows: Map<string, Values>, tableFrom: string | undefined): L2Entry {
  const it = g.items[i];
  const id = rowId.inventory(g.id, i);
  const w = rows.get(weaponKey(it.name));
  const stats = w ? scalars(w) : undefined;
  const words = writer();
  const note = words.say('Note', it.note, (t) => (/^\w+_\w+/.test(t) ? undefined : plainNote(t)));
  const pic = snapshotImage(ctx.game, it.image, 'In-game picture (the snapshot item\'s image)', `status snapshot production.inventory[${g.id}].items[${i}].image`);
  const statsStage = stage('stats', 'Stats', w ? (w.enabled === false ? 'partial' : 'done') : 'unknown', {
    source: w ? `combat-lab weapons table (${tableFrom}) id ${String(w.id)}` : 'combat-lab weapons table',
    note: w ? (w.enabled === false ? 'This weapon is switched off in the game.' : undefined) : 'The game\u2019s combat tables have no row for this weapon.',
  });
  const ingame = mediaItems(ctx.game, mediaOf(ctx.media, g.id, id, 'ingame'));
  // A registered copy of the snapshot's own file is the same picture: it is shown once.
  const extra = pic && !ingame.some((m) => m.from.replace(/\\/g, '/').endsWith(pic.path)) ? pic : undefined;
  const ingameStage = ingame.length || pic
    ? undefined
    : stage('ingame', 'Look in game', itemCoverage(it.state), { note: trunc(`No picture is attached yet.${note ? ` ${note}` : ''}`, 4000), source: `status snapshot production.inventory[${g.id}].items[${i}].state = ${it.state}` });
  const about = words.about('What it is', str(w?.doc));
  const pipeline = words.stages([statsStage, ...mediaStages(ctx, g.id, id, ingameStage ? { ingame: ingameStage } : {}, { ingame: [extra] })]);
  const item = asItem('arms', compact({
    kind: 'weapon', l1: { node: g.id, id, name: it.name }, weaponId: w ? String(w.id) : undefined, about, note, state: it.state,
    stats, statsSource: w ? `combat-lab weapons table (${tableFrom})` : undefined,
    pipeline, asWritten: some(words.asWritten),
  }));
  return { kind: 'weapon', key: id, from: { node: g.id, id }, item };
}

function ability(ctx: L2Ctx, prefix: 'power' | 'melee', v: Values, tableFrom: string): L2Entry {
  const aid = String(v.id);
  const id = `${prefix}:${aid}`;
  const node = 'abilities';
  const words = writer();
  const about = words.about('What it is', str(v.doc));
  const pipeline = words.stages([stage('stats', 'Stats', 'done', { source: `combat-lab ${prefix === 'power' ? 'powers' : 'melee'} table` }), ...mediaStages(ctx, node, id)]);
  const item = asItem('arms', compact({
    kind: 'ability', l1: { node, id, name: titleOf(aid) }, abilityId: aid, group: str(v.group),
    stats: scalars(v), statsSource: `combat-lab ${prefix === 'power' ? 'powers' : 'melee'} table (${tableFrom})`,
    about: about ? about.charAt(0).toUpperCase() + about.slice(1) : undefined, pipeline, asWritten: some(words.asWritten),
  }));
  return { kind: 'ability', key: id, from: { node, id }, item };
}

function catalogArms(catalogId: 'items' | 'spellbook'): L2Entry[] {
  const out: L2Entry[] = [];
  const read = stepReader(catalogId);
  for (const e of catalogEntities(catalogId)) {
    const d = obj(e.data) ?? {};
    if (catalogId === 'items' && str(d.type) !== 'Weapon') continue;
    const src = (step: string) => `pipeline_artifacts ${catalogId}/${e.id} "${step}"`;
    const a = (step: string) => stepArtifact(catalogId, e.id, step);
    const steps = read(e.id);
    const icon = (label: string) => {
      const g = steps.at('Icon 2D Art');
      const yes = 'The icon was produced; no picture of it is attached to the game.';
      return stage('ingame', label, g.state, { source: src('Icon 2D Art'), note: g.state === 'missing' ? 'No icon has been made.' : g.verdict?.passed === false ? `${yes} ${openBecause(g)}` : yes });
    };
    /** The numbers stand as the step that set them stands; without one they are the catalog's starting values. */
    const statsStage = (step: string) => {
      const g = steps.at(step);
      return stage('stats', 'Stats', g.state === 'done' ? 'done' : 'partial', {
        source: src(step), note: g.state === 'missing' ? 'Starting values only; nobody has set its numbers yet.' : g.state === 'partial' ? openBecause(g) : undefined,
      });
    };
    /** A stage its production has no step for is unknown, never missing: nothing could have reported it. */
    const planned = (key: string, label: string, step: string, yes: string, no: string, what: string) => {
      const x = a(step);
      return !steps.measures(step) ? stage(key, label, 'unknown', { note: `Its production has no ${what} step, so nothing measures this.`, source: `pipeline ${catalogId}: no such step` })
        : stage(key, label, x ? 'partial' : 'missing', { note: x ? yes : no, source: `${src(step)} ${x?.status ?? 'none'}` });
    };
    const seedStats = Object.fromEntries(arr(d.stats).map((x) => obj(x)).filter((x): x is Record<string, unknown> => !!x && typeof x.label === 'string').map((x) => [String(x.label), x.value]));
    if (catalogId === 'items') {
      const attr = a('Attributes');
      const item = asItem('arms', compact({
        kind: 'weapon', l1: { node: 'items', id: e.id, name: e.name }, subtype: str(d.subtype), rarity: str(d.rarity),
        stats: someKeys(scalars(obj(obj(attr?.data)?.stats) ?? seedStats)), statsSource: attr ? src('Attributes') : `seed items/${e.id} stats (seed values)`,
        pipeline: [
          statsStage(attr ? 'Attributes' : 'Damage / Implicit'),
          planned('concept', 'Art concept', 'Concept 2D Art', 'Concept art was produced; no picture of it is attached to the game.', 'No concept art has been made.', 'concept art'),
          icon('Look in game'),
          stage('equipped', 'Look equipped / 3D', a('3D Mesh') ? 'partial' : 'missing', { source: src('3D Mesh'), note: a('3D Mesh') ? 'The 3D model step has run; nothing shows it held in a hand.' : 'No 3D model has been made.' }),
          planned('attack', 'Attack animation (GIF)', 'Animations', 'The clips are listed; there are no frames to show.', 'No animation has been made.', 'animation'),
          planned('impact', 'Impact reactions (GIFs)', 'VFX', 'The effect is specified; there are no frames to show.', 'No impact effect has been made.', 'effect'),
        ],
        steps: steps.all,
      }));
      out.push({ kind: 'weapon', key: e.id, from: { node: 'items', id: e.id }, item });
    } else {
      const bal = obj(obj(a('Balance')?.data)?.balance);
      const words = writer();
      const about = words.about('What it is', str(d.description));
      const item = asItem('arms', compact({
        kind: 'spell', l1: { node: 'spellbook', id: e.id, name: e.name }, element: str(d.element), tier: str(d.tier), spellKind: str(d.category), about, asWritten: some(words.asWritten),
        stats: someKeys(scalars({ damage: d.damage, manaCost: d.manaCost, cooldown: d.cooldown, ...(bal ? { hitDPS: bal.hitDPS, sustainedDPS: bal.sustainedDPS, tierTarget: bal.tierTarget } : {}) })),
        statsSource: bal ? `seed spellbook + ${src('Balance')}` : 'seed spellbook (seed values)',
        pipeline: [
          statsStage('Balance'),
          planned('concept', 'Art concept', 'Concept 2D Art', 'Concept art was produced; no picture of it is attached to the game.', 'No concept art has been made.', 'concept art'),
          icon('Icon'),
          stage('equipped', 'Look equipped', 'n/a', { note: 'A spell is not held or worn.' }),
          planned('attack', 'Cast animation (GIF)', 'Animation', 'The cast is specified; there are no frames to show.', 'No cast animation has been made.', 'animation'),
          planned('impact', 'Impact (GIFs)', 'VFX', 'The effect is specified; there are no frames to show.', 'No impact effect has been made.', 'effect'),
        ],
        steps: steps.all,
      }));
      out.push({ kind: 'spell', key: e.id, from: { node: 'spellbook', id: e.id }, item });
    }
  }
  return out;
}

export function armsPages(ctx: L2Ctx): L2Entry[] {
  const out: L2Entry[] = [];
  const groups = (ctx.game.snapshot?.production?.inventory ?? []).filter((g) => g.kind === 'weapons');
  const needLab = groups.length > 0 || ctx.game.dataIds.some((id) => builtInGame(id)?.combatLab);
  const lab = needLab ? combatTables(ctx.game) : { tables: {} as Partial<Record<CombatTableKey, CombatTable>> };
  const rowsOf = (k: CombatTableKey) => (lab.tables[k]?.rows ?? []).map((r) => r.values).filter((v) => v.id !== undefined);
  const weapons = new Map(rowsOf('weapons').map((v) => [String(v.id), v]));
  for (const g of groups) g.items.forEach((_, i) => out.push(snapshotWeapon(ctx, g, i, weapons, lab.from)));
  // Abilities belong to a game with a status (its L1 room); a lab without one has no Floor Plan room to open from.
  if (lab.from && ctx.game.snapshot) {
    for (const v of rowsOf('powers')) out.push(ability(ctx, 'power', v, lab.from));
    for (const v of rowsOf('melee')) out.push(ability(ctx, 'melee', v, lab.from));
  }
  const cats = gameCatalogs(ctx.game);
  if (cats.has('items')) out.push(...catalogArms('items'));
  if (cats.has('spellbook')) out.push(...catalogArms('spellbook'));
  return out;
}
