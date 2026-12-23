// @vitest-environment node
/** Operator CLIs refuse an argument that would make them run nothing. Each file runs its main on
 *  import, so it is imported here with a scripted argv. No paid call is reachable: every run stops
 *  at its arguments, the provider keys are blank and fetch throws. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const savedArgv = process.argv;
const savedExit = process.exitCode;
let dir = '';
let out: string[] = [];
let codes: unknown[] = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pof-cli-args-'));
  out = [];
  codes = [];
  vi.resetModules();
  vi.spyOn(process, 'cwd').mockReturnValue(dir);
  vi.spyOn(process, 'exit').mockImplementation(((code?: number) => { codes.push(code); }) as never);
  for (const m of ['log', 'error'] as const) vi.spyOn(console, m).mockImplementation((...a) => { out.push(a.map(String).join(' ')); });
  vi.stubGlobal('fetch', () => { throw new Error('no network in this test'); });
  for (const key of ['TRIPO_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_AI_API_KEY', 'DASHSCOPE_API_KEY']) vi.stubEnv(key, '');
});
afterEach(() => {
  process.argv = savedArgv;
  process.exitCode = savedExit;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const CASES = [
  { name: 'pof_loop_fix --attempts', load: () => import('../../../scripts/visual-gen/ardy/pof_loop_fix'), args: ['--npz', 'nope.npz', '--attempts', 'abc'], message: /--attempts must be/ },
  { name: 'smart-low-poly arena --variant', load: () => import('../../../scripts/visual-gen/pof_tripo_smartlowpoly_arena'), args: ['--dry', '--variant', 'smart-low-poly'], message: /no variant matches/ },
  { name: 'effort-probe --repeats', load: () => import('../../../scripts/vision-arena/effort-probe'), args: ['--frame', 'x.png', '--dry', '--repeats', 'abc'], message: /--repeats must be/ },
  { name: 'author-prompt --levels', load: () => import('../../../scripts/vision-arena/author-prompt'), args: ['--frame', 'x.png', '--goal', 'g', '--levels', 'hgih'], message: /--levels must name/ },
];

describe('an operator CLI refuses an argument that would run nothing', () => {
  it.each(CASES)('$name', async ({ load, args, message }) => {
    process.argv = ['node', 'cli', ...args];
    process.exitCode = undefined;
    await load();
    await vi.waitFor(() => expect(codes.length > 0 || process.exitCode !== undefined || out.some((l) => /DRY_DONE/.test(l))).toBe(true));
    expect(out.join('\n')).toMatch(message);
    expect(codes[0] ?? process.exitCode).toBeTruthy();
  });
});

it('author-prompt exits 1 when no level answered', async () => {
  const frame = join(dir, 'f.png');
  writeFileSync(frame, 'x');
  vi.stubEnv('GEMINI_API_KEY', 'k');
  process.argv = ['node', 'cli', '--frame', frame, '--goal', 'g', '--levels', 'low'];
  await import('../../../scripts/vision-arena/author-prompt');
  await vi.waitFor(() => expect(codes).toHaveLength(1), { timeout: 20_000 });
  expect(out.join('\n')).toMatch(/LEVEL low: FAILED/);
  expect(codes[0]).toBe(1);
}, 60_000);
