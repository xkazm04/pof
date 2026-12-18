/**
 * Turning a `pof.bridge/1` request into what a subscription CLI takes: one system text and one
 * prompt text, both delivered by file or stdin, never on the argument vector.
 */
import type { BridgeAiRequest } from '@pof-std/contracts';

/** Used when the game sends no system message, so the CLI's own coding-agent prompt never applies. */
export const NEUTRAL_SYSTEM =
  'You are the text model behind a video game. Answer the request directly, in plain text, with no preamble.';

export interface FlatPrompt {
  system: string;
  prompt: string;
}

/** Characters a request asks the model to read: every message plus the schema, as sent. */
export function promptChars(req: BridgeAiRequest): number {
  const messages = req.input.messages.reduce((n, m) => n + m.content.length, 0);
  return messages + (req.input.schema === undefined ? 0 : JSON.stringify(req.input.schema).length);
}

/**
 * System messages join into the system text. A lone user turn is the prompt as written; a longer
 * conversation becomes a labelled transcript ending on the turn to answer. A schema becomes an
 * instruction to answer with JSON only (the bridge validates that the answer parses).
 */
export function flattenMessages(req: BridgeAiRequest): FlatPrompt {
  const { messages, schema } = req.input;
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content);
  const turns = messages.filter((m) => m.role !== 'system');
  let prompt: string;
  if (turns.length === 1 && turns[0].role === 'user') prompt = turns[0].content;
  else {
    const lines = turns.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`);
    prompt = `${lines.join('\n\n')}\n\nReply as the Assistant to the last User turn. Write only the reply.`;
  }
  if (schema !== undefined) {
    prompt +=
      '\n\nRespond with ONLY one JSON value, no prose and no code fence, that satisfies this JSON Schema:\n' +
      JSON.stringify(schema);
  }
  return { system: system.length > 0 ? system.join('\n\n') : NEUTRAL_SYSTEM, prompt };
}

/** Parse a model's JSON answer, tolerating one surrounding code fence. */
export function parseJsonAnswer(text: string): { ok: true; value: unknown } | { ok: false; detail: string } {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n?```$/.exec(trimmed);
  const body = fenced ? fenced[1] : trimmed;
  try {
    return { ok: true, value: JSON.parse(body) as unknown };
  } catch (e) {
    return { ok: false, detail: `the answer is not JSON: ${(e as Error).message}`.slice(0, 500) };
  }
}
