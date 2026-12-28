/**
 * The Decision Studio service against the per-worker test DB (`POF_DB_PATH`, so the file area is beside it).
 * The council runner is mocked at the Studio's one door (`councilPort`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CouncilRun, CouncilRunInput } from '@/lib/council/types';

const port = vi.hoisted(() => ({
  startCouncilRun: vi.fn(),
  readCouncilRun: vi.fn(),
  revealCouncilRun: vi.fn(),
  stopCouncilRun: vi.fn(),
  presetSeats: vi.fn(),
}));
vi.mock('@/lib/decision-studio/councilPort', () => port);

import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setMeta } from '@/lib/game-status/writes';
import { copyInto, exploreRoot, isInside } from '@/lib/decision-studio/fileArea';
import { getStudioDb } from '@/lib/decision-studio/studioDb';
import {
  addRound, listAnswers, listCouncilRuns, listExplorations, listRequests, openExploration, settleRequest, submit,
} from '@/lib/decision-studio/studio';
import type { Exploration } from '@/lib/decision-studio/types';

let n = 0;
const games: string[] = [];
const freshGame = () => {
  const g = `ds-${process.pid}-${Date.now().toString(36)}-${++n}`;
  games.push(g);
  return g;
};
/** Each fresh game's folder (`<test db dir>/games/<id>`) goes when the file is done. */
afterAll(() => {
  for (const g of games) fs.rmSync(path.dirname(exploreRoot(g)), { recursive: true, force: true });
});
const T0 = new Date('2026-12-18T10:00:00.000Z');
const SEATS = [
  { id: 's1', cli: 'claude' as const, model: 'claude-fable-5-2', effort: 'high' as const, label: 'Fable 5.2 high' },
  { id: 's2', cli: 'codex' as const, model: 'gpt-6.3-astra', effort: 'xhigh' as const, label: 'GPT 6.3 Astra xhigh' },
];

function onboard(gameId: string) {
  const r = setMeta(gameId, { pitch: 'A fortress under siege.', engine: 'Godot' }, { now: T0 });
  if (!r.ok) throw new Error(r.error);
}

