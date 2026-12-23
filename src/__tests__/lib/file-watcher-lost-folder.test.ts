/** The source watcher outlives its folder, and a change belongs to the project it was seen in. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import path from 'node:path';

type Listener = (event: string, filename: string) => void;
class FakeWatcher extends EventEmitter { closed = false; constructor(readonly listener: Listener) { super(); } close() { this.closed = true; } }

const h = vi.hoisted(() => ({ watchers: [] as unknown[], answers: [] as (() => void)[] }));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('fs', () => {
  const fs = {
    accessSync: () => undefined,
    watch: (_dir: string, _opts: unknown, listener: Listener) => { const w = new FakeWatcher(listener); h.watchers.push(w); return w; },
  };
  return { ...fs, default: fs };
});
vi.mock('fs/promises', () => {
  const fsp = { access: () => new Promise<void>((done) => { h.answers.push(done); }), readFile: async () => '' };
  return { ...fsp, default: fsp };
});

import { getWatcherState, startWatching, stopWatching, subscribe, type FileChangeEvent } from '@/lib/file-watcher';
import { logger } from '@/lib/logger';

const watcher = (i: number) => h.watchers[i] as FakeWatcher;
beforeEach(() => { h.watchers.length = 0; h.answers.length = 0; vi.useFakeTimers(); });
afterEach(() => { stopWatching(); vi.useRealTimers(); vi.clearAllMocks(); });

describe('the source watcher', () => {
  it('stops, and says so, when its folder goes away', () => {
    startWatching('C:/games/one');
    expect(() => watcher(0).emit('error', new Error('EPERM: watch'))).not.toThrow();
    expect(watcher(0).closed).toBe(true);
    expect(getWatcherState().watching).toBe(false);
    expect(logger.warn).toHaveBeenCalled();
  });

  it('a change still being looked at when the project switches is not reported for the new project', async () => {
    const seen: FileChangeEvent[] = [];
    const off = subscribe((e) => { seen.push(...e); });
    startWatching('C:/games/one');
    watcher(0).listener('change', 'One/Hero.h');
    startWatching('C:/games/two');
    h.answers[0]();
    await vi.advanceTimersByTimeAsync(2000);
    expect(seen.map((e) => e.absolutePath)).toEqual([]);
    watcher(1).listener('change', 'Two/Hero.h');
    h.answers[1]();
    await vi.advanceTimersByTimeAsync(2000);
    expect(seen.map((e) => e.absolutePath)).toEqual([path.join('C:/games/two', 'Source', 'Two/Hero.h')]);
    off();
  });

  it('one subscriber that throws is logged, and the others still hear the change', async () => {
    const heard: string[] = [];
    const off = [subscribe(() => { throw new Error('broken reader'); }), subscribe((e) => { heard.push(e[0].relativePath); })];
    startWatching('C:/games/one');
    watcher(0).listener('change', 'One/Hero.h');
    h.answers[0]();
    await vi.advanceTimersByTimeAsync(2000);
    expect(heard).toEqual(['One/Hero.h']);
    expect(logger.error).toHaveBeenCalled();
    off.forEach((f) => f());
  });
});
