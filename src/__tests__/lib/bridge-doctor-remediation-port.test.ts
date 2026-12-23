/** The advice names the port that was probed, not the channel's default. */
import { describe, it, expect } from 'vitest';
import { remediationFor } from '@/lib/bridge-doctor/remediation';
import type { ProbeFailureKind, ProbeResult } from '@/lib/bridge-doctor/probes';

const fail = (kind: ProbeFailureKind): ProbeResult => ({ channel: 'pof-bridge', ok: false, latencyMs: 1, kind, rawError: 'x' });

describe('remediationFor(result, port)', () => {
  it.each(['editor-not-running', 'timeout', 'plugin-disabled', 'wrong-port'] as const)('%s names the probed port', (kind) => {
    const text = JSON.stringify(remediationFor(fail(kind), 31000));
    expect(text).toContain('31000');
    expect(text).not.toContain('30040');
  });

  it('falls back to the default port', () => {
    expect(JSON.stringify(remediationFor(fail('timeout')))).toContain('30040');
  });
});
