import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeStudioFixture, type StudioFixture } from '@/__tests__/studio/threads/studioFixture';
import { prepareWorktree, removeWorktree, runGit, studioPathsFor, type StudioPaths } from '@/lib/studio/worktree';
import { snapshotFence, checkFence } from '@/lib/studio/fence';
import { ensureStudioMcpConfig, studioMcpConfigPath } from '@/lib/studio/studioMcp';

let fx: StudioFixture;
let paths: StudioPaths;

beforeAll(() => {
  fx = makeStudioFixture();
  const p = studioPathsFor('gtai');
  if (!p.ok) throw new Error(p.error);
  paths = p.data;
});
afterAll(() => fx.restore());

describe('studioPathsFor', () => {
  it('resolves the gtai declaration against the PoF root and the game root override (never the real repos)', () => {
    expect(paths.engineRoot).toBe(fx.gtai);
    expect(paths.pofRoot).toBe(fx.pof);
    expect(paths.worktreesDir).toBe(fx.worktrees);
    expect(paths.prepFrom).toBe(fx.gtai);
    expect(paths.base).toBe('main');
  });

  it('refuses a game without Studio', () => {
    const r = studioPathsFor('pof');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('no Studio');
  });
});

describe('prepareWorktree / removeWorktree on a temp repo', () => {
  it('adds studio-<slug> on branch studio/<slug> from main and copies the gitignored prep (files and folders)', async () => {
    const r = await prepareWorktree(paths, 'wt-basic');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.worktree).toBe(path.join(fx.worktrees, 'studio-wt-basic'));
    expect(r.data.branch).toBe('studio/wt-basic');
    expect(r.data.warnings).toEqual([]);
    expect(fx.git(r.data.worktree, 'branch', '--show-current').trim()).toBe('studio/wt-basic');
    expect(fs.readFileSync(path.join(r.data.worktree, 'project', 'override.cfg'), 'utf8')).toContain('screen=0');
    expect(fs.existsSync(path.join(r.data.worktree, 'project', 'native', 'bin', 'x.dll'))).toBe(true);
    // The copied prep is ignored, so the new worktree is clean.
    expect(fx.git(r.data.worktree, 'status', '--porcelain').trim()).toBe('');
  });

  it('a missing prep source is a named warning, not a failure', async () => {
    const r = await prepareWorktree({ ...paths, prep: ['project/override.cfg', 'project/missing.bin'] }, 'wt-warn');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.warnings).toEqual([`prep source project/missing.bin is missing in ${fx.gtai}`]);
  });

  it('a prep path that leaves the tree is refused as a warning and never copied', async () => {
    const r = await prepareWorktree({ ...paths, prep: ['../escape'] }, 'wt-escape');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.warnings[0]).toContain('leaves the tree');
  });

  it('an unknown base fails with git\'s reason and leaves nothing behind', async () => {
    const r = await prepareWorktree({ ...paths, base: 'no-such-branch' }, 'wt-bad');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('git worktree add');
    expect(fs.existsSync(path.join(fx.worktrees, 'studio-wt-bad'))).toBe(false);
  });

  it('a checkout killed mid-way (the gtai timeout, 2026-12-13) leaves no folder, no worktree record and no branch', async () => {
    // Real git makes the worktree, then the call reports a timeout: exactly what a killed `worktree add` leaves.
    const killedAdd: typeof runGit = async (cwd, args, t) => {
      const r = await runGit(cwd, args, t);
      if (args[0] === 'worktree' && args[1] === 'add') {
        await runGit(cwd, ['worktree', 'lock', '--reason', 'initializing', args[3]]);
        return { ok: false, error: `git worktree add --quiet failed (timed out): ${r.ok ? '' : r.error}` };
      }
      return r;
    };
    const r = await prepareWorktree(paths, 'wt-killed', killedAdd);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('timed out');
    expect(fs.existsSync(path.join(fx.worktrees, 'studio-wt-killed'))).toBe(false);
    const list = await runGit(paths.engineRoot, ['worktree', 'list']);
    expect(list.ok && list.data.includes('studio-wt-killed')).toBe(false);
    const branches = await runGit(paths.engineRoot, ['branch', '--list', 'studio/wt-killed']);
    expect(branches.ok && branches.data.trim()).toBe('');
  });

  it('a branch that is already there is refused by name and keeps its commits (a new database, the same slug)', async () => {
    const first = await prepareWorktree(paths, 'wt-kept');
    if (!first.ok) throw new Error(first.error);
    fs.writeFileSync(path.join(first.data.worktree, 'design.md'), 'the earlier work');
    fx.git(first.data.worktree, 'add', 'design.md');
    fx.git(first.data.worktree, 'commit', '-q', '-m', 'earlier work');
    const tip = fx.git(fx.gtai, 'rev-parse', 'studio/wt-kept').trim();
    expect((await removeWorktree(paths, first.data.worktree)).ok).toBe(true);

    const again = await prepareWorktree(paths, 'wt-kept');
    expect(again.ok).toBe(false);
    expect(fx.git(fx.gtai, 'branch', '--list', 'studio/wt-kept', '--format=%(objectname)').trim()).toBe(tip);
    if (!again.ok) expect(again.error).toContain('branch studio/wt-kept already exists');
    expect(fs.existsSync(path.join(fx.worktrees, 'studio-wt-kept'))).toBe(false);
  });

  it('remove keeps the branch; a dirty worktree is refused with the reason', async () => {
    const r = await prepareWorktree(paths, 'wt-remove');
    if (!r.ok) throw new Error(r.error);
    fs.writeFileSync(path.join(r.data.worktree, 'draft.md'), 'wip');
    const refused = await removeWorktree(paths, r.data.worktree);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toContain('uncommitted');
    fs.rmSync(path.join(r.data.worktree, 'draft.md'));
    const removed = await removeWorktree(paths, r.data.worktree);
    expect(removed.ok).toBe(true);
    expect(fs.existsSync(r.data.worktree)).toBe(false);
    expect(fx.git(fx.gtai, 'branch', '--list', 'studio/wt-remove').trim()).toContain('studio/wt-remove');
  });

  it('refuses to remove a folder that is not a Studio worktree', async () => {
    const r = await removeWorktree(paths, fx.gtai);
    expect(r.ok).toBe(false);
  });
});

