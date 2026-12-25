/* eslint-disable no-console -- a CLI part: stdout is its interface. */
/**
 * Nothing spends money or starts an agent without a clear yes. A script that does either calls `needYes` before its
 * first network call, key use or child process: without `--yes` it prints what it would do and stops with NEEDS_YES.
 * A script that starts such a script after its own yes passes `--yes` on in that call.
 * The guard `src/__tests__/scripts/consentGuard.test.ts` fails for a new script that reaches a provider without this.
 */

/** The exit code of "not started, waiting for a yes". None of these scripts uses it for anything else. */
export const NEEDS_YES = 4;

/** @param {string} script as typed after `node` @param {string[]} what one line each: how many, who, how long, the cost */
export function needYes(script, what) {
  if (process.argv.slice(2).includes('--yes')) return;
  console.log([
    `POF_NEEDS_YES ${script}`,
    'Nothing was started and nothing was spent. With a yes, this would:',
    ...what.map((line) => `  - ${line}`),
    'If the owner agrees, run the same command again with --yes added.',
  ].join('\n'));
  process.exit(NEEDS_YES);
}
