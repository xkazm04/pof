import { EventEmitter } from 'events';
import { vi } from 'vitest';

/** A `ChildProcess` stand-in whose streams a test drives by hand; `stdin` can raise pipe errors too. */
export type FakeCliChild = EventEmitter & {
  pid: number; killed: boolean; exitCode: number | null;
  stdout: EventEmitter; stderr: EventEmitter;
  stdin: EventEmitter & { write: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn> };
  kill: ReturnType<typeof vi.fn>;
};

export function fakeCliChild(): FakeCliChild {
  return Object.assign(new EventEmitter(), {
    pid: 4242, killed: false, exitCode: null,
    stdout: new EventEmitter(), stderr: new EventEmitter(),
    stdin: Object.assign(new EventEmitter(), { write: vi.fn(), end: vi.fn() }),
    kill: vi.fn(),
  });
}

/** One stream-json `assistant` line carrying `text`. */
export const assistantLine = (text: string): string => JSON.stringify({
  type: 'assistant',
  message: { id: 'm', type: 'message', role: 'assistant', content: [{ type: 'text', text }], model: 'x', stop_reason: 'end_turn' },
}) + '\n';

/** One stream-json `result` line. */
export const resultLine = (over: Record<string, unknown> = {}): string =>
  JSON.stringify({ type: 'result', is_error: false, total_cost_usd: 0.42, duration_ms: 10, session_id: 's', ...over }) + '\n';
