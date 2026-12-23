import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCli, serveFlags } from '@pof-std/bridge';
import { tempDir } from './helpers.ts';

const before = process.env.POOF_BRIDGE_HOME;
beforeAll(() => {
  process.env.POOF_BRIDGE_HOME = tempDir();
});
afterAll(() => {
  if (before === undefined) delete process.env.POOF_BRIDGE_HOME;
  else process.env.POOF_BRIDGE_HOME = before;
});

/** The exit code, or `serving` when the bridge started instead of refusing its arguments. */
async function outcome(argv: string[]): Promise<{ code: number | 'serving'; text: string }> {
  const lines: string[] = [];
  const started = new Promise<'serving'>((resolve) => setTimeout(() => resolve('serving'), 1500));
  const code = await Promise.race([runCli(argv, (l) => lines.push(l)), started]);
  return { code, text: lines.join('\n') };
}

describe('poof-bridge serve arguments', () => {
  it.each([
    [['serve', '--port', '0', '--alow', 'g1'], /unknown option --alow/],
    [['--port', '0', '--allow'], /--allow wants a value/],
    [['--port', '0', '--allow', '--lan'], /--allow wants a value/],
    [['--port', '0', '--allow', 'g1', 'g2'], /unexpected g2/],
    [['--port', '0', '--allow='], /--allow wants a value/],
  ])('refuses %j instead of serving every game', async (argv, why) => {
    const r = await outcome(argv);
    expect(r.code).toBe(2);
    expect(r.text).toMatch(why);
  });

  it('reads both spellings of a value', () => {
    expect(serveFlags(['--allow=g1,g2', '--lan', '--port', '0'])).toEqual({ ok: true, flags: { allow: 'g1,g2', lan: true, port: '0' } });
    expect(serveFlags([])).toEqual({ ok: true, flags: { lan: false } });
    expect(serveFlags(['--allow', 'g1', '--allow', 'g2'])).toMatchObject({ ok: false });
  });
});
