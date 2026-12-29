import { expect, it } from 'vitest';

it('fails the scoped check when TypeScript crashes while rechecking an error', async () => {
  const { scopedCheck } = await import('../../../../scripts/scoped-check.mjs');
  let firstTypecheck = true;
  const exitCode = scopedCheck({
    files: ['src/lib/result.ts'],
    exists: () => true,
    guards: () => [],
    naming: () => [],
    log: () => {},
    baseline: () => ({ ok: true, output: '' }),
    run: (name: string) => {
      if (name !== 'tsc') return { status: 0, stdout: '' };
      if (firstTypecheck) {
        firstTypecheck = false;
        return {
          status: 2,
          stdout: "src/lib/consumer.ts(8,3): error TS2322: Type 'string' is not assignable to type 'number'.",
        };
      }
      return { status: 1, stdout: '', stderr: 'TypeScript ran out of memory' };
    },
  });

  expect(exitCode).toBe(1);
});
