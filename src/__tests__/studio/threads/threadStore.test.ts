import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// No real Claude CLI: the store only asks cli-service whether an execution is known.
const { getExecution } = vi.hoisted(() => ({ getExecution: vi.fn() }));
vi.mock('@/lib/claude-terminal/cli-service', () => ({
  getExecution: (...a: unknown[]) => getExecution(...a),
  startExecution: vi.fn(() => { throw new Error('no CLI in the store suite'); }),
  abortExecution: vi.fn(), subscribeToExecution: vi.fn(),
}));

import { makeStudioFixture, uniqueSlug, type StudioFixture } from '@/__tests__/studio/threads/studioFixture';
import {
  closeThread, createThread, ensureInboxThread, getThreadRow, getThreadRowById, listThreadRows, markTurnDone, markTurnLive, readMessages,
  toThreadView, updateThread, validateCreate,
} from '@/lib/studio/threadStore';
import { subscribeStudio } from '@/lib/studio/studioEvents';
import type { StudioEvent } from '@/lib/studio/studioTypes';

let fx: StudioFixture;
beforeAll(() => { fx = makeStudioFixture(); });
afterAll(() => fx.restore());

describe('slug validation', () => {
  it('accepts lowercase kebab and refuses the rest, with inbox reserved', () => {
    expect(validateCreate('combat-feel', 'Combat feel').ok).toBe(true);
    for (const bad of ['A', 'x', '-lead', 'has space', 'a/b', '..', 'x'.repeat(41), 'é-x']) {
      expect(validateCreate(bad, 'T').ok).toBe(false);
    }
    const inbox = validateCreate('inbox', 'Inbox');
    expect(inbox.ok).toBe(false);
    if (!inbox.ok) expect(inbox.error.reason).toContain('reserved');
    expect(validateCreate('ok-slug', '  ').ok).toBe(false);
    expect(validateCreate('ok-slug', 'x'.repeat(81)).ok).toBe(false);
  });
});

describe('createThread', () => {
  it('inserts preparing, prepares the worktree in the background, then idle with a system line, publishing thread events', async () => {
    const slug = uniqueSlug('create');
    const seen: StudioEvent[] = [];
    const off = subscribeStudio('gtai', slug, 0, (e) => seen.push(e));
    const made = createThread('gtai', { slug, title: 'Create test' });
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    expect(made.data.row.state).toBe('preparing');
    expect(made.data.row.branch).toBe(`studio/${slug}`);
    const done = await made.data.prepared;
    off();
    expect(done.state).toBe('idle');
    expect(done.worktree).toBe(path.join(fx.worktrees, `studio-${slug}`));
    expect(fs.existsSync(done.worktree!)).toBe(true);
    expect(readMessages(done.id).map((m) => m.text)).toEqual([`Workspace ready on studio/${slug}.`]);
    const states = seen.filter((e) => e.type === 'thread').map((e) => (e.type === 'thread' ? e.thread.state : ''));
    expect(states).toEqual(['preparing', 'idle']);
  });

  it('refuses a duplicate slug for the game', async () => {
    const slug = uniqueSlug('dup');
    const a = createThread('gtai', { slug, title: 'A' });
    if (a.ok) await a.data.prepared;
    const b = createThread('gtai', { slug, title: 'B' });
    expect(b.ok).toBe(false);
    if (!b.ok) expect(b.error.status).toBe(409);
  });

  it('a failed preparation is failed + reason, and creating the slug again retries', async () => {
    const slug = uniqueSlug('fail');
    // Something already sits where the worktree must go.
    fs.mkdirSync(path.join(fx.worktrees, `studio-${slug}`), { recursive: true });
    const a = createThread('gtai', { slug, title: 'Fails' });
    if (!a.ok) throw new Error(a.error.reason);
    const failed = await a.data.prepared;
    expect(failed.state).toBe('failed');
    expect(failed.reason).toContain('already exists');
    fs.rmSync(path.join(fx.worktrees, `studio-${slug}`), { recursive: true });
    const b = createThread('gtai', { slug, title: 'Retry' });
    if (!b.ok) throw new Error(b.error.reason);
    expect(b.data.row.id).toBe(failed.id);
    expect((await b.data.prepared).state).toBe('idle');
  });

  describe('a preparation the server did not live to finish', () => {
    /** The row and the disk as a restart in the middle leaves them: `preparing`, a checkout, its branch, no job. */
    const cutShort = async (stem: string) => {
      const slug = uniqueSlug(stem);
      const made = createThread('gtai', { slug, title: 'Cut short' });
      if (!made.ok) throw new Error(made.error.reason);
      expect(toThreadView(getThreadRowById(made.data.row.id)!).state).toBe('preparing');
      const row = await made.data.prepared;
      updateThread(row.id, { state: 'preparing', worktree: null });
      return { slug, id: row.id, folder: path.join(fx.worktrees, `studio-${slug}`), branch: `studio/${slug}` };
    };
    const branchTip = (b: string) => fx.git(fx.gtai, 'branch', '--list', b, '--format=%(objectname)').trim();

    it('reads as failed with the reason, and creating it again clears the leftovers and works', async () => {
      const t = await cutShort('cut-retry');
      const view = toThreadView(getThreadRowById(t.id)!);
      expect(view.state).toBe('failed');
      expect(view.reason).toMatch(/server restarted while the workspace was being made/);
      fs.writeFileSync(path.join(t.folder, 'half-written.bin'), 'x');
      const again = createThread('gtai', { slug: t.slug, title: 'Again' });
      if (!again.ok) throw new Error(again.error.reason);
      const row = await again.data.prepared;
      expect(row).toMatchObject({ id: t.id, state: 'idle', worktree: t.folder });
      expect(fs.existsSync(path.join(t.folder, 'half-written.bin'))).toBe(false);
    });

    it('can be closed: the half-made workspace and its empty branch go', async () => {
      const t = await cutShort('cut-close');
      const closed = await closeThread('gtai', t.slug);
      if (!closed.ok) throw new Error(closed.error.reason);
      expect(closed.data.state).toBe('closed');
      expect(fs.existsSync(t.folder)).toBe(false);
      expect(branchTip(t.branch)).toBe('');
    });

    it('a branch that holds commits is never cleared', async () => {
      const t = await cutShort('cut-commits');
      fs.writeFileSync(path.join(t.folder, 'work.md'), 'work');
      fx.git(t.folder, 'add', 'work.md');
      fx.git(t.folder, 'commit', '-q', '-m', 'work');
      const tip = branchTip(t.branch);
      const again = createThread('gtai', { slug: t.slug, title: 'Again' });
      if (!again.ok) throw new Error(again.error.reason);
      const row = await again.data.prepared;
      expect(row.state).toBe('failed');
      expect(row.reason).toMatch(/holds 1 commit/);
      expect(branchTip(t.branch)).toBe(tip);
      expect(fs.existsSync(path.join(t.folder, 'work.md'))).toBe(true);
    });
  });

  it('refuses a game without Studio', () => {
    const r = createThread('pof', { slug: uniqueSlug('nope'), title: 'x' });
    expect(r.ok).toBe(false);
  });
});

