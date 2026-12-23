import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createPofClient, PofApiError, originFromEnv, DEFAULT_CALL_MS } from './pofClient.js';

/** Run `fn` against a real local HTTP server, so what is tested is the transport and not a stub of it. */
async function withServer(handler: http.RequestListener, fn: (origin: string) => Promise<void>): Promise<void> {
  const server = http.createServer(handler);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  try {
    await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
}

const json = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

/** The message a call fails with (and its status), asserting that it is a PofApiError. */
async function failure(p: Promise<unknown>): Promise<PofApiError> {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof PofApiError, `not a PofApiError: ${String(e)}`);
    return e;
  }
  throw new Error('the call did not fail');
}

test('unwraps a success envelope to data', async () => {
  await withServer((_q, res) => json(res, 200, { success: true, data: { hello: 'world' } }), async (origin) => {
    assert.deepEqual(await createPofClient(origin).get('/api/x'), { hello: 'world' });
  });
});

test('throws PofApiError carrying the server error message on a failure envelope', async () => {
  await withServer((_q, res) => json(res, 400, { success: false, error: 'bad thing' }), async (origin) => {
    const e = await failure(createPofClient(origin).get('/api/x'));
    assert.equal(e.message, 'bad thing');
    assert.equal(e.status, 400);
  });
});

test('a server that is not running is "not reachable", with how to start it', async () => {
  let dead = '';
  await withServer((_q, res) => res.end(), async (origin) => { dead = origin; });
  const e = await failure(createPofClient(dead).get('/api/x'));
  assert.match(e.message, /not reachable/);
  assert.match(e.message, /ECONNREFUSED/);
  assert.ok(e.message.includes(dead));
});

test('a call past its deadline says the work may still be running, never "not reachable"', async () => {
  await withServer(() => { /* never answers */ }, async (origin) => {
    const e = await failure(createPofClient(origin).post('/api/slow', {}, { timeoutMs: 80 }));
    assert.doesNotMatch(e.message, /not reachable/);
    assert.match(e.message, /did not answer/);
    assert.match(e.message, /may still be running/);
    assert.ok(e.message.includes('/api/slow'));
  });
});

test('a deadline also covers a body that stalls half way', async () => {
  await withServer((_q, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.write('{"success":'); }, async (origin) => {
    const e = await failure(createPofClient(origin).get('/api/half', { timeoutMs: 80 }));
    assert.match(e.message, /did not answer/);
  });
});

test('a connection dropped before the answer says the outcome is unknown, never "not reachable"', async () => {
  await withServer((req) => { req.socket.destroy(); }, async (origin) => {
    const e = await failure(createPofClient(origin).post('/api/gone', { a: 1 }));
    assert.doesNotMatch(e.message, /not reachable/);
    assert.match(e.message, /closed the connection/);
    assert.match(e.message, /may or may not/);
  });
});

const html = (res: http.ServerResponse, status: number) => { res.writeHead(status, { 'Content-Type': 'text/html' }); res.end('<!DOCTYPE html><p>nope'); };

test('another app on the port is named as such, with the address asked and the variable to set', async () => {
  for (const answer of [(r: http.ServerResponse) => html(r, 404), (r: http.ServerResponse) => json(r, 404, { detail: 'Not Found' })]) {
    await withServer((_q, res) => answer(res), async (origin) => {
      const e = await failure(createPofClient(origin).get('/api/x?a=1'));
      assert.equal(e.status, 404);
      for (const part of [origin, '/api/x', 'POF_APP_ORIGIN', 'another app']) assert.ok(e.message.includes(part), `${part} missing from: ${e.message}`);
    });
  }
});

test('a route the running Poof lacks says to restart or update it', async () => {
  await withServer((_q, r) => html(r, 404), async (origin) => {
    const e = await failure(createPofClient(origin, {}).get('/api/games/demo/records'));
    assert.match(e.message, /lacks that route \(restart or update Poof\)/);
  });
});

test('an error page from the app itself points at its own log', async () => {
  await withServer((_q, res) => html(res, 500), async (origin) => {
    const e = await failure(createPofClient(origin).get('/api/x'));
    assert.match(e.message, /HTTP 500/);
    assert.match(e.message, /terminal/);
    assert.doesNotMatch(e.message, /another app/);
  });
});

