import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/one-shot/propose/route';
import { startExecution } from '@/lib/claude-terminal/cli-service';
import { buildProposalPrompt } from '@/lib/one-shot/design-prompts';

const MOCK_DISTRIBUTION = {
  catalogId: 'items',
  total: 2,
  byAttribute: { type: { Weapon: 1, Armor: 1 } },
  underrepresented: [],
  sample: [{ id: 'e1', catalogId: 'items', name: 'Iron Sword', categoryPath: [], tags: [], lifecycle: 'planned' as const, data: { type: 'Weapon', rarity: 'Common' } }],
};

vi.mock('@/lib/catalog/seed', () => ({
  seededEntities: vi.fn().mockReturnValue([
    { id: 'e1', catalogId: 'items', name: 'Iron Sword', categoryPath: [], tags: [], lifecycle: 'planned', data: {} },
  ]),
}));

vi.mock('@/lib/one-shot/design-prompts', () => ({
  buildProposalPrompt: vi.fn().mockReturnValue('mock prompt'),
}));

vi.mock('@/lib/project-rules-db', () => ({ listRules: () => [] }));

vi.mock('@/lib/claude-terminal/cli-service', () => ({
  startExecution: vi.fn().mockReturnValue('exec-123'),
  awaitCallback: vi.fn().mockResolvedValue({ name: 'Void Staff', data: { type: 'Weapon', rarity: 'Rare' }, rationale: 'fills a gap' }),
}));

afterEach(() => { vi.restoreAllMocks(); });

function makePost(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/one-shot/propose', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/one-shot/propose', () => {
  it('returns 400 when catalogId is missing', async () => {
    const res = await POST(makePost({ distribution: MOCK_DISTRIBUTION }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  it('returns 400 when distribution is missing', async () => {
    const res = await POST(makePost({ catalogId: 'items' }));
    expect(res.status).toBe(400);
  });

  it('returns a proposal with name, data, rationale, issues on success', async () => {
    const res = await POST(makePost({ catalogId: 'items', distribution: MOCK_DISTRIBUTION }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.name).toBe('Void Staff');
    expect(Array.isArray(body.data.issues)).toBe(true);
    expect(typeof body.data.rationale).toBe('string');
  });

  it('opts the autonomous spawn into MCP (passes enableMcp: true)', async () => {
    await POST(makePost({ catalogId: 'items', distribution: MOCK_DISTRIBUTION }));
    const lastCall = vi.mocked(startExecution).mock.calls.at(-1)!;
    expect(lastCall[4]).toMatchObject({ enableMcp: true });
    // Spend-ledger attribution rides along with every autonomous spawn.
    expect(lastCall[4]?.attribution?.taskType).toBe('one-shot-propose');
  });

  // catalog-gap-analysis/B: the operator's picked gap reaches the prompt builder.
  it('passes the picked target through to buildProposalPrompt', async () => {
    const target = { catalogId: 'items', attribute: 'rarity', value: 'Common', count: 34, expected: 57, deficit: 23 };
    const res = await POST(makePost({ catalogId: 'items', distribution: MOCK_DISTRIBUTION, target }));
    expect(res.status).toBe(200);
    expect(vi.mocked(buildProposalPrompt).mock.calls.at(-1)![4]).toEqual(target);
  });

  it('refuses a target for another catalog before spawning a CLI run', async () => {
    const before = vi.mocked(startExecution).mock.calls.length;
    const target = { catalogId: 'bestiary', attribute: 'role', value: 'healer', count: 4, expected: 8, deficit: 4 };
    const res = await POST(makePost({ catalogId: 'items', distribution: MOCK_DISTRIBUTION, target }));
    expect(res.status).toBe(400);
    expect(vi.mocked(startExecution).mock.calls.length).toBe(before);
  });
});