describe('inbox, views, interrupted', () => {
  it('ensureInboxThread is idempotent and has no worktree', () => {
    const a = ensureInboxThread('gtai');
    const b = ensureInboxThread('gtai');
    expect(a.id).toBe(b.id);
    expect(a.state).toBe('idle');
    expect(a.worktree).toBeUndefined();
    expect(listThreadRows('gtai').some((r) => r.slug === 'inbox')).toBe(true);
  });

  it('a stored running row with no live turn and an unknown execution reads interrupted', async () => {
    const slug = uniqueSlug('intr');
    const made = createThread('gtai', { slug, title: 'Interrupted' });
    if (!made.ok) throw new Error(made.error.reason);
    const row = await made.data.prepared;
    const running = updateThread(row.id, { state: 'running', executionId: 'exec-lost' });
    getExecution.mockReturnValue(undefined);
    expect(toThreadView(running).state).toBe('interrupted');
    expect(toThreadView(running).reason).toContain('restarted');
    // While this process holds the turn it is running, not interrupted.
    markTurnLive(row.id);
    expect(toThreadView(running).state).toBe('running');
    markTurnDone(row.id);
    // An execution cli-service still knows is not interrupted either.
    getExecution.mockReturnValue({ id: 'exec-lost', status: 'running' });
    expect(toThreadView(running).state).toBe('running');
    getExecution.mockReturnValue(undefined);
    updateThread(row.id, { state: 'idle', executionId: null });
  });

  it('openAsks counts unanswered asks on the thread\'s decisions lane only', async () => {
    const slug = uniqueSlug('asks');
    const made = createThread('gtai', { slug, title: 'Asks' });
    if (!made.ok) throw new Error(made.error.reason);
    const row = await made.data.prepared;
    const ask = (id: string, lane: string) => fs.writeFileSync(path.join(fx.decisions, 'asks', `${id}.json`), JSON.stringify({
      id, lane, question: 'Which?', options: [{ key: 'a', label: 'A', tradeoff: '' }], asked: new Date().toISOString(),
    }));
    ask(`studio-${slug}-1`, `studio-${slug}`);
    ask(`studio-${slug}-2`, `studio-${slug}`);
    ask(`other-${slug}`, 'night-lane');
    fs.writeFileSync(path.join(fx.decisions, 'answers.json'), JSON.stringify({ answers: [{ id: `studio-${slug}-2`, choice: 'a', note: '', at: new Date().toISOString() }] }));
    expect(toThreadView(row).openAsks).toBe(1);
  });
});

describe('closeThread', () => {
  it('is refused while a turn runs; otherwise removes the worktree, keeps the branch, and reads closed', async () => {
    const slug = uniqueSlug('close');
    const made = createThread('gtai', { slug, title: 'Close' });
    if (!made.ok) throw new Error(made.error.reason);
    const row = await made.data.prepared;
    markTurnLive(row.id);
    const refused = await closeThread('gtai', slug);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error.reason).toContain('running');
    markTurnDone(row.id);
    const closed = await closeThread('gtai', slug);
    expect(closed.ok).toBe(true);
    if (!closed.ok) return;
    expect(closed.data.state).toBe('closed');
    expect(closed.data.worktree).toBeUndefined();
    expect(fs.existsSync(row.worktree!)).toBe(false);
    expect(fx.git(fx.gtai, 'branch', '--list', `studio/${slug}`)).toContain(`studio/${slug}`);
    expect(getThreadRow('gtai', slug)?.state).toBe('closed');
    const again = await closeThread('gtai', slug);
    expect(again.ok).toBe(false);
  });

  it('the inbox cannot be closed', async () => {
    ensureInboxThread('gtai');
    const r = await closeThread('gtai', 'inbox');
    expect(r.ok).toBe(false);
  });
});
