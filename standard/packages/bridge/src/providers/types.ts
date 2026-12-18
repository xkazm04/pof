/**
 * The provider plug-in seam. A provider drives one subscription CLI; the server owns auth, caps,
 * timeouts and logging, and hands the provider a request that has already passed every guard.
 */
import type { BridgeAiRequest, BridgeAiResponse, BridgeProvider } from '@pof-std/contracts';
import { BRIDGE_PROTOCOL } from '@pof-std/contracts';
import { findOnPath, runChild, withTempDir } from './spawn.ts';

export interface ProviderAvailability {
  ok: boolean;
  /** Version string when available, the reason when not (at most 200 chars). */
  detail: string;
}

export interface BridgeProviderPlugin {
  id: BridgeProvider;
  /** Binary found + a cheap version probe. Never a model call. */
  available(): Promise<ProviderAvailability>;
  /** One model call. Aborting the signal must kill the child's process tree before resolving. */
  run(req: BridgeAiRequest, signal: AbortSignal): Promise<BridgeAiResponse>;
}

export function providerError(detail: string): BridgeAiResponse {
  return { pof: BRIDGE_PROTOCOL, ok: false, reason: 'provider-error', detail: detail.slice(0, 500) };
}

/** Last non-empty lines of a child's stderr/stdout, for a refusal detail. */
export function tail(text: string, max = 400): string {
  const t = text.trim();
  return t.length <= max ? t : `...${t.slice(t.length - max)}`;
}

/** Availability probe shared by both CLIs: on PATH, then `<cmd> --version` within 15 s. */
export async function probeVersion(command: string, env: NodeJS.ProcessEnv): Promise<ProviderAvailability> {
  const path = findOnPath(command, env);
  if (path === undefined) return { ok: false, detail: `${command} is not on PATH` };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 15_000);
  try {
    const r = await withTempDir((cwd) =>
      runChild({ command, args: ['--version'], cwd, env, signal: ac.signal }),
    );
    if (r.code === 0) return { ok: true, detail: (r.stdout.trim().split('\n')[0] ?? '').slice(0, 200) };
    const why = r.aborted ? 'version probe timed out' : r.spawnError ?? tail(r.stderr || r.stdout, 150);
    return { ok: false, detail: `${command} --version failed: ${why}`.slice(0, 200) };
  } finally {
    clearTimeout(timer);
  }
}
