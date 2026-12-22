// Plugin manifest checks. `npm run check:agents` runs them (in `npm run validate`); alone, from the repo root:
// node --test plugins/poof/test/plugin.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(pluginRoot, '..', '..');

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

/** Minimal frontmatter reader: a leading --- block of `key: value` lines. */
function frontmatter(path) {
  const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(m, `${path} has no leading --- frontmatter block`);
  const fields = {};
  for (const line of m[1].split('\n')) {
    if (!line.trim()) continue;
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    assert.ok(kv, `${path}: frontmatter line is not "key: value": ${line}`);
    fields[kv[1]] = kv[2].trim();
  }
  return { fields, body: text.slice(m[0].length) };
}

const marketplacePath = join(repoRoot, '.claude-plugin', 'marketplace.json');
const pluginJsonPath = join(pluginRoot, '.claude-plugin', 'plugin.json');
const claudeSkill = join(pluginRoot, 'skills', 'poof-start', 'SKILL.md');
const codexSkill = join(pluginRoot, 'codex', 'poof-start', 'SKILL.md');

test('marketplace is named poof and lists the poof plugin at ./plugins/poof', () => {
  const m = readJson(marketplacePath);
  assert.equal(m.name, 'poof');
  assert.equal(typeof m.owner?.name, 'string');
  assert.ok(m.owner.name.length > 0);
  assert.ok(Array.isArray(m.plugins));
  assert.equal(m.plugins.length, 1);
  const [entry] = m.plugins;
  assert.equal(entry.name, 'poof');
  assert.equal(entry.source, './plugins/poof');
  assert.ok(!entry.source.includes('..'), 'source must not contain ..');
  assert.ok(entry.description?.length > 0);
  const resolved = resolve(repoRoot, entry.source);
  assert.equal(resolved, pluginRoot, 'source resolves to this plugin folder');
  assert.ok(existsSync(resolved) && statSync(resolved).isDirectory());
});

test('plugin.json names the plugin poof and carries the only version', () => {
  const p = readJson(pluginJsonPath);
  assert.equal(p.name, 'poof');
  assert.match(p.version, /^\d+\.\d+\.\d+$/);
  // Version lives in plugin.json only; a second copy in the marketplace entry draws a validate warning.
  assert.equal(readJson(marketplacePath).plugins[0].version, undefined);
});

test('no MCP server and no hooks in the plugin', () => {
  const p = readJson(pluginJsonPath);
  assert.equal(p.mcpServers, undefined);
  assert.equal(p.hooks, undefined);
  assert.ok(!existsSync(join(pluginRoot, '.mcp.json')));
  assert.ok(!existsSync(join(pluginRoot, 'hooks')));
});

for (const [label, path] of [['Claude Code', claudeSkill], ['Codex', codexSkill]]) {
  test(`${label} skill poof-start has name and description and points at START.md`, () => {
    const { fields, body } = frontmatter(path);
    assert.equal(fields.name, 'poof-start');
    assert.ok(fields.description && fields.description.length > 40, 'description says when to use it');
    assert.ok(!/[<>]/.test(fields.description), 'description has no < or >');
    assert.match(fields.description, /Poof/);
    assert.match(body, /https:\/\/raw\.githubusercontent\.com\/xkazm04\/pof\/master\/START\.md/);
    assert.match(body, /~\/poof/);
  });
}

test('the Codex skill is the same file as the Claude Code skill', () => {
  const norm = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(norm(codexSkill), norm(claudeSkill));
});
