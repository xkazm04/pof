import path from 'node:path';

/**
 * The folder a one-shot session works in: the configured UE project's folder, else this app's own.
 * `POF_UE_UPROJECT` names the `.uproject` FILE (see `harness/ue-gates.ts`), and a session cannot
 * start inside a file. Read per call, so a changed setting needs no module reload.
 */
export function oneShotProjectDir(env: Record<string, string | undefined> = process.env): string {
  const configured = env.POF_UE_UPROJECT?.trim();
  if (!configured) return process.cwd();
  return /\.uproject$/i.test(configured) ? path.dirname(configured) : configured;
}
