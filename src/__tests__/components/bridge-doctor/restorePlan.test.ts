import { describe, it, expect } from 'vitest';
import { channelSettingsChanged, diffConfig, implicatedChannels, editorSideChannels } from '@/components/bridge-doctor/BridgeDoctor/restorePlan';
import type { DiagnosticsReport, ProbeResult, ChannelId } from '@/lib/bridge-doctor/probes';

const live = { host: '127.0.0.1', pofPort: 8080, rcPort: 30010, wsPort: 30020, authToken: 'abc' };
const good = { host: '127.0.0.1', pofPort: 8080, rcPort: 30011, wsPort: 30020 };

const ok = (channel: ChannelId): ProbeResult => ({ ok: true, channel, latencyMs: 1 }) as ProbeResult;
const bad = (channel: ChannelId): ProbeResult =>
  ({ ok: false, channel, kind: 'unreachable', latencyMs: 1, rawError: 'x' }) as unknown as ProbeResult;
const report = (failed: ChannelId[]): DiagnosticsReport => {
  const ids: ChannelId[] = ['pof-bridge', 'remote-control', 'ws-live-state'];
  return {
    startedAt: '', finishedAt: '', config: live, allGreen: failed.length === 0,
    channels: Object.fromEntries(ids.map((i) => [i, failed.includes(i) ? bad(i) : ok(i)])) as Record<ChannelId, ProbeResult>,
  };
};

describe('diffConfig', () => {
  it('reports changed fields and says nothing of the token', () => {
    const d = diffConfig(live, good);
    expect(d).toEqual([{ field: 'rcPort', from: 30010, to: 30011 }]);
    expect(JSON.stringify(d)).not.toContain('abc');
  });
  it('is empty for identical configs', () => {
    expect(diffConfig(live, { ...live })).toEqual([]);
    expect(diffConfig({ ...live, authToken: undefined }, good)).toEqual(diffConfig(live, good));
  });
});

describe('channelSettingsChanged', () => {
  it('a new token makes the PoF Bridge result old, and only that one', () => {
    const typed = { ...live, authToken: 'new' };
    expect(channelSettingsChanged('pof-bridge', typed, live)).toBe(true);
    expect(channelSettingsChanged('remote-control', typed, live)).toBe(false);
    expect(channelSettingsChanged('pof-bridge', { ...live, authToken: undefined }, { ...live, authToken: '' })).toBe(false);
  });
});

describe('implicatedChannels', () => {
  const d = diffConfig(live, { ...live, rcPort: 30011 });
  it('implicates the failed channel whose port differs', () => {
    expect(implicatedChannels(report(['remote-control']), d)).toEqual(['remote-control']);
  });
  it('treats a failed channel whose port matches as editor-side', () => {
    const r = report(['remote-control', 'ws-live-state']);
    expect(implicatedChannels(r, d)).toEqual(['remote-control']);
    expect(editorSideChannels(r, d)).toEqual(['ws-live-state']);
  });
  it('a refused token is neither a drifted port nor the editor: its own row says what to do', () => {
    const r = report(['pof-bridge', 'ws-live-state']);
    r.channels['pof-bridge'] = { ...r.channels['pof-bridge'], kind: 'auth-rejected' } as ProbeResult;
    expect(implicatedChannels(r, d)).toEqual([]);
    expect(editorSideChannels(r, d)).toEqual(['ws-live-state']);
  });
  it('does not implicate passing channels or a null report', () => {
    expect(implicatedChannels(report([]), d)).toEqual([]);
    expect(implicatedChannels(null, d)).toEqual([]);
  });
});
