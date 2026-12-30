/** What a child printed comes back with its end, however much it printed: the CLIs print their result last. */
import { describe, expect, it } from 'vitest';
import { childEnv, parseClaudeResult, runChild, withTempDir } from '@pof-std/bridge';

const LINE = 60_000;
/** Prints `lines` long lines, then a claude result line. */
const script = (lines: number): string => [
  `const line=JSON.stringify({type:'user',data:'x'.repeat(${String(LINE)})})+String.fromCharCode(10);`,
  `process.stdout.write('first'+String.fromCharCode(10)+line.repeat(${String(lines)}));`,
  `process.stdout.write(JSON.stringify({type:'result',subtype:'success',is_error:false,result:'The page is done',usage:{input_tokens:5,output_tokens:2}})+String.fromCharCode(10));`,
].join('');

const run = (lines: number) => withTempDir((cwd) => runChild({
  command: 'node', args: ['-e', script(lines)], cwd, env: childEnv([]), signal: new AbortController().signal,
}));

describe('the output of a long run', () => {
  it('keeps the result at its end, and says how much was cut', async () => {
    const r = await run(200);
    expect(r.code).toBe(0);
    expect(r.stdout.length).toBeLessThan(4.1 * 1024 * 1024);
    expect(r.stdout.startsWith('first\n')).toBe(true);
    expect(r.stdout).toMatch(/\[\.\.\. \d+ characters cut \.\.\.\]/);
    expect(parseClaudeResult(r.stdout, false)).toMatchObject({ ok: true, output: { text: 'The page is done' }, usage: { inputTokens: 5, outputTokens: 2 } });
  });

  it('is whole when it fits', async () => {
    const r = await run(30);
    expect(r.stdout.split('\n')).toHaveLength(33);
    expect(r.stdout).not.toContain('characters cut');
  });
});
