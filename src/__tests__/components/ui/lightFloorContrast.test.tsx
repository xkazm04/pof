// @vitest-environment jsdom
/**
 * The shared badge, label and error line on a light floor. Their own colours are made for the dark app (the amber badge
 * measured 1.46:1 on a light page), so each reads the page's ink first, and a light page sets every one of those inks.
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
const css = (path: string) => readFileSync(join(process.cwd(), path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** The page ink a colour reads first. */
const ink = (colour: string) => colour.match(/var\((--on-floor-[a-z]+),/)?.[1];

const LEVELS = Object.keys(STATUS_TOKENS) as StatusLevel[];
const used = () => {
  const badges = LEVELS.map((level) => ink((render(<StatusTag level={level} word="x" />).container.firstElementChild as HTMLElement).getAttribute('style') ?? ''));
  const label = ink((render(<MicroLabel tone="muted">x</MicroLabel>).container.firstElementChild as HTMLElement).className);
  const error = ink(render(<InlineErrorRetry message="x" onRetry={() => {}} />).getByRole('alert').getAttribute('style') ?? '');
  return { badges, label, error };
};

describe('shared parts on a light floor', () => {
  it('read the ink of the page before their own', () => {
    const { badges, label, error } = used();
    expect(badges.slice().sort()).toEqual(LEVELS.map((l) => `--on-floor-${l}`).sort());
    expect([label, error]).toEqual(['--on-floor-muted', '--on-floor-bad']);
  });

  it('Voice and Art, which are light, set the inks of a judgement and of a label', () => {
    const page = css('src/components/workroom/Workroom.module.css');
    for (const name of ['--on-floor-ok', '--on-floor-warn', '--on-floor-bad', '--on-floor-muted']) expect(page).toContain(`${name}: var(`);
  });

  it('the dark app sets none, so it keeps its own colours', () => {
    expect(css('src/app/globals.css')).not.toContain('--on-floor-');
  });
});
