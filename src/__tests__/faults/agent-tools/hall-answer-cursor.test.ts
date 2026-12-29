import { resolve } from 'node:path';
import { expect, test, vi } from 'vitest';

const backend = vi.hoisted(() => ({ get: vi.fn() }));
const wire = vi.hoisted(() => ({
  transport: undefined as
    | { onmessage?: (message: unknown) => void; close: () => Promise<void> }
    | undefined,
  reply: vi.fn<(message: unknown) => void>(),
}));

vi.mock('../../../../tools/pof-mcp/src/pofClient.ts', async (original) => ({
  ...await original<object>(),
  createPofClient: () => backend,
}));

vi.mock('../../../../tools/pof-mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/server/stdio.js', () => ({
  StdioServerTransport: class {
    onclose?: () => void;
    async start() { wire.transport = this; }
    async close() { this.onclose?.(); }
    async send(message: unknown) { wire.reply(message); }
  },
}));

interface AnswerPage {
  next?: string;
  answers: { explorationId: string }[];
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

test('polling Hall answers with each returned cursor delivers every changed exploration', async () => {
  const direction = 'Keep the market stalls readable at dusk. Separate the lanterns from the shop signs, and leave the main path clear for the cart. ';
  const answers = Array.from({ length: 30 }, (_, index) => {
    const updatedAt = new Date(Date.UTC(2026, 11, 20, 12, index)).toISOString();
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
    const since = new URL(path, 'http://poof.test').searchParams.get('since');
    const changed = answers.filter(({ updatedAt }) => !since || updatedAt > since);
    return { gameId: 'demo', answers: changed, next: changed.at(-1)?.updatedAt ?? since };
  });
  vi.stubEnv('POF_MCP_TOOL_GROUPS', 'decide');
  try {
    await import(resolve('tools/pof-mcp/src/index.ts'));
    const seen = new Set<string>();
    let since: string | undefined;
    for (let id = 1; id <= answers.length + 1; id++) {
      const page = await poll(id, since);
      for (const answer of page.answers) seen.add(answer.explorationId);
      if (!page.next || page.next === since) break;
      since = page.next;
    }

    expect([...seen]).toEqual(expect.arrayContaining(answers.map(({ explorationId }) => explorationId)));
  } finally {
    await wire.transport?.close();
    vi.unstubAllEnvs();
  }
});