describe('fence', () => {
  it('holds when nothing outside the worktree moved, and names a change in the main checkout, PoF, and the branch', async () => {
    const r = await prepareWorktree(paths, 'wt-fence');
    if (!r.ok) throw new Error(r.error);
    const roots = { engineRoot: fx.gtai, pofRoot: fx.pof, worktree: r.data.worktree };
    const snap = await snapshotFence(roots);
    if (!snap.ok) throw new Error(snap.error);
    // Work inside the worktree, committed on its branch: not a breach.
    fs.writeFileSync(path.join(r.data.worktree, 'design.md'), 'x');
    fx.git(r.data.worktree, 'add', 'design.md');
    fx.git(r.data.worktree, 'commit', '-q', '-m', 'design');
    expect(await checkFence(roots, snap.data, 'studio/wt-fence')).toEqual([]);

    fs.writeFileSync(path.join(fx.gtai, 'stray.txt'), 'oops');
    fs.writeFileSync(path.join(fx.pof, 'stray-pof.txt'), 'oops');
    fx.git(r.data.worktree, 'checkout', '-q', '-b', 'elsewhere');
    const breaches = await checkFence(roots, snap.data, 'studio/wt-fence');
    expect(breaches.some((b) => b.startsWith('game repo main checkout') && b.includes('stray.txt'))).toBe(true);
    expect(breaches.some((b) => b.startsWith('PoF repo') && b.includes('stray-pof.txt'))).toBe(true);
    expect(breaches.some((b) => b.includes('"elsewhere"'))).toBe(true);
    fs.rmSync(path.join(fx.gtai, 'stray.txt'));
    fs.rmSync(path.join(fx.pof, 'stray-pof.txt'));
  });

  it('compares against the snapshot, not against clean (pre-existing WIP is not a breach)', async () => {
    const r = await prepareWorktree(paths, 'wt-wip');
    if (!r.ok) throw new Error(r.error);
    fs.writeFileSync(path.join(fx.pof, 'sibling-wip.txt'), 'theirs');
    const roots = { engineRoot: fx.gtai, pofRoot: fx.pof, worktree: r.data.worktree };
    const snap = await snapshotFence(roots);
    if (!snap.ok) throw new Error(snap.error);
    expect(await checkFence(roots, snap.data, 'studio/wt-wip')).toEqual([]);
    fs.rmSync(path.join(fx.pof, 'sibling-wip.txt'));
  });

  it('a HEAD that moved in the main checkout is a breach', async () => {
    const r = await prepareWorktree(paths, 'wt-head');
    if (!r.ok) throw new Error(r.error);
    const roots = { engineRoot: fx.gtai, pofRoot: fx.pof, worktree: r.data.worktree };
    const snap = await snapshotFence(roots);
    if (!snap.ok) throw new Error(snap.error);
    fx.git(fx.gtai, 'commit', '-q', '--allow-empty', '-m', 'on main');
    const breaches = await checkFence(roots, snap.data, 'studio/wt-head');
    expect(breaches.some((b) => b.includes('HEAD moved'))).toBe(true);
  });
});

describe('studio MCP config', () => {
  it('writes only pof-mcp with the request origin, and rewrites only when the origin changes', () => {
    const a = ensureStudioMcpConfig('http://127.0.0.1:3001');
    expect(a.ok && a.data.changed).toBe(true);
    const file = studioMcpConfigPath();
    expect(file.startsWith(fx.studioDir)).toBe(true);
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(Object.keys(doc.mcpServers)).toEqual(['pof-mcp']);
    expect(doc.mcpServers['pof-mcp'].env.POF_APP_ORIGIN).toBe('http://127.0.0.1:3001');
    expect(doc.mcpServers['pof-mcp'].env.POF_OPERATOR_TOKEN).toBeUndefined();
    const same = ensureStudioMcpConfig('http://127.0.0.1:3001');
    expect(same.ok && same.data.changed).toBe(false);
    process.env.POF_OPERATOR_TOKEN = 'tok';
    const moved = ensureStudioMcpConfig('http://localhost:3005');
    delete process.env.POF_OPERATOR_TOKEN;
    expect(moved.ok && moved.data.changed).toBe(true);
    const doc2 = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(doc2.mcpServers['pof-mcp'].env).toEqual({ POF_APP_ORIGIN: 'http://localhost:3005', POF_OPERATOR_TOKEN: 'tok' });
  });

  it('refuses an origin that is not http(s)://host[:port]', () => {
    expect(ensureStudioMcpConfig('http://x.test/path?q=1').ok).toBe(false);
    expect(ensureStudioMcpConfig('file:///etc').ok).toBe(false);
  });
});
