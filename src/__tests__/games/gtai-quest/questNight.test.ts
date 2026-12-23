import { describe, expect, it } from 'vitest';
import { childEnv, sessionOutcome } from '../../../../games/gtai/quest/night.mjs';

const line = (o: unknown): string => JSON.stringify(o);
const done = line({ type: 'result', is_error: false, result: 'ok', total_cost_usd: 1.5 });

describe('quest night runner: when the API key counts as failed', () => {
  it('an agent that writes or reads about a drained key stays on it', () => {
    const said = line({ type: 'assistant', message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'authentication_error: insufficient credit' }] } });
    expect(sessionOutcome({ mode: 'api', stdout: [said, done].join('\n') })).toMatchObject({ apiFail: false, result: { total_cost_usd: 1.5 } });
  });

  it('a session the API refused does not', () => {
    const failed = line({ type: 'result', is_error: true, result: 'Credit balance is too low' });
    expect(sessionOutcome({ mode: 'api', stdout: failed }).apiFail).toBe(true);
    expect(sessionOutcome({ mode: 'api', stdout: '', stderr: 'invalid x-api-key' }).apiFail).toBe(true);
    expect(sessionOutcome({ mode: 'subscription', stdout: failed }).apiFail).toBe(false);
  });

  it('the child inherits no credential from the shell', () => {
    const shell = { ANTHROPIC_API_KEY: 'stray', ANTHROPIC_AUTH_TOKEN: 'stray', PATH: 'p' };
    expect(childEnv(shell, 'subscription', 'k')).toEqual({ PATH: 'p', CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '0' });
    expect(childEnv(shell, 'api', 'k')).toMatchObject({ ANTHROPIC_API_KEY: 'k' });
    expect(childEnv(shell, 'api', 'k')).not.toHaveProperty('ANTHROPIC_AUTH_TOKEN');
  });
});
