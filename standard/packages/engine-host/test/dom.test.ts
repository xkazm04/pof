// @vitest-environment jsdom
import { HOST_PROTOCOL } from '@pof-std/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHost, createSaveStore, memoryKv, type Host } from '../src/index.ts';
import { game } from './fixtures.ts';

let host: Host | undefined;
afterEach(() => {
  host?.dispose();
  host = undefined;
  document.body.innerHTML = '';
});

const flush = () => new Promise((r) => setTimeout(r, 10));

describe('createHost (DOM binding)', () => {
  it('sandboxes the frame as allow-scripts only (opaque origin), answers its frame, ignores other sources and origins', async () => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    document.body.appendChild(iframe);
    host = createHost({ iframe, src: 'about:blank', game: game(), stores: { host: createSaveStore(memoryKv()) } });
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts');
    await flush(); // let the frame load, so its window is the one that stays
    const frameWin = iframe.contentWindow as Window;
    const post = vi.spyOn(frameWin, 'postMessage').mockImplementation(() => {});

    const hello = { pof: HOST_PROTOCOL, type: 'host.hello', id: 'h', gameId: 'sample-game', engineVersion: '0.1.0' };
    window.dispatchEvent(new MessageEvent('message', { data: hello, origin: 'https://evil.example', source: frameWin }));
    window.dispatchEvent(new MessageEvent('message', { data: hello, origin: 'null', source: window }));
    await flush();
    expect(post).not.toHaveBeenCalled();

    window.dispatchEvent(new MessageEvent('message', { data: hello, origin: 'null', source: frameWin }));
    await flush();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]?.[0]).toMatchObject({ type: 'host.welcome', id: 'h', stores: ['host'] });
    expect(post.mock.calls[0]?.[1]).toBe('*');

    host.pause();
    expect(post.mock.calls[1]?.[0]).toMatchObject({ type: 'host.lifecycle', state: 'pause' });
  });
});
