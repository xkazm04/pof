import { afterEach, describe, expect, it, vi } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';
import { buildDocket } from '@/components/floor/hall/docket';
import { finalPlan, newDraft } from '@/components/floor/hall/reply';
import { hallDoors, sendHallWrite } from '@/lib/floor/hallWrites';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';

const castra = buildDocket(floorFixture('castra-clausa').hall, floorFixture('castra-clausa').l0);
const rtai = buildDocket(floorFixture('rtai').hall, floorFixture('rtai').l0);
const pof = buildDocket(floorFixture('pof').hall, floorFixture('pof').l0);

describe('the reply plan: which door, and what it says before Enter', () => {
  it('a conflict choice is an answer on the problem (status/actions)', () => {
    const e = castra.byId.get('castra-clausa:problem:p-106d00ce');
    if (!e) throw new Error('fixture conflict missing');
    expect(finalPlan(e, newDraft(e)).valid).toBe(false);
    const p = finalPlan(e, { ...newDraft(e), pick: e.choices[1].id });
    expect(p.write).toEqual(expect.objectContaining({ door: 'status/actions', body: { kind: 'answer', problemId: 'p-106d00ce', choice: 'Keep side view' } }));
    expect(p.says).toMatch(/Keep side view.*The agent applies it/);
  });

  it('a Studio pick goes to studio/submit with its verdicts and note', () => {
    const e = castra.byId.get('castra-clausa:look.animation') ?? castra.decisions.find((x) => x.exploration && x.variants.length > 1);
    if (!e?.exploration) throw new Error('fixture exploration missing');
    const v = e.variants[0];
    const p = finalPlan(e, { ...newDraft(e), pick: v.id, note: 'warmer light', marks: { [v.id]: 'keep' } });
    expect(p.write?.door).toBe('studio/submit');
    expect(p.write && 'body' in p.write ? p.write.body : null).toEqual({
      explorationId: e.exploration.id, verdicts: [{ variantId: v.id, verdict: 'keep' }], pickVariantId: v.id, note: 'warmer light',
    });
    const round = finalPlan(e, { ...newDraft(e), mode: 'ask', note: 'side view only' });
    expect(round.write && 'body' in round.write ? round.write.body : null).toEqual(expect.objectContaining({ more: { direction: 'side view only' } }));
  });

  it("an agent's draft confirms as proposed, or changes to the owner's answer", () => {
    const e = rtai.decisions.find((x) => x.decision?.proposal && !x.exploration);
    if (!e?.decision) throw new Error('fixture draft missing');
    expect(finalPlan(e, newDraft(e)).write).toEqual(expect.objectContaining({ door: 'status/actions', body: { kind: 'move', dimension: e.decision.dimension, value: 'confirmed', draft: e.decision.proposal } }));
    expect(finalPlan(e, { ...newDraft(e), mode: 'own', note: 'Mine' }).write)
      .toEqual(expect.objectContaining({ body: { kind: 'answer', dimension: e.decision.dimension, value: 'Mine' } }));
  });

  it('a failed check takes a recheck or a review, through the status door, naming the result that was read', () => {
    const judge = pof.ops.find((x) => x.op?.id.includes(':gate:judge-') && x.op.open);
    if (!judge?.op) throw new Error('fixture judge review missing');
    const gate = judge.op.id.split(':').at(-1);
    expect(finalPlan(judge, newDraft(judge))).toMatchObject({ valid: false, write: null });
    expect(finalPlan(judge, { ...newDraft(judge), pick: 'recheck' })).toMatchObject({
      valid: true, label: 'Request recheck', write: { door: 'status/actions', body: { kind: 'recheck', gate, seen: judge.op.at } },
    });
    expect(finalPlan(judge, { ...newDraft(judge), pick: 'review' })).toMatchObject({
      valid: true, label: 'Mark reviewed', write: { door: 'status/actions', body: { kind: 'reviewed', gate } },
    });
  });

  it('casting says no door records it, and sends nothing', () => {
    const v = rtai.voices[0];
    const plan = finalPlan(v, { ...newDraft(v), pick: v.voiceRounds[0]?.takes[0]?.id ?? '' });
    expect(plan.valid).toBe(false);
    expect(plan.write).toBeNull();
  });
});

describe('hallWrites: the existing doors, human-gated by the one header', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('mints a page token, then posts under the shared header', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const data = url.endsWith('/status/gate') ? { token: 'tok-1', expiresAt: 1 } : { inboxId: 'ib-9' };
      return new Response(JSON.stringify({ success: true, data }), { status: 200 });
    }));
    const r = await sendHallWrite('castra-clausa', { door: 'status/actions', body: { kind: 'answer', problemId: 'p-1', choice: 'A' }, says: '' });
    expect(r.ok && r.data.refs.inboxId).toBe('ib-9');
    expect(calls.map((c) => c.url)).toEqual([hallDoors.gate('castra-clausa'), hallDoors.actions('castra-clausa')]);
    const headers = calls[1].init?.headers as Record<string, string>;
    expect(STATUS_GATE_HEADER).toBe('x-poof-gate');
    expect(headers[STATUS_GATE_HEADER]).toBe('tok-1');
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ kind: 'answer', problemId: 'p-1', choice: 'A' });
  });

  it('reports a refusal and sends nothing without a token', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ success: false, error: 'not a browser' }), { status: 403 }));
    vi.stubGlobal('fetch', f);
    const r = await sendHallWrite('rtai', { door: 'studio/handoff', says: '' });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toBe('not a browser. Nothing was sent; your answer is still here.');
    expect(f).toHaveBeenCalledTimes(1);
  });
});
