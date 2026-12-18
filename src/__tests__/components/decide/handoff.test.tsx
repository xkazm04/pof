/**
 * "Open with" (`src/components/decide/handoff.ts`, `OpenWithMenu.tsx`): the hand-off prompt carries the game, the
 * question, every option, the pick / note, the settled decisions and the page link; the URLs stay under the length
 * limit and fall back to a short "paste from the clipboard" prompt; the menu copies, opens the desktop link, offers the
 * web chat, and is keyboard operable (Escape and an outside click close it).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Exploration } from '@/lib/decision-studio/types';
import {
  buildHandoffPrompt, buildSkillCommand, openPlan, settledDecisions, shortPrompt, URL_LIMIT, type HandoffInput,
} from '@/components/decide/handoff';
import { OpenWithMenu } from '@/components/decide/OpenWithMenu';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const exploration: Exploration = {
  id: 'x1', gameId: 'castra-clausa', dimension: 'look.animation', question: 'How does it move?', state: 'exploring',
  createdAt: '2026-12-18T00:00:00Z', updatedAt: '2026-12-18T00:00:00Z', ownerNote: 'keep it readable',
  rounds: [{
    id: 'r1', explorationId: 'x1', n: 1, direction: 'Three looks', by: 'agent', blind: false, createdAt: '2026-12-18T00:00:00Z',
    variants: [
      { id: 'vA', roundId: 'r1', label: 'A', kind: 'text', summary: 'Skeletal rig', body: 'Cheapest: one rig for all\nRisk: looks stiff', verdict: 'drop' },
      { id: 'vB', roundId: 'r1', label: 'B', kind: 'text', summary: 'Hand-drawn sprite sheet', verdict: 'none', recommended: true },
      { id: 'vC', roundId: 'r1', label: 'C', kind: 'text', summary: 'Decide later', verdict: 'none' },
    ],
  }],
};

const snap = {
  dimensions: {
    'vision.pitch': { area: 'vision', label: 'Pitch', answer: 'A siege game' },
    'play.genre': { area: 'play', label: 'Genre and type', answer: 'Tower defence' },
    'tech.engine': { area: 'tech', label: 'Engine', answer: 'Godot 4.7' },
    'tech.platforms': { area: 'tech', label: 'Platforms' },
    'vision.goal': { area: 'vision', label: 'Goal', answer: 'To sell' },
  },
} as unknown as StatusSnapshot;

const input = (over: Partial<HandoffInput> = {}): HandoffInput => ({
  gameId: 'castra-clausa', gameTitle: 'Castra Clausa', pitch: 'A siege game', dimension: 'look.animation', label: 'Animation',
  question: 'How does it move?', exploration, settled: settledDecisions(snap),
  pageUrl: 'http://localhost:3001/decide?g=castra-clausa&d=look.animation', ...over,
});

describe('settledDecisions', () => {
  it('lists the answered ones of genre, setting, platforms, engine, scope, goal, in that order', () => {
    expect(settledDecisions(snap)).toEqual([
      { label: 'Genre and type', answer: 'Tower defence' }, { label: 'Engine', answer: 'Godot 4.7' }, { label: 'Goal', answer: 'To sell' },
    ]);
    expect(settledDecisions(null)).toEqual([]);
  });
});

describe('buildHandoffPrompt', () => {
  it('carries the game, the question, every option with bullets, verdicts, pick, note, settled decisions and the page link', () => {
    const p = buildHandoffPrompt(input({ pending: { pick: 'vB', note: 'but darker' } }));
    expect(p).toContain('Castra Clausa (id: castra-clausa) - A siege game');
    expect(p).toContain('Question: How does it move?');
    expect(p).toContain('A. Skeletal rig [DROP]');
    expect(p).toContain('   - Cheapest: one rig for all');
    expect(p).toContain('   - Risk: looks stiff');
    expect(p).toContain('B. Hand-drawn sprite sheet [PICKED, recommended]');
    expect(p).toContain('C. Decide later');
    expect(p).toContain('Pick: B (Hand-drawn sprite sheet)');
    expect(p).toContain('My note: but darker');
    expect(p).toContain('- Genre and type: Tower defence');
    expect(p).toContain('- Engine: Godot 4.7');
    expect(p).toContain('pof_decide_answers');
    expect(p).toContain('ANSWER:');
    expect(p).toContain('Decision page: http://localhost:3001/decide?g=castra-clausa&d=look.animation');
  });

  it('falls back to what the server holds: the saved note, no pick', () => {
    const p = buildHandoffPrompt(input());
    expect(p).toContain('Pick: none yet');
    expect(p).toContain('My note: keep it readable');
  });

  it('the Claude Code command starts from the status guide and the answers feed', () => {
    const c = buildSkillCommand(input());
    expect(c).toMatch(/poof_status_guide, then pof_decide_answers/);
    expect(c).toContain('look.animation');
  });
});

describe('openPlan', () => {
  it('prefills the desktop and web chats when the prompt fits', () => {
    const plan = openPlan('claude', 'Hello there', 'short');
    expect(plan).toEqual({ desktop: 'claude://claude.ai/new?q=Hello%20there', web: 'https://claude.ai/new?q=Hello%20there', shortened: false });
    const gpt = openPlan('chatgpt', 'Hi & bye', 'short');
    expect(gpt.desktop).toBe('codex://new?prompt=Hi%20%26%20bye');
    expect(gpt.web).toBe('https://chatgpt.com/?q=Hi%20%26%20bye');
  });

  it('keeps every URL under the limit: a long prompt opens with the short "paste it" prompt', () => {
    const long = buildHandoffPrompt(input()).repeat(3);
    for (const t of ['claude', 'chatgpt'] as const) {
      const plan = openPlan(t, long, shortPrompt(input()));
      expect(plan.shortened).toBe(true);
      expect(plan.desktop.length).toBeLessThanOrEqual(URL_LIMIT);
      expect(plan.web.length).toBeLessThanOrEqual(URL_LIMIT);
      expect(decodeURIComponent(plan.web)).toContain('on my clipboard');
    }
    // A limit the prompt exactly meets is still the full prompt.
    const exact = openPlan('claude', 'abc', 's', 'claude://claude.ai/new?q=abc'.length);
    expect(exact.shortened).toBe(false);
  });
});

describe('OpenWithMenu', () => {
  const handoff = (): Omit<HandoffInput, 'pageUrl'> => {
    const full: Partial<HandoffInput> = input();
    delete full.pageUrl;
    return full as Omit<HandoffInput, 'pageUrl'>;
  };

  it('opens from the "⋯" button, lists the branded targets and copies, and closes on Escape and outside click', async () => {
    const { container, getByLabelText } = render(<OpenWithMenu handoff={handoff()} openUrl={() => {}} copy={async () => true} />);
    const button = getByLabelText('More: continue this decision elsewhere');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    await act(async () => { fireEvent.click(button); });
    const items = [...container.querySelectorAll('[role="menuitem"]')];
    expect(items.map((i) => i.querySelector('.dc-menu-label')?.textContent)).toEqual([
      'Open with Claude', 'Open with ChatGPT', 'Copy prompt', 'Copy as a Claude Code command', 'Copy link to this decision',
    ]);
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1], { key: 'ArrowUp' });
    fireEvent.keyDown(items[0], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[4]);
    fireEvent.keyDown(items[4], { key: 'Escape' });
    expect(container.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(button);

    await act(async () => { fireEvent.click(button); });
    expect(container.querySelector('[role="menu"]')).not.toBeNull();
    fireEvent.mouseDown(document.body);
    expect(container.querySelector('[role="menu"]')).toBeNull();
  });

  it('"Open with Claude" copies the full prompt, opens the desktop link and offers the web chat', async () => {
    const copy = vi.fn(async () => true);
    const openUrl = vi.fn();
    const { container, getByLabelText } = render(<OpenWithMenu handoff={handoff()} openUrl={openUrl} copy={copy} />);
    await act(async () => { fireEvent.click(getByLabelText('More: continue this decision elsewhere')); });
    await act(async () => { fireEvent.click(container.querySelector('[data-target="claude"]') as HTMLElement); });
    const copied = String((copy.mock.calls[0] as unknown[])[0]);
    expect(copied).toContain('Question: How does it move?');
    expect(copied).toContain(`Decision page: ${window.location.origin}/decide?g=castra-clausa&d=look.animation`);
    const url = String(openUrl.mock.calls[0][0]);
    expect(url.startsWith('claude://claude.ai/new?q=')).toBe(true);
    expect(url.length).toBeLessThanOrEqual(URL_LIMIT);
    const toast = container.querySelector('[data-testid="openwith-toast"]') as HTMLElement;
    expect(toast.textContent).toMatch(/Prompt copied - (paste it if the app opened empty|it is long)/);
    expect(toast.querySelector('a')?.getAttribute('href')?.startsWith('https://claude.ai/new?q=')).toBe(true);
    expect(toast.querySelector('a')?.getAttribute('target')).toBe('_blank');
  });

  it('"Copy link" copies only the page link and does not navigate', async () => {
    const copy = vi.fn(async () => true);
    const openUrl = vi.fn();
    const { container, getByLabelText } = render(<OpenWithMenu handoff={handoff()} openUrl={openUrl} copy={copy} />);
    await act(async () => { fireEvent.click(getByLabelText('More: continue this decision elsewhere')); });
    await act(async () => { fireEvent.click(container.querySelector('[data-action="copy-link"]') as HTMLElement); });
    expect(copy).toHaveBeenCalledWith(`${window.location.origin}/decide?g=castra-clausa&d=look.animation`);
    expect(openUrl).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="openwith-toast"]')?.textContent).toBe('Link copied.');
  });
});
