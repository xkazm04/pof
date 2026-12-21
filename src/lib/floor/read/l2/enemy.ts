/**
 * Enemy pages: one combat sheet per row of the game's enemies table (the rows of the Enemies room), read from the raw
 * table and the tables beside it (`enemyTables`). Pictures and clips are registered files of the row; a kind that has
 * none borrows the picture of the character page that covers it, and says so. That character page is linked, so the
 * two pages of one enemy point at each other instead of repeating each other.
 */
import path from 'node:path';
import type { MediaItem } from '@/lib/floor/types';
import { compact, trunc } from '../derive';
import { arr, obj, str } from './catalog';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import type { L2Family } from './family';
import { mediaItems, mediaOf, snapshotImage, some } from './media';
import { enemyTables, num, type EnemyTables, type Raw } from './enemyTables';
import { attacksOf, figuresOf } from './enemyAttacks';
import { appearancesOf } from './enemyPlaces';
import { enemyName, plainDoc, plainNote, traitsOf, wordsOf } from './enemyWords';

const NODE = 'enemies';
const STAGES = ['animation', 'attack', 'ingame', 'impact', 'concept', ''] as const;

type Character = NonNullable<NonNullable<L2Ctx['game']['snapshot']>['production']>['characters'][number];

/** The character record that covers this enemy: every word of the enemy's id is in the record's name and role. */
export function characterOf(characters: readonly Character[], id: string): Character | undefined {
  const words = id.toLowerCase().split('_');
  return characters.find((c) => {
    const text = `${c.name} ${c.role ?? ''}`.toLowerCase();
    return words.every((w) => new RegExp(`\\b${w.replace(/[^a-z0-9]/g, '')}`).test(text));
  });
}

function defenceOf(row: Raw) {
  const ignore = new Set(arr(row.plate_ignore).map(str));
  const types = Object.entries(obj(row.resist) ?? {}).flatMap(([type, v]) => {
    const mult = num(v);
    return mult === undefined ? [] : [compact({ type: wordsOf(type), mult, ignoresPlate: ignore.has(type) || undefined })];
  }).sort((a, b) => b.mult - a.mult);
  const front = num(row.shield_front_mult);
  const plated = front !== undefined && front !== 1;
  if (!types.length && !plated && num(row.rear_mult) === undefined) return undefined;
  // The game's schema: an absent arc is the riot shield's 120 degrees.
  return compact({ front: plated ? front : undefined, arcDeg: plated ? num(row.shield_arc_deg) ?? 120 : undefined, rear: num(row.rear_mult), types });
}

const CHECK: Readonly<Record<string, string>> = { pass: 'done', waived: 'waived', fail: 'todo' };

/** The register's stages in plain words; a stage this list does not know keeps the register's own title. */
const CHECK_TITLE: Readonly<Record<string, string>> = {
  data: 'Its numbers are set', behaviour: 'Moves in a way of its own', sheets: 'Walk, run, attack and fall are drawn', facings: 'Drawn from every side',
  hit_react: 'Reacts to every weapon', deaths_by_type: 'A death for every damage type', fatality: 'A finishing kill of its own', audio: 'An attack sound of its own',
  silhouette: 'Known by its outline alone', dots: 'Known by its movement alone', tells: 'The warning can be seen', ttk_band: 'The choice of weapon matters',
  react_matrix: 'Every reaction has been scored', feet_scale: 'Feet stay planted, size is right',
};

function register(t: EnemyTables, id: string): { art?: string; status?: string; checks?: object[] } {
  const reg = t.sibling('enemy_register');
  const kind = arr(reg?.kinds).map(obj).find((k) => str(k?.id) === id);
  if (!kind) return {};
  const stages = obj(kind.stages) ?? {};
  const checks = arr(reg?.stages).map(obj).flatMap((s) => {
    const sid = str(s?.id), rec = sid ? obj(stages[sid]) : undefined, state = str(rec?.state);
    return sid && state ? [compact({ id: sid, title: CHECK_TITLE[sid] ?? str(s?.title) ?? wordsOf(sid), state: CHECK[state] ?? state, note: plainNote(str(rec?.reason) ?? str(rec?.note)) })] : [];
  });
  return { art: str(kind.art), status: str(kind.status), checks: some(checks) };
}

