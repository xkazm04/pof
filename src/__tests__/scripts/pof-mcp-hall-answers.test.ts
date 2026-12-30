import { resolve } from 'node:path';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';

const backend = vi.hoisted(() => ({ get: vi.fn() }));
const wire = vi.hoisted(() => ({
  transport: undefined as
    | { onmessage?: (message: unknown) => void; close: () => Promise<void> }
    | undefined,
  reply: vi.fn<(message: unknown) => void>(),
}));

vi.mock('../../../tools/pof-mcp/src/pofClient.ts', async (original) => ({
  ...await original<object>(),
  createPofClient: () => backend,
}));

vi.mock('../../../tools/pof-mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/server/stdio.js', () => ({
  StdioServerTransport: class {
    onclose?: () => void;
    async start() { wire.transport = this; }
    async close() { this.onclose?.(); }
    async send(message: unknown) { wire.reply(message); }
  },
}));

interface AnswerPage {
  next?: string;
  more?: boolean;
  changed: number;
  answers: { explorationId: string; updatedAt: string; ownerNote: string }[];
}

async function poll(id: number, since?: string): Promise<AnswerPage> {
  const response = await new Promise<{ result?: { content: { text: string }[]; isError?: boolean } }>((done) => {
    wire.reply.mockImplementationOnce((message) => done(message as Parameters<typeof done>[0]));
    wire.transport!.onmessage!({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name: 'pof_decide_answers', arguments: { gameId: 'demo', ...(since ? { since } : {}) } },
    });
  });
  expect(response.result?.isError).not.toBe(true);
  return JSON.parse(response.result!.content[0].text) as AnswerPage;
}

beforeAll(async () => {
  vi.stubEnv('POF_MCP_TOOL_GROUPS', 'decide');
  await import(resolve('tools/pof-mcp/src/index.ts'));
});

afterAll(async () => {
  await wire.transport?.close();
  vi.unstubAllEnvs();
});

test.each([
  { count: 0, groupSize: 1, paged: false },
  { count: 1, groupSize: 1, paged: false },
  { count: 30, groupSize: 1, paged: true },
  { count: 240, groupSize: 10, paged: true },
  { count: 30, groupSize: 30, paged: false },
])('polling $count Hall answers in timestamp groups of $groupSize delivers every change', async ({ count, groupSize, paged }) => {
  const direction = 'Keep the market stalls readable at dusk. Separate the lanterns from the shop signs, and leave the main path clear for the cart. ';
  const answers = Array.from({ length: count }, (_, index) => {
    const updatedAt = new Date(Date.UTC(2026, 11, 20, 12, Math.floor(index / groupSize))).toISOString();
    const ownerNote = `For market variation ${index + 1}: ${direction.repeat(12).trim()}`;
    return {
      explorationId: `ex-${index + 1}`,
      dimension: 'look.art',
      question: `How should market variation ${index + 1} look at dusk?`,
      state: 'exploring',
      updatedAt,
      ownerNote,
      notes: [{ note: ownerNote, with: 'note', at: updatedAt }],
      verdicts: [],
      pendingRequests: [],
    };
  });
  backend.get.mockImplementation(async (path: string) => {
    const since = new URL(path, 'http://poof.test').searchParams.get('since') ?? undefined;
    const changed = answers.filter(({ updatedAt }) => !since || updatedAt > since);
    return { gameId: 'demo', answers: changed, next: changed.at(-1)?.updatedAt ?? since };
  });
  const seen: AnswerPage['answers'] = [];
  let since: string | undefined;
  let sawMore = false;
  for (let id = 1; id <= answers.length + 1; id++) {
    const page = await poll(id, since);
    expect(page.changed).toBe(page.answers.length);
    seen.push(...page.answers);
    sawMore ||= page.more === true;
    if (page.answers.length === 0) {
      expect(page.next).toBe(since);
      expect(page.more).toBeUndefined();
      break;
    }
    expect(page.next).toBe(page.answers.at(-1)?.updatedAt);
    expect(page.more === true).toBe(seen.length < count);
    since = page.next;
  }

  expect(seen).toEqual(answers);
  expect(sawMore).toBe(paged);
});
