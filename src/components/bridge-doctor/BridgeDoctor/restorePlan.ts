import type { ChannelId, DiagnosticsReport, ProbeConfig } from '@/lib/bridge-doctor/probes';
import { CHANNEL_ORDER } from './constants';

/** Shape of a remembered config (structurally a KnownGoodConfig without the timestamp). */
export interface GoodConfig {
  host: string;
  pofPort: number;
  rcPort: number;
  wsPort: number;
}

export type ConfigChange =
  | { field: 'host'; from: string; to: string }
  | { field: 'pofPort' | 'rcPort' | 'wsPort'; from: number; to: number };

/** Per-field difference between the live config and the last-known-good one. */
export function diffConfig(live: ProbeConfig, good: GoodConfig): ConfigChange[] {
  const out: ConfigChange[] = [];
  if (live.host !== good.host) out.push({ field: 'host', from: live.host, to: good.host });
  if (live.pofPort !== good.pofPort) out.push({ field: 'pofPort', from: live.pofPort, to: good.pofPort });
  if (live.rcPort !== good.rcPort) out.push({ field: 'rcPort', from: live.rcPort, to: good.rcPort });
  if (live.wsPort !== good.wsPort) out.push({ field: 'wsPort', from: live.wsPort, to: good.wsPort });
  return out;
}

/** Which settings fields can make a given channel fail. */
const CHANNEL_FIELDS: Record<ChannelId, ConfigChange['field'][]> = {
  'pof-bridge': ['host', 'pofPort'],
  'remote-control': ['host', 'rcPort'],
  'ws-live-state': ['host', 'wsPort'],
};

/** True when the settings this channel uses are no longer the ones `tested` was run with. */
export function channelSettingsChanged(id: ChannelId, live: ProbeConfig, tested: ProbeConfig): boolean {
  // Only the PoF Bridge is asked with the token.
  if (id === 'pof-bridge' && (live.authToken ?? '') !== (tested.authToken ?? '')) return true;
  const changed = new Set<string>(diffConfig(live, tested).map((c) => c.field));
  return CHANNEL_FIELDS[id].some((f) => changed.has(f));
}

/** Failed channels whose own settings differ from the last-known-good config (settings drift). */
export function implicatedChannels(report: DiagnosticsReport | null, diff: ConfigChange[]): ChannelId[] {
  if (!report) return [];
  const changed = new Set<string>(diff.map((c) => c.field));
  return CHANNEL_ORDER.filter(
    (id) => !report.channels[id].ok && CHANNEL_FIELDS[id].some((f) => changed.has(f)),
  );
}

/** Failed channels the diff does not explain - the editor side, not settings drift. A refused token is neither. */
export function editorSideChannels(report: DiagnosticsReport | null, diff: ConfigChange[]): ChannelId[] {
  if (!report) return [];
  const drift = new Set(implicatedChannels(report, diff));
  return CHANNEL_ORDER.filter((id) => {
    const r = report.channels[id];
    return !r.ok && r.kind !== 'auth-rejected' && !drift.has(id);
  });
}

export function describeChange(c: ConfigChange): string {
  return `${c.field} ${c.from} → ${c.to}`;
}
