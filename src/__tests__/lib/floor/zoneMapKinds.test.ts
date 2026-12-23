/**
 * Every kind of map the place page can be handed is made by a reader or held by a fixture (the dev server
 * falls back to those). A kind nobody makes is drawing code that is kept in step with nothing.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIXTURE_GAME_IDS, floorFixture } from '@/lib/floor/fixtures';

const FLOOR = join(process.cwd(), 'src', 'lib', 'floor');
const read = (...p: string[]) => readFileSync(join(FLOOR, ...p), 'utf8');

const allowed = /map: Open\(\{ kind: z\.enum\(\[([^\]]+)\]\)/.exec(read('model', 'l2.ts'))![1].match(/\w+/g)!;
const readers = readdirSync(join(FLOOR, 'read'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts')).map((f) => read('read', f)).join('\n');
const inFixtures = new Set(FIXTURE_GAME_IDS.flatMap((g) => floorFixture(g).l2.pages.flatMap((p) => (p.item.kind === 'zone' ? [p.item.map.kind] : []))));

describe('the kinds of a place map', () => {
  it('each one has a sender', () => {
    expect(allowed.length).toBeGreaterThan(3);
    expect(allowed.filter((k) => !readers.includes(`kind: '${k}'`) && !inFixtures.has(k as never))).toEqual([]);
  });
});
