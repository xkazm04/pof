/** A result is shown only for the settings it was run with. No probe runs here. */
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { act, render, screen, cleanup, within } from '@testing-library/react';
import { BridgeDoctor } from '@/components/bridge-doctor/BridgeDoctor';
import { useBridgeDoctorStore } from '@/stores/bridgeDoctorStore';
import { usePofBridgeStore } from '@/stores/pofBridgeStore';
import { useUE5BridgeStore } from '@/stores/ue5BridgeStore';
import type { ChannelId, DiagnosticsReport, ProbeResult } from '@/lib/bridge-doctor/probes';

const okFor = (channel: ChannelId): ProbeResult => ({ channel, ok: true, latencyMs: 12 });

beforeEach(() => {
  const ue = useUE5BridgeStore.getState();
  const pof = usePofBridgeStore.getState();
  const latest: DiagnosticsReport = {
    startedAt: '2026-12-01T00:00:00Z', finishedAt: '2026-12-01T00:00:01Z', allGreen: true,
    config: { host: ue.host, pofPort: pof.pofPort, rcPort: ue.httpPort, wsPort: ue.wsPort, authToken: pof.pofAuthToken || undefined },
    channels: { 'pof-bridge': okFor('pof-bridge'), 'remote-control': okFor('remote-control'), 'ws-live-state': okFor('ws-live-state') },
  };
  useBridgeDoctorStore.setState({ latest, running: false, lastKnownGood: null });
});
afterEach(() => {
  cleanup();
  useBridgeDoctorStore.setState({ latest: null });
  usePofBridgeStore.setState({ pofPort: 30040 });
});

describe('BridgeDoctor after a setting changed', () => {
  it('drops the result of the changed channel and keeps the others', () => {
    render(<BridgeDoctor />);
    expect(screen.getAllByText('OK')).toHaveLength(3);
    act(() => { usePofBridgeStore.setState({ pofPort: 31000 }); });
    expect(screen.getAllByText('OK')).toHaveLength(2);
    const row = screen.getByText(/:31000/).closest('li') as HTMLElement;
    expect(within(row).getByText('Not probed yet')).toBeTruthy();
    expect(screen.queryByText('All channels OK')).toBeNull();
    expect(screen.getByText(/Settings changed/)).toBeTruthy();
  });
});
