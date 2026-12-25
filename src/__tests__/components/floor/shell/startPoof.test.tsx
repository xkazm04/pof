/** Where Poof did not answer, the page says how to start it; the first paint says when it is slow without any script. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { FloorBoot, FloorError } from '@/components/floor/shell/Boot';
import { PageNotice } from '@/components/floor/shell/PageNotice';
import { notAnswering, startCommand } from '@/components/floor/shared/StartPoof';
import { UI_TIMEOUTS } from '@/lib/constants';

vi.mock('@/components/floor/shell/copies/client', () => ({ useCopies: () => ({ status: null }) }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const onPort = (port: string) => vi.stubGlobal('location', { ...window.location, port, protocol: 'http:' });

describe('how to start Poof', () => {
  it('gives the command for the port of this page, and a sentence for an agent', () => {
    onPort('4123');
    render(<FloorError title="Ember" error="Failed to fetch" onRetry={() => {}} />);
    const how = document.querySelector('[data-role="start-poof"]');
    expect(how?.querySelector('code')?.textContent).toBe('npm run dev -- -p 4123');
    expect(startCommand('3001')).toBe('npm run dev -- -p 3001');
    expect(screen.getByRole('button', { name: 'Copy the sentence' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('is offered only where no answer came', () => {
    expect([notAnswering('Failed to fetch'), notAnswering('the Poof server did not answer within 60 seconds'), notAnswering('the live line to the Poof server is broken')]).toEqual([true, true, true]);
    expect([notAnswering('HTTP 500: database is locked'), notAnswering('unknown game')]).toEqual([false, false]);
    onPort('3001');
    render(<FloorError title="Ember" error="database is locked" onRetry={() => {}} />);
    expect(document.querySelector('[data-role="start-poof"]')).toBeNull();
  });

  it('stands folded in the line about old facts', () => {
    onPort('3001');
    render(<PageNotice sample={false} stale={{ since: 0, why: 'the Poof server does not answer' }} />);
    expect(document.querySelector('details')?.open).toBe(false);
    expect(document.querySelector('details code')?.textContent).toBe('npm run dev -- -p 3001');
  });
});

describe('the first paint', () => {
  it('carries a slow line with a reload link that CSS alone brings out after the wait', () => {
    const html = renderToString(<FloorBoot />);
    expect(html).toContain('This is taking longer than usual.');
    expect(html).toContain('<a href="">Reload the page</a>');
    expect(html).toContain(`animation-delay:${UI_TIMEOUTS.floorReadSlow}ms`);
    const rule = readFileSync('src/components/floor/shell/Boot.module.css', 'utf8').match(/\.stuck \{[^}]*\}/)?.[0] ?? '';
    expect(rule).toContain('visibility: hidden');
    expect(rule).toContain('forwards');
  });
});
