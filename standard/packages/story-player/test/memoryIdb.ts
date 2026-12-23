// A BROWSER DATABASE IN MEMORY, only as far as src/state/store.ts uses one. It keeps the rules that store leans on:
// what is put is a copy, the requests of a transaction are answered in order and later, a transaction with nothing left to
// ask is complete, an aborted one leaves nothing behind, and two that write take turns. Anything else throws.

type Key = string | readonly string[];
type Table = { readonly keyPath: string | readonly string[] | null; readonly rows: Map<string, unknown>; readonly indexes: Map<string, string> };
type Handler = (() => void) | null;

class Request {
  result: unknown = undefined;
  error: DOMException | null = null;
  onsuccess: Handler = null;
  onerror: Handler = null;
  onupgradeneeded: Handler = null;
}

const at = (value: unknown, path: string): string => {
  const k: unknown = typeof value === "object" && value !== null ? Reflect.get(value, path) : undefined;
  if (typeof k !== "string") throw new DOMException(`no key at ${path}`, "DataError");
  return k;
};
const idOf = (key: Key): string => JSON.stringify(key);

class Transaction {
  oncomplete: Handler = null;
  onabort: Handler = null;
  error: DOMException | null = null;
  readonly #tables: Map<string, Table>;
  readonly #before: Map<string, Map<string, unknown>>;
  readonly #done: () => void;
  #asked: (() => void)[] = [];
  #over = false;

  constructor(tables: Map<string, Table>, done: () => void) {
    this.#tables = tables;
    this.#before = new Map();
    this.#done = done;
  }

  /** Its turn has come: answer what was asked, one at a time, until nothing is. */
  start(): void {
    for (const [name, t] of this.#tables) this.#before.set(name, new Map(t.rows));
    const step = (): void => {
      if (this.#over) return;
      const next = this.#asked.shift();
      if (next === undefined) {
        this.#over = true;
        this.oncomplete?.();
        this.#done();
        return;
      }
      next();
      setTimeout(step, 0);
    };
    setTimeout(step, 0);
  }

  abort(error: DOMException | null = null): void {
    if (this.#over) throw new DOMException("the transaction is over", "InvalidStateError");
    this.#over = true;
    this.error = error;
    this.#asked = [];
    for (const [name, rows] of this.#before) {
      const t = this.#tables.get(name);
      t?.rows.clear();
      for (const [k, v] of rows) t?.rows.set(k, v);
    }
    setTimeout(() => {
      this.onabort?.();
      this.#done();
    }, 0);
  }

  objectStore(name: string): object {
    const t = this.#tables.get(name);
    if (t === undefined) throw new DOMException(`no store ${name}`, "NotFoundError");
    const ask = (work: () => unknown): Request => {
      if (this.#over) throw new DOMException("the transaction is over", "TransactionInactiveError");
      const r = new Request();
      this.#asked.push(() => {
        r.result = work();
        r.onsuccess?.();
      });
      return r;
    };
    return {
      get: (key: Key) => ask(() => structuredClone(t.rows.get(idOf(key)))),
      put: (value: unknown, key?: Key) => {
        const copy: unknown = structuredClone(value);
        const k = t.keyPath === null ? key : typeof t.keyPath === "string" ? at(copy, t.keyPath) : t.keyPath.map((p) => at(copy, p));
        if (k === undefined) throw new DOMException("no key", "DataError");
        return ask(() => void t.rows.set(idOf(k), copy));
      },
      index: (index: string) => {
        const path = t.indexes.get(index);
        if (path === undefined) throw new DOMException(`no index ${index}`, "NotFoundError");
        return { getAll: (key: string) => ask(() => [...t.rows.values()].filter((v) => at(v, path) === key).map((v) => structuredClone(v))) };
      },
    };
  }
}

class Database {
  onversionchange: Handler = null;
  onclose: Handler = null;
  closed = false;
  readonly #tables: Map<string, Table>;
  readonly #queue: Transaction[] = [];

  constructor(tables: Map<string, Table>, queue: Transaction[]) {
    this.#tables = tables;
    this.#queue = queue;
  }

  close(): void {
    this.closed = true;
  }

  createObjectStore(name: string, options: { keyPath?: string | readonly string[] } = {}): object {
    const table: Table = { keyPath: options.keyPath ?? null, rows: new Map(), indexes: new Map() };
    this.#tables.set(name, table);
    return { createIndex: (index: string, path: string) => void table.indexes.set(index, path) };
  }

  /** One at a time and in order, over every connection: stricter than a browser for reads, the same for writes. */
  transaction(): Transaction {
    if (this.closed) throw new DOMException("the connection is closing", "InvalidStateError");
    const queue = this.#queue;
    const tx = new Transaction(this.#tables, () => {
      queue.shift();
      queue[0]?.start();
    });
    queue.push(tx);
    if (queue.length === 1) tx.start();
    return tx;
  }
}

export type MemoryIdb = {
  readonly factory: () => IDBFactory;
  /** A record as another player version, or a broken one, left it: put past the store under test. */
  readonly plant: (table: string, key: Key, value: unknown) => void;
  readonly raw: (table: string, key: Key) => unknown;
  /** Every connection opened so far; a real browser tells them when another tab wants a newer version. */
  readonly connections: readonly Database[];
};

export function memoryIdb(): MemoryIdb {
  const tables = new Map<string, Table>();
  const queue: Transaction[] = [];
  const connections: Database[] = [];
  let made = false;
  const open = (): Request => {
    const r = new Request();
    setTimeout(() => {
      const db = new Database(tables, queue);
      connections.push(db);
      r.result = db;
      if (!made) {
        made = true;
        r.onupgradeneeded?.();
      }
      r.onsuccess?.();
    }, 0);
    return r;
  };
  const table = (name: string): Table => {
    const t = tables.get(name);
    if (t === undefined) throw new Error(`no table ${name}: open the store once first`);
    return t;
  };
  return {
    factory: () => ({ open }) as unknown as IDBFactory,
    plant: (name, key, value) => void table(name).rows.set(idOf(key), value),
    raw: (name, key) => table(name).rows.get(idOf(key)),
    connections,
  };
}
