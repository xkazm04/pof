import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The pof-mcp server and the Poof plugin keep their tests outside the root vitest run (their own runner, `node --test`).
 * The server's tests read app source to hold its mirrored lists and routes to the app, so an app change can break
 * them; until `npm run validate` ran them, nothing did.
 */
const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };

/** Every command `validate` reaches, following `npm run <script>`. */
function reached(name: string, seen = new Set<string>()): string {
  if (seen.has(name) || !scripts[name]) return '';
  seen.add(name);
  return scripts[name].split('&&').map((c) => {
    const next = /^npm run (\S+)$/.exec(c.trim());
    return next ? reached(next[1], seen) : c.trim();
  }).join('\n');
}

describe('npm run validate', () => {
  const commands = reached('validate');

  it('builds and tests the pof-mcp server', () => {
    expect(commands).toContain('npm --prefix tools/pof-mcp run build');
    expect(commands).toContain('npm --prefix tools/pof-mcp test');
  });

  it('runs every plugin test file', () => {
    const files = fs.readdirSync('plugins').flatMap((p) => {
      const dir = path.join('plugins', p, 'test');
      return fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => `plugins/${p}/test/${f}`) : [];
    });
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((f) => !commands.includes(f))).toEqual([]);
  });
});
