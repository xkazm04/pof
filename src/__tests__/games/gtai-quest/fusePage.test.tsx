/** The page where the owner chooses between designs shows every story check, and nothing read from a run is markup. */
import { afterEach, describe, expect, it } from 'vitest';
import { renderHtml } from '../../../../games/gtai/quest/render.mjs';
import NAMES from '@/lib/games/gtai-quest/checkNames.json';
import { CLEAN } from './fixtures';

const BAD = '<img src=x onerror=alert(1)>';
const design = { ...CLEAN, pathId: 'claude-A', seat: 'claude', variant: 'A', title: BAD };
const data = {
  runId: BAD, act: 'act1', goal: BAD, constraints: BAD, band: null, seats: { claude: { status: BAD } }, concepts: null, ledger: [],
  slots: [{ kind: 'path', seat: 'claude', proposal: design }, { kind: 'skip', seat: 'grok', reason: BAD }],
  verdicts: { 'claude-A': { blockedBy: ['autosave'], blocked: true, guards: [{ guard: 'autosave', state: 'red', findings: [{ code: 'AUTOSAVE_MISSING', severity: 'error', message: BAD }] }] } },
};

afterEach(() => { document.body.innerHTML = ''; });

describe.skipIf(typeof document === 'undefined')('the choosing page', () => {
  it('shows all six checks by their plain names, and builds no element from a run\u2019s text', () => {
    const html = renderHtml(data);
    expect(html).not.toContain(BAD);
    const [, json, script] = /id="council-data">([\s\S]*?)<\/script>\s*<script>([\s\S]*)<\/script>/.exec(html) ?? [];
    document.body.innerHTML = `${html.slice(html.indexOf('</style>') + 8, html.indexOf('<script'))}<script type="application/json" id="council-data">${json}</script>`;
    new Function(script)();
    const chips = [...document.querySelectorAll('#overview .fp .g')].map((e) => e.textContent?.slice(2));
    expect(chips).toEqual(Object.values(NAMES));
    expect([...document.querySelectorAll('#body-guards tbody th')].map((e) => e.textContent)).toEqual(Object.values(NAMES));
    expect(document.body.textContent).toContain('Stopped: Says where the game saves');
    expect(document.querySelector('img')).toBeNull();
  });
});
