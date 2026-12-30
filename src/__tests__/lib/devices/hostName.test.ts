import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { proxy } from '@/proxy';

afterEach(() => vi.unstubAllEnvs());

function status(name: string): number {
  const url = new URL(`http://${name}:3001/api/devices`);
  return proxy(new NextRequest(url, { headers: { host: url.host } })).status;
}

it.each(['b\u00fcro.example', 'xn--bro-hoa.example', '  B\u00dcRO.EXAMPLE.  '])(
  'allows the browser hostname when configured as %s',
  (allowed) => {
    vi.stubEnv('POF_ALLOWED_HOSTS', allowed);
    expect(status('b\u00fcro.example')).toBe(200);
    expect(status('sub.b\u00fcro.example')).toBe(403);
    expect(status('b\u00fcro.example.invalid')).toBe(403);
  },
);

it('matches only whole hostnames in a long comma-separated list', () => {
  const entries = Array.from({ length: 200 }, (_, i) => `host-${i}.example`);
  vi.stubEnv('POF_ALLOWED_HOSTS', [...entries, '', 'b\u00fcro.example'].join(', '));
  expect(status('host-199.example')).toBe(200);
  expect(status('b\u00fcro.example')).toBe(200);
  expect(status('host-200.example')).toBe(403);
});

it('keeps localhost and IP addresses available and rejects unlisted names', () => {
  vi.stubEnv('POF_ALLOWED_HOSTS', '');
  expect(status('b\u00fcro.example')).toBe(403);
  expect(status('localhost')).toBe(200);
  expect(status('[::1]')).toBe(200);
});

it('does not turn a URL or path into an allowed hostname', () => {
  vi.stubEnv('POF_ALLOWED_HOSTS', 'https://b\u00fcro.example,b\u00fcro.example/path,user@b\u00fcro.example');
  expect(status('b\u00fcro.example')).toBe(403);
});
