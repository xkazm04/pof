// @vitest-environment jsdom
// The agent hand-off: one sentence names the public repository and START.md and carries what the page knows (the
// four shapes, exactly), every showcase game maps to a real marketplace genre, and the dialog shows that sentence
// with its Copy button, the Claude Code plugin commands with theirs, and no file download.
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POOF_REPO_SHORT, POOF_REPO_URL } from '@m/content/facts';
import { getGenres, getPlatform } from '@m/data/load';
import { getShowcase } from '@m/data/showcase';
import { AgentDialog } from '@m/shelf/agent/AgentDialog';
import { AGENT_STEPS, genreHandoff, handoffLabel, PLUGIN_COMMANDS, STARTER_COUNT, startSentence } from '@m/shelf/agent/handoff';
import { openAgent } from '@m/shelf/agent/openAgent';

const SETUP = 'Set up Poof from https://github.com/xkazm04/pof by following START.md, then';
const RACING = { genre: { id: 'racing', title: 'Racing' }, framework: { id: 'web-action', title: 'Web action' } } as const;
const catalog = { genres: getGenres(), frameworks: getPlatform().frameworks };

describe('the hand-off sentence', () => {
  it('names the public repository', () => {
    expect(POOF_REPO_URL).toBe('https://github.com/xkazm04/pof');
    expect(POOF_REPO_SHORT).toBe('github.com/xkazm04/pof');
  });

  it('genre: starts that game with its framework starter', () => {
    expect(startSentence(RACING)).toBe(`${SETUP} start my Racing game with the Web action starter.`);
  });

  it('genre and inspiration: adds the game it is inspired by', () => {
    expect(startSentence({ ...RACING, inspiration: { title: 'Split the Floe' } })).toBe(
      `${SETUP} start my Racing game with the Web action starter, inspired by Split the Floe.`,
    );
  });

  it('framework only: helps pick one of that framework’s starters', () => {
    expect(startSentence({ framework: { id: 'decision-story', title: 'Decision story' } })).toBe(
      `${SETUP} help me pick one of its Decision story starters.`,
    );
  });

  it('nothing: helps pick one of the 16 starters', () => {
    expect(startSentence()).toBe(`${SETUP} help me pick one of its 16 game starters.`);
    expect(startSentence({})).toBe(startSentence());
    expect(STARTER_COUNT).toBe(getGenres().length);
  });

  it('never leaves an empty slot', () => {
    for (const s of [startSentence(), startSentence(RACING), startSentence({ genre: RACING.genre })]) {
      expect(s).not.toMatch(/undefined|\{|\}| {2}| ,| \./);
    }
  });

  it('resolves a genre to its display name and its own framework from the data', () => {
    expect(genreHandoff(catalog, 'racing')).toEqual(RACING);
    expect(genreHandoff(catalog, 'visual-novel')).toEqual({
      genre: { id: 'visual-novel', title: 'Visual novel' },
      framework: { id: 'decision-story', title: 'Decision story' },
    });
    expect(genreHandoff(catalog, 'no-such-genre')).toBeUndefined();
    expect(handoffLabel({ ...RACING, inspiration: { title: 'Split the Floe' } })).toBe('Like Split the Floe · Racing · Web action');
  });

  it('gives Claude Code the plugin commands for the repository’s marketplace', () => {
    expect(PLUGIN_COMMANDS).toEqual(['/plugin marketplace add xkazm04/pof', '/plugin install poof@poof']);
  });
});

describe('showcase games map to a starter genre', () => {
  const genres = new Set(getGenres().map((g) => g.id));
  const MAPPING: Readonly<Record<string, string>> = {
    'mm-dnd-rpg': 'crpg',
    'decision-hero-story': 'story-rpg',
    'browser-strategy': 'strategy',
    'browser-arpg': 'roguelite',
    'hex-tbs': 'tactics',
    'mech-shooter': 'mech',
    jrpg: 'jrpg',
    'crpg-fallout': 'crpg',
    'wasteland-racing': 'racing',
    'battle-chess': 'tactics',
  };

  it('every starterGenre exists in genres.json', () => {
    for (const g of getShowcase().games) expect(genres.has(g.starterGenre), `${g.id} -> ${g.starterGenre}`).toBe(true);
  });

  it('follows the owner’s mapping', () => {
    expect(Object.fromEntries(getShowcase().games.map((g) => [g.id, g.starterGenre]))).toEqual(MAPPING);
  });
});

