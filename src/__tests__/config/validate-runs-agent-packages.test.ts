import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { PARTS } from '../../../scripts/validate.mjs';

/**
 * The pof-mcp server and the Poof plugin keep their tests outside the root vitest run (their own runner, `node --test`).
 * The server's tests read app source to hold its mirrored lists and routes to the app, so an app change can break
 * them; until `npm run validate` ran them, nothing did.
 */
const { scripts } = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };

describe('npm run validate', () => {
  const commands = PARTS.map((p: { command: string }) => p.command).join('\n');

  it('is the script that runs every part', () => {
    expect(scripts.validate).toBe('node scripts/validate.mjs');
  });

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

  it('checks the Standard, the marketplace and the app build too', () => {
    for (const piece of ['standard/tsconfig.json', 'standard/vitest.config.ts', 'apps/marketplace run test', 'next build', 'npm run lint', 'npm run typecheck']) {
      expect(commands).toContain(piece);
    }
  });
});
