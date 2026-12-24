/** `npm run brief`: a session reads it in place of the whole map and the whole shared memory, so what it leaves out must be counted. */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { concern, memoryLines, ownerOf, sections } from '../../../scripts/brief.mjs';

const brief = (...args: string[]) => execFileSync(process.execPath, ['scripts/brief.mjs', ...args], { encoding: 'utf8' });
const line = (area: string, text: string) => memoryLines(`- [2026-12-01] [${area}] DECISION: ${text}`)[0];
const plan = { name: 'floor-plan-view', file_paths: ['src/components/floor/plan/PlanView.tsx', 'src/components/floor/plan/nav.ts'] };
const thoughts = { name: 'thoughts', file_paths: ['src/lib/dispatch/runner.ts'] };

describe('what a brief is made of', () => {
  it('reads every entry of the shared memory, whatever ends its lines', () => {
    const text = readFileSync('.claude/fleet-memory.md', 'utf8'), entries = text.split(/\r?\n/).filter((l) => /^- \[\d{4}-/.test(l)).length;
    expect(entries).toBeGreaterThan(100);
    expect(memoryLines(text.replace(/\r?\n/g, '\r\n'))).toHaveLength(entries);
    expect(memoryLines(text.replace(/\r?\n/g, '\n'))).toHaveLength(entries);
  });

  it('finds the context of a listed file, and the nearest one for a file that is not listed yet', () => {
    expect(ownerOf([thoughts, plan], 'src/components/floor/plan/nav.ts')).toMatchObject({ context: plan, listed: true });
    expect(ownerOf([thoughts, plan], 'src/components/floor/plan/brandNew.ts')).toMatchObject({ context: plan, listed: false, clear: true });
    expect(ownerOf([thoughts, plan], 'elsewhere/x.ts')).toBeUndefined();
  });

  it('ranks a line that names the file or its export over one about its folder, and drops one about another part', () => {
    const files = ['src/lib/dispatch/runner.ts'], of = (l: ReturnType<typeof line>) => concern(l, files, thoughts, ['startThought']);
    expect(of(line('x', 'see runner.ts'))).toBe(4);
    expect(of(line('x', 'startThought alone may do this'))).toBe(4);
    expect(of(line('x', 'see src/lib/dispatch/other.ts'))).toBe(3);
    expect(of(line('dispatch', 'a thought ends once'))).toBe(1);
    expect(of(line('voice-room', 'a take is approved by the owner'))).toBe(0);
    expect(concern(line('x', 'the walker reads route.ts files'), ['src/app/api/games/route.ts'], undefined)).toBe(0);
  });

  it('cuts a document at its headings, not at a comment in a code block', () => {
    expect(sections('# A\r\ntext\r\n```bash\r\n# not one\r\n```\r\n## B\r\nmore').map((s) => [s.title, s.from, s.to])).toEqual([['A', 1, 5], ['B', 6, 7]]);
  });
});

describe('npm run brief', () => {
  it('is short, and names the context, the users, the documents and the memory of a file', () => {
    const said = brief('src/lib/floor/read/places.ts');
    for (const part of ['## Context floor-read-core', '## Used by', 'area.test.ts', 'docs/architecture/project-status.md:', '## Shared memory', '[games] DECISION']) expect(said).toContain(part);
    expect(said.length).toBeLessThan(12_000);
  });

  it('counts the lines it leaves out and says how to read them', () => {
    const said = brief('src/components/floor/plan'), area = brief('--area', 'floorplan').trim().split('\n').length;
    expect(said).toMatch(/\n\d+ more: npm run brief -- --area /);
    expect(area).toBeGreaterThan(5);
  });

  it('refuses a path outside the repository', () => {
    expect(spawnSync(process.execPath, ['scripts/brief.mjs', '../other'], { encoding: 'utf8' })).toMatchObject({ status: 2, stdout: '' });
  });
});
