import { resolve } from 'node:path';
import { expect, test, vi } from 'vitest';

test.each([
  {
    label: 'session origin overrides shell origin and port',
    originEnv: { POF_APP_ORIGIN: 'http://127.0.0.1:3101///', POOF_APP_ORIGIN: 'http://127.0.0.1:3102', PORT: '3103' },
    expected: 'http://127.0.0.1:3101',
  },
  {
    label: 'shell origin overrides port when the session origin is empty',
    originEnv: { POF_APP_ORIGIN: '', POOF_APP_ORIGIN: 'http://127.0.0.1:3102/', PORT: '3103' },
    expected: 'http://127.0.0.1:3102',
  },
  {
    label: 'port supplies the origin without either explicit origin',
    originEnv: { PORT: '3103' },
    expected: 'http://127.0.0.1:3103',
  },
  {
    label: 'default supplies the origin with no settings',
    originEnv: {},
    expected: 'http://127.0.0.1:3001',
  },
])('the inbox hook and tool client agree when $label', async ({ originEnv, expected }) => {
  const { originFromEnv } = await import(resolve('tools/pof-mcp/src/pofClient.ts')) as {
    originFromEnv: (env: Record<string, string | undefined>) => string;
  };
  const { runHook } = await import(resolve('tools/pof-mcp/hooks/poof-inbox-hook.mjs')) as {
    runHook: (input: object, env: Record<string, string | undefined>, fetchImpl: typeof fetch) => Promise<string>;
  };
  const env = { POOF_GAME_ID: 'demo', ...originEnv };
  const fetchInbox = vi.fn<typeof fetch>(async () =>
    Response.json({ success: true, data: { items: [], studio: [], hasStatus: true } }),
  );

  expect(await runHook({}, env, fetchInbox)).toBe('');
  expect(originFromEnv(env)).toBe(expected);
  expect(fetchInbox).toHaveBeenCalledExactlyOnceWith(
    `${expected}/api/games/demo/status/inbox?state=pending`,
    expect.any(Object),
  );
});

