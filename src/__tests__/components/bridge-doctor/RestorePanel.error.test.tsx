/** A preview that could not run says why. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { RestorePanel } from '@/components/bridge-doctor/BridgeDoctor/RestorePanel';
import { useBridgeDoctorStore } from '@/stores/bridgeDoctorStore';
import { runDiagnostics } from '@/lib/bridge-doctor/probes';

vi.mock('@/lib/bridge-doctor/probes', async (orig) => ({
  ...(await orig<typeof import('@/lib/bridge-doctor/probes')>()),
  runDiagnostics: vi.fn(async (config) => ({ startedAt: '', finishedAt: '', config, allGreen: true, channels: {} })),
}));

afterEach(() => { cleanup(); useBridgeDoctorStore.setState({ restoreError: null, restorePhase: 'idle', restorePreview: null, undoSnapshot: null }); });

const good = { host: '127.0.0.1', pofPort: 30040, rcPort: 30010, wsPort: 30041, capturedAt: '2026-12-01T00:00:00Z' };
const noop = () => undefined;

describe('RestorePanel', () => {
  it('shows the reason the last good config could not be tested', () => {
    useBridgeDoctorStore.setState({ restoreError: 'Could not test the last good config: boom' });
    render(
      <RestorePanel
        cfg={{ host: '127.0.0.1', pofPort: 31000, rcPort: 30010, wsPort: 30041 }}
        good={good} latest={null} running={false} onApplied={noop}
        setters={{ setHost: noop, setPofPort: noop, setRcPort: noop, setWsPort: noop }}
      />,
    );
    expect(screen.queryByRole('alert')?.textContent).toBe('Could not test the last good config: boom');
  });

  it('"Test last good" probes the last good port, and Apply writes it', async () => {
    const setPofPort = vi.fn();
    render(
      <RestorePanel
        cfg={{ host: '127.0.0.1', pofPort: 31000, rcPort: 30010, wsPort: 30041 }}
        good={good} latest={null} running={false} onApplied={noop}
        setters={{ setHost: noop, setPofPort, setRcPort: noop, setWsPort: noop }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Test last good' }));
    await waitFor(() => expect(runDiagnostics).toHaveBeenCalledTimes(1));
    expect(vi.mocked(runDiagnostics).mock.calls[0][0].pofPort).toBe(30040);
    fireEvent.click(await screen.findByRole('button', { name: 'Apply' }));
    expect(setPofPort).toHaveBeenCalledWith(30040);
  });
});
