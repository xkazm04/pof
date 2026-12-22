import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TOOLS } from './tools/index.js';
import { TOOL_GROUPS } from './tools/groups.js';

/** The two documents of this package against the registry: a tool or a group cannot be added, changed or removed without them. */

const read = (rel: string) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').split('\r\n').join('\n');

interface Generator { recordedResponses(doc: string): Map<string, string>; renderReference(recorded: Map<string, string>): string }
const generator = async () => await import(new URL('../scripts/gen-tools-reference.mjs', import.meta.url).href) as Generator;

test('TOOLS-REFERENCE.md is what the registry says today', async () => {
  const { recordedResponses, renderReference } = await generator();
  const doc = read('TOOLS-REFERENCE.md');
  assert.deepEqual(TOOLS.map((t) => t.name).filter((n) => !doc.includes(`### \`${n}\``)), [], 'tools missing from the reference');
  assert.ok(doc === renderReference(recordedResponses(doc)), 'the reference is behind the registry: run `npm run gen:docs -- --offline` in tools/pof-mcp');
});

test('README.md names every tool group', () => {
  const doc = read('README.md');
  assert.deepEqual(TOOL_GROUPS.map((g) => g.name).filter((n) => !doc.includes(`\`${n}\``)), []);
  assert.ok(!/\b(nine|ten|five) families\b/.test(doc), 'a count in words goes stale with the next group');
});
