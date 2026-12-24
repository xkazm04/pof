/**
 * Server-only: what a read of the shared database stood on, and whether that has changed. A kept answer
 * (`@/lib/floor/read/deps`) asks both, so a write voids only the answers that read what it wrote.
 *
 * **What was read** is taken from the statements that ran (`watchReads`, on the connection of `@/lib/db`), never from a
 * list somebody keeps: a new query in a reader is seen by itself. A plain `SELECT` with `game_id = ?` as a condition stands
 * on that game's rows of the table; every other shape stands on the whole table.
 *
 * **What was written** is counted by temporary triggers on every table. They belong to this connection and are never
 * in the file. What they cannot see is in `base()`, which every kept answer compares as well: a write by another
 * connection or process (`data_version`), a changed schema, and any row SQLite counted and they did not. So a write
 * they miss makes the next read slow, never wrong.
 */
import type Database from 'better-sqlite3';
import { logger } from '@/lib/logger';

type Heard = (conn: Database.Database, sql: string, params: readonly unknown[]) => void;
let heard: Heard | null = null;

/** One listener: told of every statement of a watched connection just before it answers. */
export function onRead(listener: Heard): void { heard = listener; }

/** Make a connection report its reads. */
export function watchReads(conn: Database.Database): void {
  const prepare = conn.prepare.bind(conn) as (sql: string) => Database.Statement;
  conn.prepare = ((sql: string) => {
    const st = prepare(sql) as unknown as Record<'get' | 'all' | 'iterate', (...p: unknown[]) => unknown>;
    for (const m of ['get', 'all', 'iterate'] as const) {
      const run = st[m];
      st[m] = function (this: unknown, ...params) { heard?.(conn, sql, params); return run.apply(this, params); };
    }
    return st;
  }) as unknown as typeof conn.prepare;
}

/** The columns that hold a game's id. */
const GAME_COLUMNS = ['game_id', 'gameId'];
const PREFIX = 'poof_seen_';
const named = (id: string) => `"${id.replaceAll('"', '""')}"`;

export interface DbChanges {
  /** Everything the counters cannot see. Read it before anything it guards. */
  base(): string;
  /** The state of what a statement reads: one key per table, or per table and game. */
  readsOf(sql: string, params: readonly unknown[]): string[];
  /** How often that was written. */
  count(key: string): number;
}

interface Shape { tables: string[]; /** Position of the game ids among the `?`, when they bound what is read. */ games?: { at: number; n: number } }