describe('the dialog', () => {
  let root: Root | null = null;
  let host: HTMLElement | null = null;
  const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());

  beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    // jsdom has no matchMedia, no modal dialogs and no clipboard; reduced motion skips the slide-in animation.
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    writeText.mockClear();
  });

  const mount = (source?: Parameters<typeof startSentence>[0]) => {
    host = document.createElement('div');
    document.body.appendChild(host);
    const r = createRoot(host);
    root = r;
    act(() => r.render(createElement(AgentDialog)));
    act(() => openAgent(source ? { source } : {}));
    const dialog = host.querySelector('dialog');
    if (!dialog) throw new Error('no dialog');
    return dialog;
  };

  it('shows the sentence, its Copy button, the plugin commands with theirs, and no download', () => {
    const dialog = mount(RACING);
    expect(dialog.getAttribute('aria-label')).toBe('Start with an agent');
    expect(dialog.querySelector('h2')?.textContent).toBe('Start with an agent');
    expect(dialog.textContent).toContain(
      'Paste this into your AI coding agent (such as Claude Code or OpenAI Codex). It sets up Poof and opens your game, ready to play, in about a minute.',
    );
    expect(dialog.querySelector('[data-handoff="sentence"]')?.textContent).toBe(startSentence(RACING));
    expect(dialog.querySelector('[data-copy="sentence"]')?.getAttribute('aria-label')).toBe('Copy the sentence');
    expect(dialog.querySelector('[data-copy="plugin"]')?.getAttribute('aria-label')).toBe('Copy the plugin commands');
    expect(dialog.textContent).toContain('Using Claude Code? Add Poof as a plugin');
    for (const c of PLUGIN_COMMANDS) expect(dialog.textContent).toContain(c);
    expect(dialog.textContent).toContain('Racing · Web action');
    expect(dialog.textContent).not.toMatch(/SKILL\.md|AGENTS\.md|download|isn’t published|nothing installs/i);
    expect(dialog.querySelector('a[download]')).toBeNull();
  });

  it('copies exactly the sentence, and says so', async () => {
    const dialog = mount();
    const button = dialog.querySelector<HTMLButtonElement>('[data-copy="sentence"]')!;
    await act(async () => button.click());
    expect(writeText).toHaveBeenCalledWith(startSentence());
    expect(button.textContent).toBe('Copied');
    expect(dialog.textContent).toContain('Copied. Paste it into your agent.');
  });

  it('copies the two plugin commands', async () => {
    const dialog = mount();
    await act(async () => dialog.querySelector<HTMLButtonElement>('[data-copy="plugin"]')!.click());
    expect(writeText).toHaveBeenCalledWith(PLUGIN_COMMANDS.join('\n'));
  });

  describe('on a phone, where no coding agent runs', () => {
    const share = vi.fn<(data: { title?: string; text?: string }) => Promise<void>>(() => Promise.resolve());
    let media: typeof window.matchMedia;
    beforeEach(() => {
      media = window.matchMedia;
    });
    const send = (dialog: HTMLElement) => dialog.querySelector<HTMLButtonElement>('[data-copy="share"]');
    const touch = (on: boolean) => {
      window.matchMedia = ((q: string) => ({ matches: q.includes('coarse') ? on : true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    };
    afterEach(() => {
      share.mockReset();
      share.mockImplementation(() => Promise.resolve());
      Reflect.deleteProperty(navigator, 'share');
      window.matchMedia = media;
    });

    it('sends the sentence to the visitor’s computer through the phone’s own share sheet', async () => {
      Object.defineProperty(navigator, 'share', { value: share, configurable: true });
      touch(true);
      const dialog = mount(RACING);
      expect(dialog.textContent).toContain('Your agent runs on your computer, so send the sentence there.');
      await act(async () => send(dialog)!.click());
      expect(share).toHaveBeenCalledWith({ title: 'Start a game with Poof', text: startSentence(RACING) });
      expect(dialog.textContent).toContain('Shared. Open it on your computer and paste it into your agent.');
    });

    it('says nothing when the visitor closes the share sheet, and points at Copy when sharing fails', async () => {
      Object.defineProperty(navigator, 'share', { value: share, configurable: true });
      touch(true);
      const dialog = mount();
      share.mockImplementationOnce(() => Promise.reject(new DOMException('closed', 'AbortError')));
      await act(async () => send(dialog)!.click());
      expect(dialog.querySelector('[role="status"]')?.textContent).toBe('');
      share.mockImplementationOnce(() => Promise.reject(new DOMException('no', 'NotAllowedError')));
      await act(async () => send(dialog)!.click());
      expect(dialog.textContent).toContain('Sharing did not work here: copy the sentence instead.');
    });

    it('is not offered on a computer, or where the phone cannot share', () => {
      touch(true);
      expect(send(mount())).toBeNull();
      act(() => root?.unmount());
      host?.remove();
      Object.defineProperty(navigator, 'share', { value: share, configurable: true });
      touch(false);
      expect(send(mount())).toBeNull();
    });
  });

  it('lists what the agent will do behind a disclosure', () => {
    const dialog = mount();
    const toggle = [...dialog.querySelectorAll('button')].find((b) => b.textContent?.includes('What your agent will do'))!;
    const steps = dialog.querySelector<HTMLOListElement>('#agent-steps')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(steps.hidden).toBe(true);
    act(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(steps.hidden).toBe(false);
    expect([...steps.querySelectorAll('li')].map((li) => li.textContent)).toEqual(AGENT_STEPS);
  });
});
