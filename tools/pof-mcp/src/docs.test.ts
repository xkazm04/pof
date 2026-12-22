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

test('the operator skill points at a tool of every group, and at no tool that does not exist', () => {
  const skill = read('../../.claude/skills/pof-mcp/SKILL.md');
  assert.deepEqual(TOOL_GROUPS.filter((g) => !g.tools.some((t) => skill.includes(t.name))).map((g) => g.name), []);
  const named = [...new Set(skill.match(/\bpoo?f_[a-z_]+[a-z]\b/g) ?? [])];
  assert.deepEqual(named.filter((n) => !TOOLS.some((t) => t.name.startsWith(n))), []);
});

test('the skill calls a read legacy-only without projectPath only where the tool says the same', () => {
  const skill = read('../../.claude/skills/pof-mcp/SKILL.md');
  const list = /\*\*Scope your reads\.\*\*([\s\S]*?)without `projectPath`/.exec(skill)?.[1] ?? '';
  const named = [...list.matchAll(/`(pof_[a-z_]+)(\*?)`/g)].flatMap(([, n, star]) => TOOLS.filter((t) => (star ? t.name.startsWith(n) : t.name === n)));
  assert.ok(named.length >= 4, 'the list moved: point this test at it');
  assert.deepEqual(named.filter((t) => !('projectPath' in (t.inputSchema.properties as object)) || !/ONLY the unattributed legacy|against ZERO evidence/.test(t.description)).map((t) => t.name), []);
});

test('a setup snippet holds no path of one person\'s machine', () => {
  for (const doc of ['README.md', 'hooks/README.md', 'TOOLS-REFERENCE.md']) {
    assert.deepEqual(read(doc).match(/(?:[A-Za-z]:[\\/]+Users|\/Users|\/home)[\\/]+\w+[^\s"']*/g) ?? [], [], doc);
  }
});

test('README.md names every tool group', () => {
  const doc = read('README.md');
  assert.deepEqual(TOOL_GROUPS.map((g) => g.name).filter((n) => !doc.includes(`\`${n}\``)), []);
  assert.ok(!/\b(nine|ten|five) families\b/.test(doc), 'a count in words goes stale with the next group');
});
