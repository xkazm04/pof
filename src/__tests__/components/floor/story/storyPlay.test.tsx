/** Playing through the imported story and adding a story file, on the Story map. Every write is faked. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import { forgetStoryViews } from '@/components/floor/story/session';
import { forgetPlays } from '@/components/floor/story/play/session';
import { thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';
import type { FloorStory } from '@/lib/floor/model/story';
import type { StoryPlay } from '@/lib/floor/model/storyPlay';
import { bigStory } from './bigStory';
import { click, mark, mountMap, Room, sourceOf, settle } from './mapRoom';

const story: FloorStory = { ...bigStory(60), imported: { project: 'smoke-run', graphId: 'main', hash: 'h1', name: 'The long night', updatedAt: '2026-12-24T00:00:00.000Z' } };
const lead: StoryPlay = {
  hash: 'h1', outdated: false, plays: 2000, rough: false, elsewhere: 3,
  items: [{ id: 'unreached:q0-0', kind: 'unreached', quest: 'q0-0', say: 'In 2,000 plays nobody reached it.' }],
};

interface Sent { url: string; method: string; token: string | null; body?: string }
let sent: Sent[] = [];
let answers: Record<string, () => unknown> = {};
const okay = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200 });
const no = (error: string, status = 400) => new Response(JSON.stringify({ success: false, error }), { status });

beforeEach(() => {
  sent = [];
  answers = {};
  forgetPlays();
  forgetStoryViews();
  window.history.replaceState(null, '', '/?g=smoke-run&at=story-map');
  vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit = {}) => {
    const url = String(input), method = init.method ?? 'GET';
    if (url.endsWith('/status/gate')) return okay({ token: 'page-token' });
    sent.push({ url, method, token: new Headers(init.headers).get(STATUS_GATE_HEADER), body: init.body as string | undefined });
    const key = Object.keys(answers).find((k) => `${method} ${url}`.startsWith(k));
    if (!key) return no(`nothing answers ${method} ${url}`, 500);
    const a = answers[key]();
    return a instanceof Response ? a : okay(a);
  }));
});
afterEach(() => { cleanup(); thoughtMemory.forget(); vi.unstubAllGlobals(); });

const running = { jobId: 'j1', state: 'running', progress: { done: 500, total: 2000 } };
const button = (name: string) => screen.getByRole('button', { name });
const until = (text: RegExp) => waitFor(() => expect(document.body.textContent).toMatch(text), { timeout: 10000 });

describe('playing through the story', () => {
  it('is offered only for a game with an imported story', async () => {
    const c = await mountMap(bigStory(60));
    expect(c.querySelector('[data-role="story-play"]')).toBeNull();
  });

  it('starts with the page token, follows, and reads the leads apart from the problems', async () => {
    let done = false;
    answers = {
      'POST /api/story/walk': () => running,
      'GET /api/story/walk/j1': () => (done ? { jobId: 'j1', state: 'done', progress: { done: 2000, total: 2000 }, report: {} } : running),
      'GET /api/games/smoke-run/floor/story/play/j1': () => lead,
    };
    const c = await mountMap(story);
    const problems = c.querySelectorAll('[data-problem]').length;
    await click(button('Play through the story'));
    await until(/500 of 2,000 plays/);
    expect(sent[0]).toMatchObject({ url: '/api/story/walk', method: 'POST', token: 'page-token' });
    expect(JSON.parse(sent[0].body ?? '')).toEqual({ graphId: 'main', project: 'smoke-run' });
    // Choosing a quest and coming back does not lose the following.
    await click(mark(c, 'q0-1'));
    done = true;
    await click(button('\u2190 What needs a look'));
    await until(/Leads from playing it through/);
    expect(document.body.textContent).toMatch(/not proof/);
    expect(document.body.textContent).toMatch(/3 more leads are about parts/);
    expect(c.querySelectorAll('[data-problem]').length).toBe(problems);
    expect(mark(c, 'q0-0').hasAttribute('data-lead')).toBe(true);
    expect(mark(c, 'q0-1').hasAttribute('data-lead')).toBe(false);
    await click(mark(c, 'q0-0'));
    expect(c.querySelector('[data-role="story-quest"]')?.textContent).toContain('In 2,000 plays nobody reached it.');
    // A thought about it carries the lead, and that it is only one.
    act(() => thoughtMemory.change('smoke-run', { canHand: true }));
    act(() => thoughtMemory.attachOpen('smoke-run'));
    expect(thoughtMemory.of('smoke-run').text).toMatch(/In 2,000 plays nobody reached it\. That is a lead from playing the story through, not proof\. $/);
  });

  it('stops with the token and says so', async () => {
    answers = {
      'POST /api/story/walk': () => running,
      'GET /api/story/walk/j1': () => running,
      'DELETE /api/story/walk/j1': () => ({ jobId: 'j1', state: 'stopped', progress: running.progress }),
    };
    await mountMap(story);
    await click(button('Play through the story'));
    await until(/500 of 2,000/);
    await click(button('Stop'));
    await until(/Stopped\. Nothing was kept\./);
    expect(sent.find((s) => s.method === 'DELETE')?.token).toBe('page-token');
  });

  it('goes on after the map was left, and says when it failed', async () => {
    let state: 'running' | 'failed' = 'running';
    answers = {
      'POST /api/story/walk': () => running,
      'GET /api/story/walk/j1': () => (state === 'running' ? running : { jobId: 'j1', state: 'failed', progress: running.progress, error: 'the story is too big' }),
    };
    await mountMap(story);
    await click(button('Play through the story'));
    await until(/500 of 2,000/);
    cleanup();
    state = 'failed';
    await mountMap(story);
    await until(/The play-through failed: the story is too big/);
  });

  it('does not show leads of an older version', async () => {
    answers = {
      'POST /api/story/walk': () => running,
      'GET /api/story/walk/j1': () => ({ jobId: 'j1', state: 'done', progress: running.progress, report: {} }),
      'GET /api/games/smoke-run/floor/story/play/j1': () => ({ ...lead, hash: 'h0', outdated: true, items: [] }),
    };
    const c = await mountMap(story);
    await click(button('Play through the story'));
    await until(/older version of the story/);
    expect(c.querySelector('[data-lead]')).toBeNull();
  });
});

const pick = async (content: string, name = 'story.json') => {
  const input = screen.getByLabelText('Story file');
  const f = new File([content], name, { type: 'application/json' });
  Object.defineProperty(f, 'text', { value: async () => content });
  fireEvent.change(input, { target: { files: [f] } });
  await settle();
};
const empty = async () => {
  const r = render(<Room source={sourceOf(null)} />);
  await until(/Add a story file/);
  return r.container;
};
const posts = () => sent.filter((s) => s.method === 'POST');

describe('adding a story file', () => {
  it('sends the file unchanged with the page token when it is for this game', async () => {
    answers = {
      'GET /api/games/smoke-run/floor/story/file?project=smoke-run': () => ({ here: true, title: null }),
      'POST /api/story/graphs': () => ({ status: 'created', graph: { project: 'smoke-run' } }),
    };
    await empty();
    const content = '{ "project": "smoke-run",  "graphId": "a" }';
    await pick(content);
    await until(/The story file was added/);
    expect(posts()).toEqual([{ url: '/api/story/graphs', method: 'POST', token: 'page-token', body: content }]);
  });

  it('says which game a file is for before anything is stored', async () => {
    answers = { 'GET /api/games/smoke-run/floor/story/file?project=ash': () => ({ here: false, title: 'Ash Road' }) };
    await empty();
    await pick('{"project":"ash"}');
    await until(/is for the game \u201CAsh Road\u201D, not for this one, so it will not be shown here\. Nothing has been stored\./);
    expect(posts()).toEqual([]);
    await click(button('Leave it'));
    expect(posts()).toEqual([]);
  });

  it('says in words why a file was refused', async () => {
    answers = { 'POST /api/story/graphs': () => no('not a valid pof.storygraph/1 document. nodes: Required') };
    await empty();
    await pick('{}');
    await until(/story\.json was not added\. This file is not a story in the pof\.storygraph\/1 format/);
    await pick('not json');
    await until(/not JSON/);
    expect(posts()).toHaveLength(1);
  });

  it('is also offered where the story is there, for a newer version', async () => {
    const c = await mountMap(story);
    expect(c.querySelector('[data-role="story-head"] [data-role="story-add-file"]')).not.toBeNull();
  });
});
