import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildGlb } from '../src/index.ts';
import { runCli } from '../src/main.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cook-cli-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function capture() {
  const lines: string[] = [];
  return { lines, out: { log: (s: string) => lines.push(s), error: (s: string) => lines.push(s) } };
}

const glb = () =>
  buildGlb([
    {
      name: 'Tri',
      primitives: [
        { slot: 'default', positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: new Uint32Array([0, 1, 2]) },
      ],
    },
  ]);

describe('runCli', () => {
  it('inspects a GLB: mesh name, vertex and triangle counts, exit 0', async () => {
    const path = join(dir, 'a.glb');
    await writeFile(path, glb());
    const { lines, out } = capture();
    expect(await runCli(['inspect', path], out)).toBe(0);
    const text = lines.join('\n');
    expect(text).toContain('Tri');
    expect(text).toMatch(/3 vertices/);
    expect(text).toMatch(/1 triangles/);
  });

  it('refuses a truncated file with exit 1 and a refuse line', async () => {
    const path = join(dir, 'b.glb');
    await writeFile(path, glb().subarray(0, 40));
    const { lines, out } = capture();
    expect(await runCli(['inspect', path], out)).toBe(1);
    expect(lines.some((l) => l.startsWith('refuse '))).toBe(true);
  });

  it('prints usage for help (0) and exits 2 for bad arguments', async () => {
    const h = capture();
    expect(await runCli(['help'], h.out)).toBe(0);
    expect(h.lines.join('\n')).toContain('inspect');
    expect(await runCli(['nonsense'], capture().out)).toBe(2);
    expect(await runCli([], capture().out)).toBe(2);
    expect(await runCli(['inspect'], capture().out)).toBe(2);
    for (const [argv, message] of [[['verify', '--world'], '--world expects a value'], [['verify', '--world', '--views'], '--world expects a value, not --views'], [['verify', '--world', 'w', '--views', '--views-dir', '--view-texels'], '--views-dir expects a value, not --view-texels']] as const) {
      const v = capture();
      expect([await runCli([...argv], v.out), v.lines], argv.join(' ')).toEqual([2, [message]]);
    }
  });
});
