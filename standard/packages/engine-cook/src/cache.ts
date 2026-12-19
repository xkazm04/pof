import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { retryTransient } from './retry.ts';

export interface CookCache {
  get(key: unknown): Promise<unknown | undefined>;
  set(key: unknown, value: unknown): Promise<void>;
}

/** Sorted keys (recursively), array order kept, `undefined` properties omitted, no whitespace; throws on a non-finite number. */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'number':
      if (!Number.isFinite(value)) throw new Error(`canonicalJson: non-finite number ${value}`);
      return JSON.stringify(value);
    case 'string':
    case 'boolean':
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : canonicalJson(v))).join(',')}]`;
      const rec = value as Record<string, unknown>;
      const parts: string[] = [];
      for (const k of Object.keys(rec).sort()) {
        if (rec[k] === undefined) continue;
        parts.push(`${JSON.stringify(k)}:${canonicalJson(rec[k])}`);
      }
      return `{${parts.join(',')}}`;
    }
    default:
      throw new Error(`canonicalJson: cannot serialise a ${typeof value}`);
  }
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
