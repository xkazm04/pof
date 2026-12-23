// @vitest-environment node
/**
 * scripts/visual-gen/pof_tripo_animate.mjs, driven in a real child with a stubbed fetch.
 * FAKES ONLY: nothing here reaches Tripo.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { runVisualGenCli, type StubRule } from '@/__tests__/scripts/visualGenCliHarness';

const task = (id: string) => ({ body: { code: 0, data: { task_id: id } } });
const done = (output: unknown) => ({ body: { code: 0, data: { status: 'success', output } } });
const rules = (prerig: unknown): StubRule[] => [
  { method: 'POST', match: '/task', responses: [task('pre'), task('rig'), task('anim')] },
  { method: 'GET', match: '/task/pre', responses: [done(prerig)] },
  { method: 'GET', match: '/task/rig', responses: [done({})] },
  { method: 'GET', match: '/task/anim', responses: [done({ model: 'https://cdn.test/o.fbx' })] },
  { method: 'GET', match: 'cdn.test', responses: [{ body: 'FBX' }] },
];
const run = (args: string[], r: StubRule[] = rules({ riggable: true, rig_type: 'biped' })) =>
  runVisualGenCli('pof_tripo_animate.mjs', args, r, { TRIPO_API_KEY: 'fake' });
const OK = ['--model-task', 'm1', '--output', '{dir}/o.fbx'];

describe('pof_tripo_animate.mjs', () => {
  it('control: a riggable biped goes prerig -> rig -> anim -> file', () => {
    const r = run(OK);
    expect(r.stdout).toContain('POF_TRIPO_DONE=');
    expect(r.calls.filter((c) => c.startsWith('POST'))).toHaveLength(3);
  });

  it('a prerigcheck that answers nothing stops before the paid rig', () => {
    const r = run(OK, rules({}));
    expect(r.stdout).toContain('POF_TRIPO_ERROR=');
    expect(r.status).toBe(1);
    expect(r.calls.filter((c) => c.startsWith('POST'))).toHaveLength(1);
  });

  it('--force-rig still overrides an unanswered prerigcheck', () => {
    const r = run([...OK, '--force-rig'], rules({}));
    expect(r.stdout).toContain('POF_TRIPO_DONE=');
  });

  it.each([
    ['a bare --output', ['--model-task', 'm1', '--output']],
    ['a bare --model-task', ['--output', '{dir}/o.fbx', '--model-task']],
  ])('%s is refused before any paid task', (_name, args) => {
    const r = run(args);
    expect(r.stdout).toContain('POF_TRIPO_ERROR=');
    expect(r.status).toBe(1);
    expect(r.calls).toEqual([]);
  });

  describe('a retarget that is already paid for can be collected', () => {
    const POLL = { POF_TRIPO_ANIM_POLL_MS: '40' };
    const stuck = (): StubRule[] => [
      { method: 'POST', match: '/task', responses: [task('pre'), task('rig'), task('anim')] },
      { method: 'GET', match: '/task/pre', responses: [done({ riggable: true, rig_type: 'biped' })] },
      { method: 'GET', match: '/task/rig', responses: [done({})] },
      { method: 'GET', match: '/task/anim', responses: [{ body: { code: 0, data: { status: 'running', progress: 10 } } }] },
    ];
    const runEnv = (args: string[], r: StubRule[]) =>
      runVisualGenCli('pof_tripo_animate.mjs', args, r, { TRIPO_API_KEY: 'fake', ...POLL });
    const resumeFlags = (stdout: string) => (/POF_TRIPO_RESUME=(.*)/.exec(stdout)?.[1] ?? '').trim();

    it('a poll window spent prints the resume flags', () => {
      const r = runEnv(OK, stuck());
      expect(r.stdout).toContain('POF_TRIPO_ERROR=anim timed out');
      expect(resumeFlags(r.stdout)).toContain('--anim-task anim');
    });

    it('a retarget whose status is "unknown" keeps its resume flags', () => {
      const r = stuck();
      r[3].responses = [{ body: { code: 0, data: { status: 'unknown' } } }];
      const out = runEnv(OK, r);
      expect(out.stdout).toContain('POF_TRIPO_ERROR=anim timed out (last status: unknown)');
      expect(resumeFlags(out.stdout)).toContain('--anim-task anim');
    });

    it('a failed download prints the resume flags', () => {
      const r = run(OK, [...rules({ riggable: true, rig_type: 'biped' }).slice(0, 4), { method: 'GET', match: 'cdn.test', responses: [{ status: 500, body: 'x' }] }]);
      expect(r.stdout).toContain('POF_TRIPO_ERROR=download 500');
      expect(resumeFlags(r.stdout)).toContain('--anim-task anim');
    });

    it('one dropped poll does not end a run whose retarget is paid for', () => {
      const r = rules({ riggable: true, rig_type: 'biped' });
      r[3].responses.unshift({ drop: 'fetch failed' });
      const out = run(OK, r);
      expect(out.stdout).toContain('POF_TRIPO_DONE=');
      expect(out.calls.filter((c) => c.startsWith('POST'))).toHaveLength(3);
    });

    it.each([
      ['a dropped download', { drop: 'fetch failed' }],
      ['an empty download', { body: '' }],
    ])('%s prints the resume flags and writes no file', (_name, answer) => {
      const r = run(OK, [...rules({ riggable: true, rig_type: 'biped' }).slice(0, 4), { method: 'GET', match: 'cdn.test', responses: [answer] }]);
      expect(r.stdout).not.toContain('POF_TRIPO_DONE=');
      expect(r.status).toBe(1);
      expect(resumeFlags(r.stdout)).toContain('--anim-task anim');
      expect(existsSync(join(r.dir, 'o.fbx'))).toBe(false);
    });

    it('a rig that outlives its poll window can be collected, with 1 POST left to pay', () => {
      const waiting = stuck();
      waiting[2].responses = [{ body: { code: 0, data: { status: 'running', progress: 10 } } }];
      const first = runEnv([...OK, '--animation', 'preset:walk'], waiting);
      expect(first.stdout).toContain('POF_TRIPO_ERROR=rig timed out');
      const [head, outJson] = resumeFlags(first.stdout).split(' --output ');
      expect(head).toBe('--rig-task rig --animation preset:walk');
      const later = rules({});
      later[0].responses = [task('anim')];
      const again = run([...head.split(' '), '--output', JSON.parse(outJson) as string], later);
      expect(again.stdout).toContain('POF_TRIPO_DONE=');
      expect(again.calls.filter((c) => c.startsWith('POST'))).toHaveLength(1);
      expect(again.calls.findIndex((c) => c.includes('/task/rig'))).toBe(0); // waits for the rig before paying
    });

    it('a retarget Tripo refuses to start keeps the paid rig', () => {
      const r = rules({ riggable: true, rig_type: 'biped' });
      r[0].responses = [task('pre'), task('rig'), { body: { code: 2010, message: 'not enough credit' } }];
      expect(resumeFlags(run(OK, r).stdout)).toContain('--rig-task rig');
    });

    it('control: a rig that failed has nothing to resume', () => {
      const r = rules({ riggable: true, rig_type: 'biped' });
      r[2].responses = [{ body: { code: 0, data: { status: 'failed' } } }];
      expect(run(OK, r).stdout).not.toContain('POF_TRIPO_RESUME=');
    });

    it('--anim-task collects the file with 0 POST', () => {
      const r = run(['--anim-task', 'anim', '--output', '{dir}/o.fbx']);
      expect(r.stdout).toContain('POF_TRIPO_DONE=');
      expect(r.calls.filter((c) => c.startsWith('POST'))).toHaveLength(0);
    });

    it('the printed resume flags, replayed, issue 0 POST and collect the file', () => {
      const first = run(OK, [...rules({ riggable: true, rig_type: 'biped' }).slice(0, 4), { method: 'GET', match: 'cdn.test', responses: [{ status: 500, body: 'x' }] }]);
      const [head, outJson] = resumeFlags(first.stdout).split(' --output ');
      const flags = [...head.split(' '), '--output', JSON.parse(outJson) as string];
      const again = run(flags);
      expect(again.stdout).toContain('POF_TRIPO_DONE=');
      expect(again.calls.filter((c) => c.startsWith('POST'))).toHaveLength(0);
    });
  });
});
