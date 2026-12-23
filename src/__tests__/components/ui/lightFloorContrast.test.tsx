// @vitest-environment jsdom
/**
 * Text on the light Blueprint floor. Status badges and muted labels took colours made for the dark app:
 * CAPPED measured 1.46:1 on /status, UNPROVEN and "documented technique wall" 2.33:1.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { StatusTag } from '@/components/ui/StatusTag';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { STATUS_TOKENS, type StatusLevel } from '@/lib/status-token';

afterEach(cleanup);
const css = readFileSync(join(process.cwd(), 'src/components/layout-lab/lab-tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const blocks = (sel: RegExp) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => sel.test(m[1])).map((m) => m[2]).join('\n');
const token = (body: string, name: string) => body.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1];
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const over = (top: number[], a: number, under: number[]) => top.map((v, i) => v * a + under[i] * (1 - a));
const lum = (c: number[]) => c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const blueprint = blocks(/data-theme="blueprint"/);
const floor = rgb(token(blueprint, '--lab-bg')!);
const panel = over([255, 255, 255], 0.62, floor);
/** The token an element's colour reads first, and what it falls back to where no lab theme is set. */
const read = (c: string) => c.match(/var\((--on-floor-[a-z]+),\s*(.+)\)/)!;

describe('text on the Blueprint floor', () => {
  it.each(['ok', 'warn', 'bad'] as StatusLevel[])('the %s badge reads at 4.5:1 on the floor and on a panel', (level) => {
    const el = render(<StatusTag level={level} word="x" />).container.firstElementChild as HTMLElement;
    const m = read(el.getAttribute('style') ?? '');
    expect(m, 'the badge colour follows the theme').toBeTruthy();
    const ink = rgb(token(blueprint, m[1])!);
    for (const under of [floor, panel]) expect(ratio(ink, over(rgb(STATUS_TOKENS[level].color), 0.08, under))).toBeGreaterThanOrEqual(4.5);
  });

  it('a muted label and an error line do too', () => {
    const label = render(<MicroLabel tone="muted">x</MicroLabel>).container.firstElementChild as HTMLElement;
    expect(ratio(rgb(token(blueprint, read(label.className)[1])!), floor)).toBeGreaterThanOrEqual(4.5);
    const alert = render(<InlineErrorRetry message="x" onRetry={() => {}} />).getByRole('alert');
    expect(ratio(rgb(token(blueprint, read(alert.getAttribute('style') ?? '')[1])!), over(rgb(STATUS_TOKENS.bad.color), 0.08, floor))).toBeGreaterThanOrEqual(4.5);
  });

  it('the light inks are never set on :root, so the dark app keeps its own colours', () => {
    expect(blocks(/:root/)).not.toContain('--on-floor-');
    expect(blocks(/data-theme="studio"/)).not.toContain('--on-floor-');
  });
});
