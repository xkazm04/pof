// @vitest-environment jsdom
/** The lab passes its status colours as CSS variables; a hex alpha glued onto one is not a colour at all. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { BridgeStatusIndicator } from '@/components/ui/BridgeStatusIndicator';

afterEach(cleanup);

describe('BridgeStatusIndicator with a palette of CSS variables', () => {
  it('builds every tint from the variable, never by adding digits to it', () => {
    const palette = { connected: 'var(--lab-ok)', disconnected: 'var(--lab-muted)', connecting: 'var(--lab-warn)', error: 'var(--lab-bad)' };
    const { container } = render(<BridgeStatusIndicator status="connected" label="Bridge" paletteOverride={palette} />);
    const styles = [...container.querySelectorAll('[style]')].map((e) => e.getAttribute('style') ?? '');
    expect(container.innerHTML).not.toMatch(/var\(--[\w-]+\)[0-9a-f]/i);
    expect(styles.join(' ')).toContain('color-mix');
  });
});
