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
  presetSeats: vi.fn(),
}));
vi.mock('@/lib/decision-studio/councilPort', () => port);

import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setMeta } from '@/lib/game-status/writes';
import { exploreRoot, isInside } from '@/lib/decision-studio/fileArea';
import {
  addRound, listExplorations, listRequests, openExploration, settleRequest, submit,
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

    // Settled: a second pick is refused; verdicts still land.
    const again = submit(g, { explorationId: ex.id, pickVariantId: a.id, verdicts: [] });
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

  it('refuses an unknown preset and a pick combined with more', () => {
    const g = freshGame();
    const ex = openWithRound(g);
    const r = submit(g, { explorationId: ex.id, verdicts: [], more: { direction: 'x', preset: 'nope' } });
    expect(r.ok).toBe(false);
    const both = submit(g, { explorationId: ex.id, verdicts: [], pickVariantId: ex.rounds[0].variants[0].id, more: { direction: 'x' } });
    expect(both.ok).toBe(false);
  });
});
