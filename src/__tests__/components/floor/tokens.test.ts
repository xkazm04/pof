// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FLOOR_THEME_TOKEN_NAMES } from '@pof-std/contracts';
import { LAYER2_ROLES, UNIVERSAL_TOKENS, WING_DERIVED, WING_ROLES } from '@/components/floor/tokens/tokens';
import { TOKENS_CSS_HEADER, renderTokensCss } from '@/components/floor/tokens/renderCss';
import { applyTheme } from '@/components/floor/tokens/applyTheme';
import { rtaiThemeFixture } from '@/lib/floor/fixtures';
import * as states from '@/lib/floor/states';

const GENERATED = path.resolve(__dirname, '../../../components/floor/tokens/tokens.generated.css');

describe('Floor Plan tokens', () => {
  it('tokens.generated.css is current (drift gate: run node scripts/floor/gen-tokens.mjs)', () => {
    const onDisk = readFileSync(GENERATED, 'utf8').replace(/\r\n/g, '\n');
    expect(onDisk).toBe(renderTokensCss());
    expect(onDisk.startsWith(TOKENS_CSS_HEADER)).toBe(true);
    expect(TOKENS_CSS_HEADER).toContain('node scripts/floor/gen-tokens.mjs');
  });

  it('layer 1 is exactly the contract token list, in order', () => {
    expect(Object.keys(UNIVERSAL_TOKENS)).toEqual([...FLOOR_THEME_TOKEN_NAMES]);
  });

  it('every var() a role reads is defined, and nothing is scoped outside [data-floor-theme]', () => {
    const defined = new Set([...Object.keys(UNIVERSAL_TOKENS), ...LAYER2_ROLES.map(([k]) => k), 'wing', ...WING_DERIVED.map(([k]) => k)]);
    const read = [...LAYER2_ROLES, ...WING_ROLES, ...WING_DERIVED].flatMap(([, v]) => [...v.matchAll(/var\(--([a-z0-9-]+)\)/g)].map((m) => m[1]));
    expect(read.filter((n) => !defined.has(n))).toEqual([]);
    const selectors = renderTokensCss().split('\n').filter((l) => l.endsWith('{') || l.includes('{ --'));
    expect(selectors.every((l) => l.startsWith('[data-floor-theme]'))).toBe(true);
  });

  it('has no Studio-dark variant (owner decision 4)', () => {
    expect(renderTokensCss()).not.toMatch(/dark|prefers-color-scheme/i);
  });

  it('every state role in the state module names a token', () => {
    const defined = new Set([...Object.keys(UNIVERSAL_TOKENS), ...LAYER2_ROLES.map(([k]) => k), 'wing', ...WING_DERIVED.map(([k]) => k)]);
    const looks: Readonly<Record<string, states.StateLook>>[] = [
      states.AREA_STATE, states.COVERAGE_STATE, states.STEP_STATE, states.LORE_TIMELINE_STATE, states.LORE_GAP_KIND,
      states.DECISION_STATE, states.OPERATION_KIND, states.CASTING_STATE, states.VARIANT_VERDICT, states.ECONOMY_KIND,
      states.EDGE_TYPE, { needs: states.NEEDS_YOU },
    ];
    const roles = looks.flatMap((m) => Object.values(m).map((x) => x.role));
    expect(roles.length).toBeGreaterThan(40);
    expect(roles.filter((r) => !defined.has(r))).toEqual([]);
  });

  it('applyTheme sets a game theme on the root and undoes it', () => {
    const el = document.createElement('div');
    const theme = rtaiThemeFixture();
    const undo = applyTheme(theme, el);
    expect(el.style.getPropertyValue('--paper')).toBe(theme.tokens.paper);
    expect(theme.tokens.paper).not.toBe(UNIVERSAL_TOKENS.paper);
    expect(el.getAttribute('data-floor-theme')).toBe('rtai');
    expect(el.dataset.artSet).toBe('rtai');
    undo();
    expect(el.style.getPropertyValue('--paper')).toBe('');
    expect(el.getAttribute('data-floor-theme')).toBe('universal');
    expect(el.dataset.artSet).toBeUndefined();
  });

  it('applyTheme skips a value the contract would refuse', () => {
    const el = document.createElement('div');
    applyTheme({ schema: 'pof.theme/1', extends: 'universal', tokens: { paper: 'red; background: url(https://x)', 'radius-s': '3px' } }, el);
    expect(el.style.getPropertyValue('--paper')).toBe('');
    expect(el.style.getPropertyValue('--radius-s')).toBe('3px');
  });
});
