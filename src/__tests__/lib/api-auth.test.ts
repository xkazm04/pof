import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { requireOperator } from '@/lib/api-auth';
import { refuseCrossSite } from '@/app/api/_lib/crossSite';
import { isBrowserFetch } from '@/lib/voice/gate';

/** Minimal stand-in for NextRequest — the guard only reads headers. */
function req(headers: Record<string, string>) {
  const lower = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { headers: { get: (name: string) => lower.get(name.toLowerCase()) ?? null } };
}

const ORIGINAL = process.env.POF_OPERATOR_TOKEN;
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.POF_OPERATOR_TOKEN;
  else process.env.POF_OPERATOR_TOKEN = ORIGINAL;
});

describe('requireOperator — token mode (POF_OPERATOR_TOKEN set)', () => {
  const TOKEN = 's3cret-operator-token';

  it('accepts the token as a Bearer credential', () => {
    process.env.POF_OPERATOR_TOKEN = TOKEN;
    expect(requireOperator(req({ authorization: `Bearer ${TOKEN}` }))).toBeNull();
  });

  it('accepts the token in x-operator-token', () => {
    process.env.POF_OPERATOR_TOKEN = TOKEN;
    expect(requireOperator(req({ 'x-operator-token': TOKEN }))).toBeNull();
  });

  it('is case-insensitive on the Bearer scheme but not on the token', () => {
    process.env.POF_OPERATOR_TOKEN = TOKEN;
    expect(requireOperator(req({ authorization: `bearer ${TOKEN}` }))).toBeNull();
    expect(requireOperator(req({ authorization: `Bearer ${TOKEN.toUpperCase()}` }))).not.toBeNull();
  });

  it('rejects a wrong token, a malformed header, and no credential at all with 401', async () => {
    process.env.POF_OPERATOR_TOKEN = TOKEN;
    const cases: Record<string, string>[] = [
      { authorization: 'Bearer wrong' },
      { authorization: TOKEN }, // no scheme
      { 'x-operator-token': 'wrong' },
      {},
    ];
    for (const headers of cases) {
      const denied = requireOperator(req(headers));
      expect(denied, JSON.stringify(headers)).not.toBeNull();
      expect(denied!.status).toBe(401);
    }
  });

  it('ignores Origin entirely once a token is configured', () => {
    process.env.POF_OPERATOR_TOKEN = TOKEN;
    // A cross-site Origin is irrelevant when the credential is valid...
    expect(requireOperator(req({ authorization: `Bearer ${TOKEN}`, origin: 'https://evil.test' }))).toBeNull();
    // ...and a same-origin request still cannot skip the token.
    const denied = requireOperator(req({ origin: 'http://localhost:3000', host: 'localhost:3000' }));
    expect(denied!.status).toBe(401);
  });
});

describe('requireOperator — local-dev mode (no token configured)', () => {
  afterEach(() => delete process.env.POF_OPERATOR_TOKEN);

  it('allows a header-less server-to-server call', () => {
    delete process.env.POF_OPERATOR_TOKEN;
    // The @@CALLBACK POST from cli-task carries no Origin; it must keep working.
    expect(requireOperator(req({}))).toBeNull();
    expect(requireOperator(req({ host: 'localhost:3000' }))).toBeNull();
  });

  it('allows a same-origin browser request', () => {
    delete process.env.POF_OPERATOR_TOKEN;
    expect(requireOperator(req({ origin: 'http://localhost:3000', host: 'localhost:3000' }))).toBeNull();
  });

  it('rejects a cross-site browser request with 403 — the CSRF vector', () => {
    delete process.env.POF_OPERATOR_TOKEN;
    const denied = requireOperator(req({ origin: 'https://evil.test', host: 'localhost:3000' }));
    expect(denied).not.toBeNull();
    expect(denied!.status).toBe(403);
  });

  it('treats a different port on the same hostname as cross-site', () => {
    delete process.env.POF_OPERATOR_TOKEN;
    // Cookies do not isolate by port, so a sibling dev server is a real vector.
    const denied = requireOperator(req({ origin: 'http://localhost:4000', host: 'localhost:3000' }));
    expect(denied!.status).toBe(403);
  });

  it('rejects an unparseable Origin rather than treating it as same-origin', () => {
    delete process.env.POF_OPERATOR_TOKEN;
    const denied = requireOperator(req({ origin: 'not-a-url', host: 'localhost:3000' }));
    expect(denied!.status).toBe(403);
  });

  it('rejects when Origin is present but Host is missing — it cannot be compared', () => {
    delete process.env.POF_OPERATOR_TOKEN;
    const denied = requireOperator(req({ origin: 'http://localhost:3000' }));
    expect(denied!.status).toBe(403);
  });
});

describe('a page that points its own name at this machine', () => {
  const at = (host: string) => req({ origin: `http://${host}`, host });
  afterEach(() => vi.unstubAllEnvs());

  it('is refused by both origin checks and by the page gates, with the setting named', async () => {
    delete process.env.POF_OPERATOR_TOKEN;
    for (const host of ['evil.test:3000', 'localhost.evil.test', '127.0.0.1.evil.test', 'notlocalhost']) {
      for (const denied of [requireOperator(at(host)), refuseCrossSite(at(host)), requireOperator(req({ host }))]) {
        expect(denied?.status, host).toBe(403);
        expect((await denied!.json()).error).toContain('POF_ALLOWED_HOSTS');
      }
    }
    const page = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' };
    expect(isBrowserFetch(req({ ...page, host: 'evil.test:3000' }).headers)).toBe(false);
    expect(isBrowserFetch(req({ ...page, host: 'localhost:3000' }).headers)).toBe(true);
  });

  it('every name of this machine passes, and so does a name the owner lists', () => {
    delete process.env.POF_OPERATOR_TOKEN;
    vi.stubEnv('POF_ALLOWED_HOSTS', 'poof.example, Studio.Lan');
    const own = hostname().toLowerCase().replace(/\.local$/, '');
    for (const host of ['localhost:3000', 'app.localhost:3000', 'LOCALHOST', '127.0.0.1:3000', '192.168.1.20:3000', '[::1]:3000', `${own}:3000`, `${own}.local:3000`, 'poof.example', 'studio.lan:3000']) {
      const same = req({ origin: new URL(`http://${host}`).origin, host: new URL(`http://${host}`).host });
      expect(requireOperator(same), host).toBeNull();
      expect(refuseCrossSite(same), host).toBeNull();
    }
  });

  it('a caller with the operator token is let in at any name', () => {
    vi.stubEnv('POF_OPERATOR_TOKEN', 'tok');
    expect(requireOperator(req({ 'x-operator-token': 'tok', host: 'poof.example' }))).toBeNull();
  });
});

describe('requireOperator — constant-time compare', () => {
  const TOKEN = 's3cret-operator-token';

  it('rejects a same-length wrong token, a prefix, an extension, and a multibyte look-alike', () => {
    process.env.POF_OPERATOR_TOKEN = TOKEN;
    for (const bad of [TOKEN.slice(0, -1) + 'X', TOKEN.slice(0, -1), TOKEN + 'x', 'é'.repeat(TOKEN.length)]) {
      expect(requireOperator(req({ 'x-operator-token': bad }))?.status, bad).toBe(401);
    }
  });

  it('compares with crypto.timingSafeEqual, never a short-circuiting !==/===', () => {
    const src = readFileSync(join(process.cwd(), 'src/lib/api-auth.ts'), 'utf-8');
    expect(src).toContain('timingSafeEqual(');
    expect(src).not.toMatch(/presented\s*[!=]==\s*token/);
  });
});
