import { resolve } from 'node:path';
import { expect, test } from 'vitest';

test('the inbox hook reads the same Poof instance that answers the session’s tool calls', async () => {
  const { originFromEnv } = await import(resolve('tools/pof-mcp/src/pofClient.ts')) as {
    originFromEnv: (env: Record<string, string>) => string;
  };
  const { runHook } = await import(resolve('tools/pof-mcp/hooks/poof-inbox-hook.mjs')) as {
    runHook: (input: object, env: Record<string, string>, fetchImpl: typeof fetch) => Promise<string>;
  };
  const env = {
    POOF_GAME_ID: 'demo',
    POF_APP_ORIGIN: 'http://127.0.0.1:3101',
    POOF_APP_ORIGIN: 'http://127.0.0.1:3102',
  };
  const origins: string[] = [];
  await runHook({}, env, async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    origins.push(new URL(url).origin);
    return Response.json({ success: true, data: { items: [], studio: [], hasStatus: true } });
  });

  expect(new Set(origins)).toEqual(new Set([originFromEnv(env)]));
});
