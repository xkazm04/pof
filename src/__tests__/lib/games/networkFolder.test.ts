/** A network path is refused from its text, before any file call: looking at one signs Windows in to that server. */
import { describe, expect, it } from 'vitest';
import { checkGameFolder, isNetworkPath } from '@/lib/games/registered/gameFolder';

describe('a network path as a game folder', () => {
  it.each([
    '\\\\server\\share\\game', '//server/share/game', '\\/server/share', '"\\\\server\\share\\game"', '\\\\server\\share\\game\\pof.game.json',
    '\\\\?\\UNC\\server\\share', '//?/UNC/server/share', '\\\\.\\UNC\\server\\share', '\\??\\UNC\\server\\share',
  ])('refuses %s without touching a file', (typed) => {
    let looked = 0;
    const r = checkGameFolder(typed, { isDir: () => { looked++; return true; }, readFile: () => { looked++; return null; }, repoRoot: '/repo' });
    expect(!r.ok && r.error).toContain('network path');
    expect(!r.ok && r.error).toContain('Map network drive');
    expect(looked).toBe(0);
  });

  it('keeps drive letters, a mapped one included, the long form of a local drive and ordinary paths', () => {
    for (const p of ['C:\\games\\x', 'Z:/games/x', '\\\\?\\C:\\games\\x', '/home/me/game']) expect(isNetworkPath(p), p).toBe(false);
  });
});