/** Which tables a statement names, and whether it is bound to games. In doubt it is not: then any write to the table counts. */
export function shapeOf(sql: string, tables: ReadonlyMap<string, string | undefined>): Shape {
  // The columns of a table are its schema, and `base()` holds that.
  if (/^\s*pragma\s+(?:\w+\.)?table_info\b/i.test(sql)) return { tables: [] };
  const words = new Set(sql.toLowerCase().match(/[a-z_][a-z0-9_]*/g) ?? []), hit = [...tables.keys()].filter((t) => words.has(t.toLowerCase()));
  const column = hit.length === 1 ? tables.get(hit[0]) : undefined;
  if (!column) return { tables: hit };
  // What stands in brackets after `game_id = ? AND` can only narrow it; its `?` stay, for their positions.
  let flat = sql;
  for (let was = ''; was !== flat;) { was = flat; flat = flat.replace(/\(([^()]*)\)/g, (all, inner: string) => (/^[\s?,]*$/.test(inner) ? all.replace('(', '[').replace(')', ']') : inner.replace(/[^?]+/g, ' '))); }
  const count = (re: RegExp) => sql.match(re)?.length ?? 0;
  const plain = count(/\bselect\b/gi) === 1 && (flat.match(/\bwhere\b/gi)?.length ?? 0) === 1 && !/\b(or|union|except|intersect|case|having|between|collate|join|with)\b/i.test(flat) && !/not\s*\(|\?\d|'[^']*[?()][^']*'|--|\/\*/i.test(sql);
  const at = plain ? new RegExp(`\\b(?:where|and)\\s+(?:${column}\\s*=\\s*(\\?)|${column}\\s+in\\s*\\[(\\s*\\?(?:\\s*,\\s*\\?)*\\s*)\\])\\s*(?:$|;|and\\b|order\\b|group\\b|limit\\b)`, 'i').exec(flat) : null;
  if (!at) return { tables: hit };
  return { tables: hit, games: { at: (flat.slice(0, at.index).match(/\?/g) ?? []).length, n: ((at[1] ?? at[2]).match(/\?/g) ?? []).length } };
}

const all = new WeakMap<Database.Database, DbChanges>();

/** The counters of a connection; the triggers are made on the first use. */
export function changesOf(db: Database.Database): DbChanges {
  const had = all.get(db);
  if (had) return had;
  const counts = new Map<string, number>(), shapes = new Map<string, Shape>();
  let tables = new Map<string, string | undefined>(), fired = 0, schema = -1, counting = false, open = 0;
  const up = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
  const total = db.prepare('SELECT total_changes()').pluck();
  const pragma = (name: string) => db.pragma(name, { simple: true }) as number;

  db.function('poof_seen', { varargs: true }, (table: unknown, ...games: unknown[]) => {
    fired++;
    up(String(table));
    for (const g of new Set(games)) up(`${String(table)}|${String(g)}`);
    return null;
  });

  function install(): void {
    shapes.clear();
    counting = false;
    try {
      for (const name of db.prepare("SELECT name FROM temp.sqlite_schema WHERE type = 'trigger'").pluck().all() as string[]) {
        if (name.startsWith(PREFIX)) db.exec(`DROP TRIGGER temp.${named(name)}`);
      }
      const names = db.prepare("SELECT name FROM main.sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'").pluck().all() as string[];
      tables = new Map(names.map((t) => [t, (db.pragma(`main.table_info(${named(t)})`) as { name: string }[]).find((c) => GAME_COLUMNS.includes(c.name))?.name]));
      for (const [t, column] of tables) {
        for (const event of ['INSERT', 'UPDATE', 'DELETE']) {
          const games = column ? [...(event === 'INSERT' ? [] : ['OLD']), ...(event === 'DELETE' ? [] : ['NEW'])].map((row) => `, ${row}.${named(column)}`).join('') : '';
          db.exec(`CREATE TEMP TRIGGER ${named(`${PREFIX}${t}_${event}`)} AFTER ${event} ON main.${named(t)} BEGIN SELECT poof_seen('${t.replaceAll("'", "''")}'${games}); END`);
        }
      }
      // A view would hide the tables behind it.
      counting = db.prepare("SELECT 1 FROM main.sqlite_schema WHERE type = 'view' LIMIT 1").get() === undefined;
    } catch (e) {
      logger.warn(`[db] writes cannot be told apart, so every write voids every kept answer: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const made: DbChanges = {
    base() {
      // Inside a transaction a read sees rows that may be rolled back: nothing read then is kept.
      if (db.inTransaction) return `open ${++open}`;
      const now = pragma('schema_version');
      // Noted first: installing runs statements too, and they ask here.
      if (now !== schema) { schema = now; install(); }
      const rows = total.get() as number;
      return `${pragma('data_version')}:${schema}:${counting ? rows - fired : `all ${rows}`}`;
    },
    readsOf(sql, params) {
      if (schema < 0) made.base();
      let shape = shapes.get(sql);
      if (!shape) shapes.set(sql, (shape = shapeOf(sql, tables)));
      const ids = shape.games && params.flat().slice(shape.games.at, shape.games.at + shape.games.n);
      if (ids?.length === shape.games?.n && ids?.every((g) => typeof g === 'string')) return ids.map((g) => `${shape.tables[0]}|${String(g)}`);
      return shape.tables;
    },
    count: (key) => counts.get(key) ?? 0,
  };
  all.set(db, made);
  return made;
}