/**
 * The enemy's own registered files; else its own drawing sheet, which the game keeps beside the picture of its group
 * under the art name the register gives; else the group's picture, said to be the group's.
 */
function pictures(ctx: L2Ctx, id: string, art: string | undefined, c: Character | undefined): { media?: MediaItem[]; mediaNote?: string } {
  const own = STAGES.flatMap((s) => mediaItems(ctx.game, mediaOf(ctx.media, NODE, id, s)));
  if (own.length) return { media: own };
  const from = `status snapshot production.characters[${c?.id ?? ''}].image`;
  const shared = c ? snapshotImage(ctx.game, c.image, c.name, from) : undefined;
  if (!shared) return { mediaNote: 'No picture or clip of this enemy is registered with Poof yet.' };
  const sheet = art ? snapshotImage(ctx.game, { path: path.posix.join(path.posix.dirname(shared.path), `${art}.png`) }, `${enemyName(id)}: drawing sheet`, `${from}, the file beside it named by the enemy register`) : undefined;
  return sheet
    ? { media: [sheet], mediaNote: 'Its drawing sheet from the game: each row a pose, each column a direction. No clip has been cut from it yet.' }
    : { media: [shared], mediaNote: `No picture or clip of this enemy alone is registered. This one stands for the whole group \u201C${c?.name}\u201D.` };
}

/** The game's schema says whether the answers to the player's hands run only behind a switch. */
function reactsNeedSwitch(t: EnemyTables): boolean {
  const props = obj(obj(obj(obj(obj(t.sibling('../schemas/enemies.schema')?.properties)?.archetypes)?.items)?.properties)?.reacts);
  return /^--[\w-]+=on\b/.test(str(props?.description) ?? '');
}

function build(ctx: L2Ctx, t: EnemyTables, row: Raw): L2Entry {
  const id = str(row.id) ?? '';
  const c = characterOf(ctx.game.snapshot?.production?.characters ?? [], id);
  const playerHp = num(obj(t.sibling('combat')?.rivet)?.hp);
  const body = str(row.body);
  const { art, ...reg } = register(t, id);
  const item = asItem(`enemy/${id}`, compact({
    kind: 'enemy', l1: { node: NODE, id, name: enemyName(id) }, title: enemyName(id), subtitle: trunc(plainDoc(str(row.doc)), 600),
    body: body ? wordsOf(body) : undefined, tier: num(row.tier),
    ...reg, ...pictures(ctx, id, art, c),
    figures: figuresOf(t, row, playerHp), attacks: attacksOf(t, row),
    traits: some(traitsOf(row, t.squad, reactsNeedSwitch(t)).map((x) => compact({ ...x }))),
    defence: defenceOf(row), appearances: some(appearancesOf(t, row)), playerHp,
    links: c ? [{ kind: 'character', key: c.id, desc: 'Character page: looks, clips and voice' }] : undefined,
    sources: [
      `${t.file} archetypes[id=${id}], weapons, squad (game folder of ${t.gameId})`,
      'Beside it: combat.json, new_foes.json, prologue_stage.json, gauntlet.json, arena.json, enemy_waves.json, enemy_register.json',
      ...(str(row.doc) ? [`Row note: ${trunc(str(row.doc), 3000)}`] : []),
    ],
  }));
  return { kind: 'enemy', key: id, from: { node: NODE, id }, item };
}

export const enemyFamily: L2Family = {
  kinds: ['enemy'],
  index: ({ game }) => (enemyTables(game)?.rows ?? []).map((r) => {
    const id = str(r.id) ?? '';
    return { kind: 'enemy', key: id, from: { node: NODE, id } };
  }),
  page: (ctx, _kind, key) => {
    const t = enemyTables(ctx.game);
    const row = t?.rows.find((r) => str(r.id) === key);
    return t && row ? build(ctx, t, row) : null;
  },
};
