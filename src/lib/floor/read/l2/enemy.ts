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
import { enemyCoverage } from './enemyChecks';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import type { L2Family } from './family';
import { mediaItems, mediaOf, snapshotImage, some } from './media';
import { enemyTables, num, type EnemyTables, type Raw } from './enemyTables';
import { attacksOf, figuresOf } from './enemyAttacks';
import { appearancesOf } from './enemyPlaces';
import { enemyName, plainDoc, traitsOf, wordsOf } from './enemyWords';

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

/** The checks as the room read them before `enemyCoverage` (`todo` for Missing); goes when the room has switched. */
export function register(t: EnemyTables, id: string): { art?: string; status?: string; checks?: object[] } {
  const c = enemyCoverage(t.sibling('enemy_register'), id);
  return c ? { art: c.art, status: c.status, checks: c.checks.map((x) => compact({ id: x.id, title: x.title, state: x.state === 'missing' ? 'todo' : x.state, note: x.reason })) } : {};
}

/** Where the game keeps the drawing sheets its enemies are cut from, seen from the tables folder; the finer pitch first. */
const SHEETS = ['../../features/characters/art/view/p70', '../../features/characters/art/view/p55'] as const;

/** The attack as the game draws it: the sheet file named by the register's art name, straight from the game folder. */
function gameSheet(ctx: L2Ctx, t: EnemyTables, id: string, art: string): MediaItem | undefined {
  for (const move of ['attack', 'strike']) for (const dir of SHEETS) {
    const file = path.posix.join(path.posix.dirname(t.file.replace(/\\/g, '/')), dir, `${art}_${move}.png`);
    const m = snapshotImage(ctx.game, { path: file }, `${enemyName(id)}: attack drawings`, `${file}, named by the enemy register`);
    if (m) return m;
  }
  return undefined;
}

/**
 * The enemy's own registered files; else its own drawing sheet, beside the picture of its group under the art name the
 * register gives, or in the game folder where the game cuts its enemies from; else the group's picture, said to be so.
 */
function pictures(ctx: L2Ctx, t: EnemyTables, id: string, art: string | undefined, c: Character | undefined): { media?: MediaItem[]; mediaNote?: string } {
  const own = STAGES.flatMap((s) => mediaItems(ctx.game, mediaOf(ctx.media, NODE, id, s)));
  if (own.length) return { media: own };
  const from = `status snapshot production.characters[${c?.id ?? ''}].image`;
  const shared = c ? snapshotImage(ctx.game, c.image, c.name, from) : undefined;
  const beside = shared && art ? snapshotImage(ctx.game, { path: path.posix.join(path.posix.dirname(shared.path), `${art}.png`) }, `${enemyName(id)}: drawing sheet`, `${from}, the file beside it named by the enemy register`) : undefined;
  if (beside) return { media: [beside], mediaNote: 'Its drawing sheet from the game: each row a pose, each column a direction. No clip has been cut from it yet.' };
  const sheet = art ? gameSheet(ctx, t, id, art) : undefined;
  if (sheet) return { media: [sheet], mediaNote: 'Its attack as the game draws it: each row a moment, each column a direction. No clip has been cut from it yet.' };
  if (shared) return { media: [shared], mediaNote: `No picture or clip of this enemy alone is registered. This one stands for the whole group \u201C${c?.name}\u201D.` };
  return { mediaNote: 'No finished drawing sheet of this enemy is in the game folder, and no picture or clip of it is registered with Poof.' };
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
  const cover = enemyCoverage(t.sibling('enemy_register'), id);
  const item = asItem(`enemy/${id}`, compact({
    kind: 'enemy', l1: { node: NODE, id, name: enemyName(id) }, title: enemyName(id), subtitle: trunc(plainDoc(str(row.doc)), 600),
    body: body ? wordsOf(body) : undefined, tier: num(row.tier),
    status: cover?.status, coverage: cover ? { state: cover.state, done: cover.done, total: cover.total, next: cover.next } : undefined,
    checks: cover?.checks.map(({ reason, ...x }) => compact({ ...x, note: reason })),
    ...pictures(ctx, t, id, cover?.art, c),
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
