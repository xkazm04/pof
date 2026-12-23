/**
 * Three settings of the two bridge stores had no control on any screen: autoDetect was always on,
 * autoConnect and autoSyncLiveState were always off and read by nothing. They are gone; what a
 * browser stored with them must still load.
 */
import { describe, expect, it } from 'vitest';
import { usePofBridgeStore } from '@/stores/pofBridgeStore';
import { useUE5BridgeStore } from '@/stores/ue5BridgeStore';

const stored = (name: string) => JSON.parse(localStorage.getItem(name)!).state as Record<string, unknown>;

describe('bridge settings nobody could change', () => {
  it('are not in the stores, and a stored state that holds them loads the rest', async () => {
    localStorage.setItem('pof-bridge', JSON.stringify({ state: { pofPort: 31000, pofAuthToken: 't', autoDetect: true }, version: 0 }));
    localStorage.setItem('pof-ue5-bridge', JSON.stringify({ state: { host: '10.0.0.9', httpPort: 1, wsPort: 2, autoConnect: false, autoSyncLiveState: false }, version: 0 }));
    await usePofBridgeStore.persist.rehydrate();
    await useUE5BridgeStore.persist.rehydrate();
    expect(usePofBridgeStore.getState()).toMatchObject({ pofPort: 31000, pofAuthToken: 't' });
    expect(useUE5BridgeStore.getState()).toMatchObject({ host: '10.0.0.9', httpPort: 1, wsPort: 2 });
    expect(usePofBridgeStore.getState()).not.toHaveProperty('setAutoDetect');
    expect(useUE5BridgeStore.getState()).not.toHaveProperty('setAutoConnect');
    expect(useUE5BridgeStore.getState()).not.toHaveProperty('setAutoSyncLiveState');

    usePofBridgeStore.getState().setPofPort(31001);
    useUE5BridgeStore.getState().setHost('10.0.0.8');
    expect(stored('pof-bridge')).toEqual({ pofPort: 31001, pofAuthToken: 't' });
    expect(stored('pof-ue5-bridge')).toEqual({ host: '10.0.0.8', httpPort: 1, wsPort: 2 });
  });
});