function must<T>(r: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

/** A spike folder inside the game's file area (a legal copyFrom source). */
function spikeSource(gameId: string, name: string): string {
  const dir = path.join(exploreRoot(gameId), '_incoming', name);
  fs.mkdirSync(path.join(dir, 'node_modules', 'junk'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html><title>${name}</title><script src="app.js"></script>`);
  fs.writeFileSync(path.join(dir, 'app.js'), 'document.title += "!";');
  fs.writeFileSync(path.join(dir, 'node_modules', 'junk', 'x.js'), '');
  return dir;
}

function openWithRound(gameId: string, blind = false): Exploration {
  const ex = must(openExploration(gameId, 'look.animation', 'Sprites or a cutout rig?', { now: T0 }));
  return must(addRound(gameId, ex.id, {
    direction: 'Two ways to animate the mage', by: 'agent', blind,
    variants: [
      { kind: 'text', summary: 'Cutout rig with 2D bones', body: 'Cheap to iterate.', source: { seat: 'Fable 5.2 high', model: 'claude-fable-5-2', effort: 'high' } },
      { kind: 'spike', summary: 'Hand-drawn sprite sheet', copyFrom: [spikeSource(gameId, 'B')], source: { seat: 'GPT 6.3 Astra xhigh', model: 'gpt-6.3-astra' } },
    ],
  }, { now: T0 }));
}

beforeEach(() => {
  for (const f of Object.values(port)) f.mockReset();
  port.presetSeats.mockImplementation((id: string) => (id === 'fable-high-vs-astra-xhigh' ? SEATS : null));
  port.readCouncilRun.mockReturnValue(null);
});
afterEach(() => vi.clearAllMocks());

describe('open and add a round', () => {
  it('opens one exploration per decision, copies spike files into the round folder, labels A/B', () => {
    const g = freshGame();
    const ex = openWithRound(g);
    expect(ex.state).toBe('exploring');
    expect(ex.rounds).toHaveLength(1);
    const [a, b] = ex.rounds[0].variants;
    expect([a.label, b.label]).toEqual(['A', 'B']);
    expect(b.files).toEqual(['B/index.html', 'B/app.js']);
    const dir = path.join(exploreRoot(g), ex.id, ex.rounds[0].id);
    expect(fs.existsSync(path.join(dir, 'B', 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'B', 'node_modules'))).toBe(false);

    const again = openExploration(g, 'look.animation', 'Again?');
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.status).toBe(409);
    const bad = openExploration(g, 'look.ghost', 'x');
    expect(bad.ok).toBe(false);
  });

  it('refuses a copy source outside the game folder and the file area, and a file not in the round folder', () => {
    const g = freshGame();
    const ex = must(openExploration(g, 'look.art', 'Which style?'));
    const outside = fs.mkdtempSync(path.join(path.dirname(exploreRoot(g)), '..', 'ds-outside-'));
    fs.writeFileSync(path.join(outside, 'x.png'), 'png');
    const r1 = addRound(g, ex.id, { direction: 'd', by: 'agent', variants: [{ kind: 'image', summary: 's', copyFrom: [path.join(outside, 'x.png')] }] });
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error).toMatch(/outside the game folder/);
    const r2 = addRound(g, ex.id, { direction: 'd', by: 'agent', variants: [{ kind: 'image', summary: 's', files: ['../../x.png'] }] });
    expect(r2.ok).toBe(false);
    fs.rmSync(outside, { recursive: true, force: true });
  });
});

describe('submit', () => {
  it('a pick writes the decision answer through recordOwnerAction: the snapshot shows it and an inbox item', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    const [a, b] = ex.rounds[0].variants;
    const res = must(submit(g, {
      explorationId: ex.id, pickVariantId: b.id,
      verdicts: [{ variantId: a.id, verdict: 'drop', note: 'too stiff' }, { variantId: b.id, verdict: 'keep' }],
    }, { now: new Date(T0.getTime() + 1000) }));
    expect(res.inboxId).toBeTruthy();
    expect(res.exploration.state).toBe('picked');
    expect(res.exploration.pickedVariantId).toBe(b.id);
    expect(res.exploration.rounds[0].variants[0]).toMatchObject({ verdict: 'drop', note: 'too stiff' });

    const snap = buildSnapshot(g, new Date(T0.getTime() + 2000));
    const dim = snap?.dimensions['look.animation'] as { answer?: string; state?: string } | undefined;
    expect(dim?.answer).toBe('Hand-drawn sprite sheet (picked in Decision Studio: look.animation round 1 B)');
    expect(dim?.state).toBe('confirmed');
    expect(snap?.inbox.pending).toBe(1);

    // Settled: the same pick again is refused (moving it is in questionsTrue.test.ts); verdicts still land.
    const again = submit(g, { explorationId: ex.id, pickVariantId: b.id, verdicts: [] });
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.status).toBe(409);
    expect(submit(g, { explorationId: ex.id, verdicts: [{ variantId: a.id, verdict: 'none' }] }).ok).toBe(true);
  });

  it('a pick on a game with no status is refused and changes nothing', () => {
    const g = freshGame();
    const ex = openWithRound(g);
    const r = submit(g, { explorationId: ex.id, pickVariantId: ex.rounds[0].variants[0].id, verdicts: [{ variantId: ex.rounds[0].variants[0].id, verdict: 'keep' }] });
    expect(r.ok).toBe(false);
    const [after] = listExplorations(g);
    expect(after.state).toBe('exploring');
    expect(after.rounds[0].variants[0].verdict).toBe('none');
  });

  it('a blind round hides source until the exploration is picked', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g, true);
    for (const v of listExplorations(g)[0].rounds[0].variants) expect(v.source).toBeUndefined();
    must(submit(g, { explorationId: ex.id, pickVariantId: ex.rounds[0].variants[0].id, verdicts: [] }));
    const shown = listExplorations(g)[0].rounds[0].variants;
    expect(shown[0].source).toEqual({ seat: 'Fable 5.2 high', model: 'claude-fable-5-2', effort: 'high' });
    expect(shown[1].source).toEqual({ seat: 'GPT 6.3 Astra xhigh', model: 'gpt-6.3-astra' });
  });

  it('override creates an owner round with one variant and picks it', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    const res = must(submit(g, { explorationId: ex.id, override: 'Skeletal rig, 12 fps stepped', verdicts: [] }));
    const owner = res.exploration.rounds[1];
    expect(owner).toMatchObject({ n: 2, by: 'owner', blind: false });
    expect(owner.variants).toHaveLength(1);
    expect(res.exploration.pickedVariantId).toBe(owner.variants[0].id);
    const dim = buildSnapshot(g)?.dimensions['look.animation'] as { answer?: string } | undefined;
    expect(dim?.answer).toBe('Skeletal rig, 12 fps stepped (picked in Decision Studio: look.animation round 2 A)');
  });

  it('more without a preset creates a request for the chat agent; it settles once', () => {
    const g = freshGame();
    const ex = openWithRound(g);
    const res = must(submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'Try a painterly take' } }));
    expect(res.requestId).toBeTruthy();
    expect(port.startCouncilRun).not.toHaveBeenCalled();
    const pending = listRequests(g);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ id: res.requestId, explorationId: ex.id, direction: 'Try a painterly take', state: 'pending' });
    expect(must(settleRequest(g, { id: res.requestId as string, state: 'done', note: 'round 2 added' })).state).toBe('done');
    const twice = settleRequest(g, { id: res.requestId as string, state: 'done' });
    expect(twice.ok).toBe(false);
    if (!twice.ok) expect(twice.status).toBe(409);
    expect(listRequests(g)).toHaveLength(0);
  });

  it('more with a preset starts a council run into the next round folder; the finished run lands as a blind round', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    port.startCouncilRun.mockImplementation((input: CouncilRunInput): CouncilRun => ({
      id: 'run-1', mode: input.mode, brief: input.brief, seats: input.seats, blind: true, origin: input.origin,
      outDir: input.outDir, state: 'queued', createdAt: T0.toISOString(), outputs: [],
    }));
    const res = must(submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'Show both as images', preset: 'fable-high-vs-astra-xhigh', kind: 'image' } }));
    expect(res.councilRunId).toBe('run-1');
    expect(port.startCouncilRun).toHaveBeenCalledTimes(1);
    const input = port.startCouncilRun.mock.calls[0][0] as CouncilRunInput;
    expect(input.origin).toBe(`studio:${ex.id}`);
    expect(input.seats).toEqual(SEATS);
    expect(input.brief.kind).toBe('image');
    expect(input.blind).toBe(true);
    expect(isInside(exploreRoot(g), input.outDir)).toBe(true);
    expect(input.outDir).toBe(path.join(exploreRoot(g), ex.id, res.roundId as string));

    // Still running: no round yet.
    port.readCouncilRun.mockReturnValue({ ...port.startCouncilRun.mock.results[0].value, state: 'running' });
    expect(listExplorations(g)[0].rounds).toHaveLength(1);

    // Done: seat s1 drew a file, seat s2 failed.
    fs.mkdirSync(path.join(input.outDir, 's1'), { recursive: true });
    fs.writeFileSync(path.join(input.outDir, 's1', 'mage.png'), 'png');
    port.readCouncilRun.mockReturnValue({
      ...port.startCouncilRun.mock.results[0].value, state: 'done',
      outputs: [
        { id: 'o1', runId: 'run-1', seatId: 's1', label: 'A', state: 'done', kind: 'image', files: ['s1/mage.png'] },
        { id: 'o2', runId: 'run-1', seatId: 's2', label: 'B', state: 'failed', kind: 'image', error: 'timeout' },
      ],
    });
    const [landed] = listExplorations(g);
    expect(landed.rounds).toHaveLength(2);
    const r2 = landed.rounds[1];
    expect(r2).toMatchObject({ id: res.roundId, n: 2, by: 'council', blind: true, councilRunId: 'run-1', direction: 'Show both as images' });
    expect(r2.variants).toHaveLength(1);
    expect(r2.variants[0]).toMatchObject({ label: 'A', kind: 'image', files: ['s1/mage.png'] });
    expect(r2.variants[0].source).toBeUndefined();

    // The pick reveals the run and shows the seat.
    must(submit(g, { explorationId: ex.id, pickVariantId: r2.variants[0].id, verdicts: [] }));
    expect(port.revealCouncilRun).toHaveBeenCalledWith('run-1');
    expect(listExplorations(g)[0].rounds[1].variants[0].source).toEqual({ seat: 'Fable 5.2 high', model: 'claude-fable-5-2', effort: 'high' });
  });

  /** The runner double: every start is a new running run, readable by id. */
  const runningRuns = () => {
    const runs = new Map<string, CouncilRun>();
    port.startCouncilRun.mockImplementation((input: CouncilRunInput): CouncilRun => {
      const run: CouncilRun = {
        id: `live-${++n}`, mode: input.mode, brief: input.brief, seats: input.seats, blind: true, origin: input.origin,
        outDir: input.outDir, state: 'running', createdAt: T0.toISOString(), outputs: [],
      };
      runs.set(run.id, run);
      return run;
    });
    port.readCouncilRun.mockImplementation((id: string) => runs.get(id) ?? null);
    return runs;
  };
  const PRESET = 'fable-high-vs-astra-xhigh';

  it('a second council round is refused while one is running, and allowed once the first is finished', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    const runs = runningRuns();
    const ask = () => submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'Two more ways', preset: PRESET, kind: 'text' } });
    const first = must(ask());
    const twice = ask();
    expect(port.startCouncilRun).toHaveBeenCalledTimes(1);
    expect(twice).toMatchObject({ ok: false, status: 409 });
    if (!twice.ok) expect(twice.error).toMatch(/already working/);

    const run = runs.get(first.councilRunId as string) as CouncilRun;
    runs.set(run.id, { ...run, state: 'done', outputs: [{ id: 'o1', runId: run.id, seatId: 's1', label: 'A', state: 'done', kind: 'text', text: 'Paper dolls' }] });
    must(ask());
    expect(port.startCouncilRun).toHaveBeenCalledTimes(2);
    expect(listExplorations(g)[0].rounds.map((r) => r.id)).toContain(first.roundId);
  });

  it('a pick stops the council run still working on that decision; its late round can never land', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    runningRuns();
    const { councilRunId } = must(submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'More', preset: PRESET, kind: 'text' } }));
    must(submit(g, { explorationId: ex.id, pickVariantId: ex.rounds[0].variants[0].id, verdicts: [] }));
    expect(port.stopCouncilRun.mock.calls).toEqual([[councilRunId]]);
    expect(listCouncilRuns(g)).toEqual([expect.objectContaining({ runId: councilRunId, state: 'failed', note: 'stopped: the decision was made' })]);
  });

  it('an exploration can be set aside with a note, stops its council run, and can be taken up again', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    runningRuns();
    const { councilRunId } = must(submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'More', preset: PRESET, kind: 'text' } }));
    const aside = must(submit(g, { explorationId: ex.id, verdicts: [], park: true, note: 'After the demo' }));
    expect(aside.exploration).toMatchObject({ state: 'parked', ownerNote: 'After the demo' });
    expect(aside.requestId).toBeUndefined();
    expect(port.stopCouncilRun.mock.calls).toEqual([[councilRunId]]);
    expect(listCouncilRuns(g)).toEqual([expect.objectContaining({ state: 'failed', note: 'stopped: the question was set aside' })]);
    expect(submit(g, { explorationId: ex.id, verdicts: [], park: true })).toMatchObject({ ok: false, status: 409 });
    expect(submit(g, { explorationId: ex.id, verdicts: [], pickVariantId: ex.rounds[0].variants[0].id })).toMatchObject({ ok: false, status: 409 });
    expect(must(submit(g, { explorationId: ex.id, verdicts: [], park: false })).exploration.state).toBe('exploring');
    // Another question opened on the decision meanwhile stays the only open one.
    must(submit(g, { explorationId: ex.id, verdicts: [], park: true }));
    must(openExploration(g, 'look.animation', 'A second question', { now: T0 }));
    expect(submit(g, { explorationId: ex.id, verdicts: [], park: false })).toMatchObject({ ok: false, status: 409 });
    expect(submit(g, { explorationId: ex.id, verdicts: [], park: true, override: 'x' })).toMatchObject({ ok: false, status: 400 });
  });

  it('a pick lands a run that had already finished, and stops nothing', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    const runs = runningRuns();
    const { councilRunId, roundId } = must(submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'More', preset: PRESET, kind: 'text' } }));
    const run = runs.get(councilRunId as string) as CouncilRun;
    runs.set(run.id, { ...run, state: 'done', outputs: [{ id: 'o1', runId: run.id, seatId: 's1', label: 'A', state: 'done', kind: 'text', text: 'Paper dolls' }] });
    must(submit(g, { explorationId: ex.id, pickVariantId: ex.rounds[0].variants[0].id, verdicts: [] }));
    expect(port.stopCouncilRun).not.toHaveBeenCalled();
    expect(listExplorations(g)[0].rounds.map((r) => r.id)).toContain(roundId);
  });

  it('a council run that cannot be recorded is stopped, and the answer says so', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    const other = must(openExploration(g, 'look.art', 'Which style?', { now: T0 }));
    runningRuns();
    const more = { direction: 'More', preset: PRESET, kind: 'text' as const };
    const { councilRunId } = must(submit(g, { explorationId: ex.id, verdicts: [], more }));
    // The same run id a second time: the record is refused by its primary key after the seats have started.
    port.startCouncilRun.mockReturnValue({ ...port.startCouncilRun.mock.results[0].value });
    const r = submit(g, { explorationId: other.id, verdicts: [], more });
    expect(r.ok).toBe(false);
    expect(port.stopCouncilRun.mock.calls).toEqual([[councilRunId]]);
    if (!r.ok) expect(r.error).toMatch(/could not be recorded, so it was stopped/);
  });

  it('a council run that does not start keeps the direction as a request the agent can serve', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    runningRuns();
    port.startCouncilRun.mockImplementation(() => { throw new Error('no seat could be prepared'); });
    const r = must(submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'Colder light, wider streets', preset: PRESET, kind: 'text' as const } }));
    expect(r.councilRunId).toBeUndefined();
    expect(r.note).toMatch(/did not start.*no seat could be prepared/);
    expect(listRequests(g)).toMatchObject([{ id: r.requestId, direction: 'Colder light, wider streets', kind: 'text' }]);
  });

  it('answers that can not be read say so, not that a write failed', () => {
    const g = freshGame();
    onboard(g);
    const broken = vi.spyOn(getStudioDb(), 'prepare').mockImplementation(() => { throw new Error('disk I/O error'); });
    const r = listAnswers(g);
    broken.mockRestore();
    expect(r).toMatchObject({ ok: false, status: 500, error: 'the answers could not be read: disk I/O error' });
  });

  it('two sources whose names differ only in case are refused: Windows would keep one of them', () => {
    const g = freshGame();
    const from = ['one/A.txt', 'two/a.txt'].map((f) => {
      const p = path.join(exploreRoot(g), '_incoming', f);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, f);
      return p;
    });
    const r = copyInto(from, path.join(exploreRoot(g), 'out'), [fs.realpathSync(exploreRoot(g))]);
    expect(r).toEqual({ ok: false, error: 'copyFrom: two sources both give a.txt' });
  });

  it('work kept from a stopped seat lands as a variant that says it is unfinished', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    const runs = runningRuns();
    const { councilRunId } = must(submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'Two pages', preset: PRESET, kind: 'spike' } }));
    const run = runs.get(councilRunId as string) as CouncilRun;
    for (const s of ['s1', 's2']) {
      fs.mkdirSync(path.join(run.outDir, s), { recursive: true });
      fs.writeFileSync(path.join(run.outDir, s, 'index.html'), `<p>${s}</p>`);
    }
    runs.set(run.id, {
      ...run, state: 'done', outputs: [
        { id: 'o1', runId: run.id, seatId: 's1', label: 'A', state: 'done', kind: 'spike', files: ['s1/index.html'], text: 'A calm page' },
        { id: 'o2', runId: run.id, seatId: 's2', label: 'B', state: 'failed', kind: 'spike', files: ['s2/index.html'], error: 'timeout after 40 min', partial: true },
      ],
    });
    const round = listExplorations(g)[0].rounds[1];
    expect(round.variants.map((v) => v.files)).toEqual([['s1/index.html'], ['s2/index.html']]);
    expect(round.variants[1].summary).toBe('Unfinished: this seat was stopped before it was done');
    expect(listCouncilRuns(g)[0].note).toMatch(/B: timeout after 40 min/);
  });

  it('the note of a blind run names no model until the pick, then says it all', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    const runs = runningRuns();
    const { councilRunId } = must(submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'Say why', preset: PRESET, kind: 'text' } }));
    const run = runs.get(councilRunId as string) as CouncilRun;
    runs.set(run.id, {
      ...run, state: 'done', outputs: [
        { id: 'o1', runId: run.id, seatId: 's1', label: 'A', state: 'failed', kind: 'text', error: 'claude: Claude Fable 5.2 usage limit reached' },
        { id: 'o2', runId: run.id, seatId: 's2', label: 'B', state: 'done', kind: 'text', text: 'Bones' },
      ],
    });
    const round = listExplorations(g)[0].rounds[1];
    expect(listCouncilRuns(g)[0].note).toBe('some seats failed: A: <seat> usage limit reached');
    must(submit(g, { explorationId: ex.id, verdicts: [], pickVariantId: round.variants[0].id }));
    expect(listCouncilRuns(g)[0].note).toBe('some seats failed: A: claude: Claude Fable 5.2 usage limit reached');
  });

  it('a council answer on one long line is kept whole in the body', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    const runs = runningRuns();
    const { councilRunId } = must(submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'Say why', preset: PRESET, kind: 'text' } }));
    const text = `${'reason '.repeat(130)}and the conclusion`;
    const run = runs.get(councilRunId as string) as CouncilRun;
    runs.set(run.id, { ...run, state: 'done', outputs: [{ id: 'o1', runId: run.id, seatId: 's1', label: 'A', state: 'done', kind: 'text', text }] });
    const [v] = listExplorations(g)[0].rounds[1].variants;
    expect(v.body).toBe(text);
  });

  it('a request says which kind of round the owner asked for', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    must(submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'Draw it', kind: 'image' } }));
    must(submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'Anything else?' } }));
    expect(listRequests(g).map((r) => [r.direction, r.kind])).toEqual([['Draw it', 'image'], ['Anything else?', undefined]]);
    expect(must(listAnswers(g)).answers[0].pendingRequests.map((r) => r.kind)).toEqual(['image', undefined]);
  });

  it('a council run that cannot be landed is settled with its reason and does not hold back the next one', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    const other = must(openExploration(g, 'look.art', 'Which style?', { now: T0 }));
    const runs = runningRuns();
    const ask = (id: string) => must(submit(g, { explorationId: id, verdicts: [], more: { direction: 'More', preset: PRESET, kind: 'text' } })).councilRunId as string;
    const [broken, good] = [ask(ex.id), ask(other.id)].map((id) => runs.get(id) as CouncilRun);
    runs.set(broken.id, { ...broken, state: 'done', outputs: null as unknown as CouncilRun['outputs'] });
    runs.set(good.id, { ...good, state: 'done', outputs: [{ id: 'o1', runId: good.id, seatId: 's1', label: 'A', state: 'done', kind: 'text', text: 'Ink' }] });
    expect(listExplorations(g).find((e) => e.id === other.id)?.rounds).toHaveLength(1);
    const settled = listCouncilRuns(g);
    expect(settled.find((r) => r.runId === good.id)?.state).toBe('landed');
    expect(settled.find((r) => r.runId === broken.id)).toMatchObject({ state: 'failed', note: expect.stringMatching(/^could not be landed: /) });
  });

  it('a note travels with a pick: stored on the exploration and appended to the decision answer', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    const b = ex.rounds[0].variants[1];
    const res = must(submit(g, { explorationId: ex.id, pickVariantId: b.id, verdicts: [], note: '  but darker ' }, { now: new Date(T0.getTime() + 1000) }));
    expect(res.exploration.ownerNote).toBe('but darker');
    const dim = buildSnapshot(g, new Date(T0.getTime() + 2000))?.dimensions['look.animation'] as { answer?: string } | undefined;
    expect(dim?.answer).toBe('Hand-drawn sprite sheet - owner note: but darker (picked in Decision Studio: look.animation round 1 B)');
  });

  it('a note travels with more and with verdicts alone; the latest wins and the history is kept', () => {
    const g = freshGame();
    const ex = openWithRound(g);
    must(submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'warmer' }, note: 'keep it readable' }, { now: new Date(T0.getTime() + 1000) }));
    const res = must(submit(g, { explorationId: ex.id, verdicts: [], note: 'actually, cooler' }, { now: new Date(T0.getTime() + 2000) }));
    expect(res.exploration.ownerNote).toBe('actually, cooler');
    const [a] = must(listAnswers(g)).answers;
    expect(a.notes).toEqual([
      { note: 'keep it readable', with: 'more', at: new Date(T0.getTime() + 1000).toISOString() },
      { note: 'actually, cooler', with: 'note', at: new Date(T0.getTime() + 2000).toISOString() },
    ]);
    expect(submit(g, { explorationId: ex.id, verdicts: [], note: 'x'.repeat(2001) }).ok).toBe(false);
  });

  it('a note with no pick also becomes a pending request for the agent (direction = the note)', () => {
    const g = freshGame();
    const ex = openWithRound(g);
    const a = ex.rounds[0].variants[0];
    const res = must(submit(g, { explorationId: ex.id, verdicts: [{ variantId: a.id, verdict: 'drop' }], note: 'Use the walls as the HUD' }));
    expect(res.requestId).toBeTruthy();
    expect(res.exploration.state).toBe('exploring');
    expect(listRequests(g)).toEqual([expect.objectContaining({ id: res.requestId, explorationId: ex.id, direction: 'Use the walls as the HUD', state: 'pending' })]);
    expect(must(listAnswers(g)).answers[0].pendingRequests).toEqual([expect.objectContaining({ id: res.requestId, direction: 'Use the walls as the HUD' })]);
    // Verdicts alone queue nothing.
    const quiet = must(submit(g, { explorationId: ex.id, verdicts: [{ variantId: a.id, verdict: 'keep' }] }));
    expect(quiet.requestId).toBeUndefined();
    expect(listRequests(g)).toHaveLength(1);
  });

  it('a note with a pick is appended to the answer and kept for the agent, but queues no request', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    const res = must(submit(g, { explorationId: ex.id, verdicts: [], pickVariantId: ex.rounds[0].variants[1].id, note: 'darker' }));
    expect(res.requestId).toBeUndefined();
    expect(listRequests(g)).toHaveLength(0);
    expect(must(listAnswers(g)).answers[0].notes.map((n) => [n.note, n.with])).toEqual([['darker', 'pick']]);
  });

  it('a note on a picked decision is saved but queues no request', () => {
    const g = freshGame();
    onboard(g);
    const ex = openWithRound(g);
    must(submit(g, { explorationId: ex.id, verdicts: [], pickVariantId: ex.rounds[0].variants[0].id }));
    const res = must(submit(g, { explorationId: ex.id, verdicts: [], note: 'revisit after the demo' }));
    expect(res.requestId).toBeUndefined();
    expect(res.exploration.ownerNote).toBe('revisit after the demo');
    expect(listRequests(g)).toHaveLength(0);
  });

  it('refuses an unknown preset and a pick combined with more', () => {
    const g = freshGame();
    const ex = openWithRound(g);
    const r = submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'x', preset: 'nope' } });
    expect(r.ok).toBe(false);
    const both = submit(g, { explorationId: ex.id, verdicts: [], pickVariantId: ex.rounds[0].variants[0].id, more: { direction: 'x' } });
    expect(both.ok).toBe(false);
  });
});

describe('recommended and answers', () => {
  it('recommended round-trips through addRound and the list; a non-boolean is refused', () => {
    const g = freshGame();
    const ex = must(openExploration(g, 'play.loop', 'What is the loop?', { now: T0 }));
    const r = must(addRound(g, ex.id, {
      direction: 'Three loops', by: 'agent',
      variants: [{ kind: 'text', summary: 'Siege' }, { kind: 'text', summary: 'Raid', recommended: true }],
    }, { now: T0 }));
    expect(r.rounds[0].variants.map((v) => v.recommended)).toEqual([undefined, true]);
    expect(listExplorations(g)[0].rounds[0].variants[1].recommended).toBe(true);
    const bad = addRound(g, ex.id, { direction: 'd', by: 'agent', variants: [{ kind: 'text', summary: 's', recommended: 'yes' as unknown as boolean }] });
    expect(bad.ok).toBe(false);
  });

  it('answers lists the explorations changed since a time: pick, override, note, verdicts and pending requests', () => {
    const g = freshGame();
    onboard(g);
    const ex1 = openWithRound(g);
    const ex2 = must(openExploration(g, 'play.loop', 'What is the loop?', { now: T0 }));
    must(addRound(g, ex2.id, { direction: 'd', by: 'agent', variants: [{ kind: 'text', summary: 'Siege' }] }, { now: T0 }));
    const t1 = new Date(T0.getTime() + 60_000);
    const [a, b] = ex1.rounds[0].variants;
    must(submit(g, { explorationId: ex1.id, pickVariantId: b.id, verdicts: [{ variantId: a.id, verdict: 'drop', note: 'stiff' }], note: 'darker' }, { now: t1 }));

    const all = must(listAnswers(g));
    expect(all.answers.map((x) => x.explorationId)).toEqual([ex2.id, ex1.id]);
    const since = must(listAnswers(g, new Date(T0.getTime() + 1).toISOString()));
    expect(since.answers).toHaveLength(1);
    expect(since.next).toBe(t1.toISOString());
    expect(since.answers[0]).toMatchObject({
      explorationId: ex1.id, dimension: 'look.animation', state: 'picked', ownerNote: 'darker',
      picked: { variantId: b.id, label: 'B', round: 1, summary: 'Hand-drawn sprite sheet' },
      verdicts: [{ variantId: a.id, label: 'A', round: 1, verdict: 'drop', note: 'stiff' }],
      pendingRequests: [],
    });
    expect(since.answers[0].override).toBeUndefined();
    expect(must(listAnswers(g, t1.toISOString())).answers).toEqual([]);

    // An override and a "more" request show up after the next cursor.
    const t2 = new Date(t1.getTime() + 60_000);
    const rq = must(submit(g, { explorationId: ex2.id, verdicts: [], more: { direction: 'faster' } }, { now: t2 }));
    const later = must(listAnswers(g, since.next));
    expect(later.answers).toHaveLength(1);
    expect(later.answers[0].pendingRequests).toEqual([{ id: rq.requestId, direction: 'faster', createdAt: t2.toISOString() }]);
    must(submit(g, { explorationId: ex2.id, verdicts: [], override: 'A siege that turns into a raid' }, { now: new Date(t2.getTime() + 1000) }));
    const own = must(listAnswers(g, t2.toISOString())).answers[0];
    expect(own).toMatchObject({ state: 'picked', override: 'A siege that turns into a raid', picked: { label: 'A', round: 2 } });

    const badSince = listAnswers(g, 'yesterday');
    expect(badSince.ok).toBe(false);
    if (!badSince.ok) expect(badSince.status).toBe(400);
  });
});
