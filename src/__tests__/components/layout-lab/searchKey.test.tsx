/** The Search button and its hint named two different keys: the Mac's on the button, Ctrl in the hint. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { useModKey } from '@/hooks/useModKey';

const Key = () => <kbd>{useModKey()} K</kbd>;
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the key named beside Search', () => {
  it.each([['Win32', 'Ctrl K'], ['Linux x86_64', 'Ctrl K'], ['MacIntel', '⌘ K']])('on %s it is %s', (platform, text) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
    render(<Key />);
    expect(screen.getByText(text)).toBeTruthy();
  });
  it.each(['src/components/layout-lab/LayoutLab.tsx', 'src/components/floor/shell/Header.tsx'])('%s writes no fixed key', (file) => {
    const src = readFileSync(file, 'utf8');
    expect(src).toContain('useModKey()');
    expect(src).not.toMatch(/⌘K|Ctrl\+K|>Ctrl K</);
  });
});
