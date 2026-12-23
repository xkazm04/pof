/** A preview that could not run says why. */
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { RestorePanel } from '@/components/bridge-doctor/BridgeDoctor/RestorePanel';
import { useBridgeDoctorStore } from '@/stores/bridgeDoctorStore';

afterEach(() => { cleanup(); useBridgeDoctorStore.setState({ restoreError: null }); });

const good = { host: '127.0.0.1', pofPort: 30040, rcPort: 30010, wsPort: 30041, authToken: '', capturedAt: '2026-12-01T00:00:00Z' };
const noop = () => undefined;

describe('RestorePanel', () => {
  it('shows the reason the last good config could not be tested', () => {
    useBridgeDoctorStore.setState({ restoreError: 'Could not test the last good config: boom' });
    render(
      <RestorePanel
        cfg={{ host: '127.0.0.1', pofPort: 31000, rcPort: 30010, wsPort: 30041 }}
        good={good} latest={null} running={false} onApplied={noop}
        setters={{ setHost: noop, setPofPort: noop, setRcPort: noop, setWsPort: noop, setPofAuthToken: noop }}
      />,
    );
    expect(screen.queryByRole('alert')?.textContent).toBe('Could not test the last good config: boom');
  });
});
