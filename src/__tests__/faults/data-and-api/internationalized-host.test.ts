import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { proxy } from '@/proxy';

afterEach(() => vi.unstubAllEnvs());

it('lets a browser reach the API at an explicitly allowed internationalized hostname', () => {
  const name = 'b\u00fcro.example';
  vi.stubEnv('POF_ALLOWED_HOSTS', name);
  const url = new URL(`http://${name}:3001/api/devices`);
  const request = new NextRequest(url, { headers: { host: url.host } });

  expect(proxy(request).status).toBe(200);
});