test('a refused operator token says where the token goes, and never prints it', async () => {
  const refuse: http.RequestListener = (_q, res) => json(res, 401, { success: false, error: 'Unauthorized: a valid operator token is required for this endpoint' });
  await withServer(refuse, async (origin) => {
    const none = await failure(createPofClient(origin, {}).post('/api/x', {}));
    assert.match(none.message, /POF_OPERATOR_TOKEN is not set/);
    const wrong = await failure(createPofClient(origin, { POF_OPERATOR_TOKEN: 's3cret' }).post('/api/x', {}));
    assert.match(wrong.message, /POF_OPERATOR_TOKEN is set but/);
    assert.doesNotMatch(wrong.message, /s3cret/);
  });
  // A route may have a 401 of its own, which this token has nothing to do with.
  await withServer((_q, res) => json(res, 401, { success: false, error: 'the provider refused the key' }), async (origin) => {
    assert.equal((await failure(createPofClient(origin, {}).get('/api/x'))).message, 'the provider refused the key');
  });
});

test('the default deadline is longer than any ordinary route needs', () => {
  assert.equal(DEFAULT_CALL_MS, 300_000);
});

test('post serializes the body and unwraps the result', async () => {
  let seen = '';
  let method = '';
  await withServer((req, res) => {
    method = req.method ?? '';
    req.on('data', (c) => { seen += String(c); });
    req.on('end', () => json(res, 200, { success: true, data: { ok: 1 } }));
  }, async (origin) => {
    assert.deepEqual(await createPofClient(origin).post('/api/y', { a: 2, name: 'žluť' }), { ok: 1 });
  });
  assert.equal(method, 'POST');
  assert.equal(seen, JSON.stringify({ a: 2, name: 'žluť' }));
});

test('the server and its inbox hook look for Poof at the same address', async () => {
  const hook = await import(new URL('../hooks/poof-inbox-hook.mjs', import.meta.url).href) as { DEFAULT_ORIGIN: string };
  assert.equal(originFromEnv({}), hook.DEFAULT_ORIGIN);
  assert.equal(originFromEnv({}), 'http://127.0.0.1:3001', 'the port every Poof document starts it on');
  assert.equal(originFromEnv({ POOF_APP_ORIGIN: 'http://b//' }), 'http://b', 'the variable the hook documents works here too');
  // The app starts this server with POF_APP_ORIGIN set to itself over the owner's own environment (pofMcpConfig.ts), and
  // .mcp.json sets it per client: a shell-wide POOF_APP_ORIGIN must not send those calls elsewhere.
  assert.equal(originFromEnv({ POF_APP_ORIGIN: 'http://a/', POOF_APP_ORIGIN: 'http://b' }), 'http://a');
  assert.equal(originFromEnv({ POF_APP_ORIGIN: 'http://a/' }), 'http://a');
  assert.equal(originFromEnv({ PORT: '4000' }), 'http://127.0.0.1:4000');
});

test('"not reachable" gives the command that starts Poof on the address that was asked', async () => {
  const e = await failure(createPofClient('http://127.0.0.1:1').get('/api/x'));
  assert.match(e.message, /npm run dev -- -p 1\b/);
});

async function headersSeen(env: Record<string, string | undefined>): Promise<http.IncomingHttpHeaders[]> {
  const seen: http.IncomingHttpHeaders[] = [];
  await withServer((req, res) => { seen.push(req.headers); req.resume(); json(res, 200, { success: true, data: 1 }); }, async (origin) => {
    const pof = createPofClient(origin, env);
    await pof.get('/api/a');
    await pof.post('/api/b', {});
  });
  return seen;
}

test('sends x-operator-token on get and post when POF_OPERATOR_TOKEN is set', async () => {
  const seen = await headersSeen({ POF_OPERATOR_TOKEN: 's3cret' });
  assert.equal(seen.length, 2);
  for (const h of seen) assert.equal(h['x-operator-token'], 's3cret');
});

test('sends no operator header when no token is configured', async () => {
  const [h] = await headersSeen({});
  assert.equal('x-operator-token' in h, false);
  assert.equal(h['content-type'], 'application/json');
});
