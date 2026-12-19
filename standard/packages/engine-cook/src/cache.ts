import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { retryTransient } from './retry.ts';

export interface CookCache {
  get(key: unknown): Promise<unknown | undefined>;
  set(key: unknown, value: unknown): Promise<void>;
}

/**
 * Sorted keys (recursively), array order kept, `undefined` properties omitted, no whitespace. Only plain data
 * serialises: a plain object (prototype `Object.prototype` or null), an array, a string, a finite number, a
 * boolean or null. Anything else (a Map, Set, Date, typed array, class instance, function, non-finite number,
 * `undefined` inside an array) throws a TypeError rather than collapsing into a key that matches other values.
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'number':
      if (!Number.isFinite(value)) throw new TypeError(`canonicalJson: non-finite number ${value}`);
      return JSON.stringify(value);
    case 'string':
    case 'boolean':
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) {
        return `[${value.map((v, i) => {
          if (v === undefined) throw new TypeError(`canonicalJson: undefined at array index ${i}`);
          return canonicalJson(v);
        }).join(',')}]`;
      }
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) {
        throw new TypeError(`canonicalJson: cannot serialise a ${(proto as { constructor?: { name?: string } }).constructor?.name ?? 'non-plain object'}`);
      }
      const rec = value as Record<string, unknown>;
      const parts: string[] = [];
      for (const k of Object.keys(rec).sort()) {
        if (rec[k] === undefined) continue;
        parts.push(`${JSON.stringify(k)}:${canonicalJson(rec[k])}`);
      }
      return `{${parts.join(',')}}`;
    }
    default:
      throw new TypeError(`canonicalJson: cannot serialise a ${typeof value}`);
  }
}

const digests = new Map<string, string>();

/**
 * sha256 over source files, in the order given: each file's name and its text with line endings normalised to
 * LF (a checkout may convert them). Each list is read once per process; a cache key that holds the digest of the
 * code deciding its output misses after any edit of that code, with no version number to remember.
 */
export function sourceDigest(files: readonly (string | URL)[]): string {
  const paths = files.map((f) => (typeof f === 'string' ? f : fileURLToPath(f)));
  const id = paths.join('\0');
  const known = digests.get(id);
  if (known !== undefined) return known;
  const h = createHash('sha256');
  for (const p of paths) h.update(`${basename(p)}\0${readFileSync(p, 'utf8').replace(/\r\n/g, '\n')}\0`);
  const digest = h.digest('hex');
  digests.set(id, digest);
  return digest;
}

/** One JSON file per key under `root`, named by the sha256 of the key's canonical JSON. A corrupt file is a miss. */
export function openCookCache(root: string): CookCache {
  const fileOf = (key: unknown): string => join(root, `${createHash('sha256').update(canonicalJson(key)).digest('hex')}.json`);
  return {
    async get(key) {
      let text: string;
      try {
        text = await readFile(fileOf(key), 'utf8');
      } catch {
        return undefined;
      }
      try {
        const parsed = JSON.parse(text) as { value?: unknown };
        return parsed !== null && typeof parsed === 'object' && 'value' in parsed ? parsed.value : undefined;
      } catch {
        return undefined;
      }
    },
    async set(key, value) {
      const file = fileOf(key);
      await mkdir(root, { recursive: true });
      const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
      await writeFile(tmp, canonicalJson({ value }));
      await retryTransient(`cache entry ${file}`, () => rename(tmp, file));
    },
  };
}
