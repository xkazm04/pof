import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';
import { expect, it } from 'vitest';
import { POST } from '@/app/api/story/graphs/route';
import { canonicalize } from '@/lib/story/canonical';
import { link, node } from '@/__tests__/lib/story/_known';

it('imports a graph whose declared hash matches the submitted document without a profile', async () => {
  const document = {
    format: 'pof.storygraph/1',
    project: 'known-answers',
    graphId: 'hashed-without-profile',
    revision: 1,
    entries: ['START'],
    variables: [],
    nodes: [node('START', 'entry'), node('END', 'ending')],
    edges: [link('START', 'END')],
    endings: [{ node: 'END' }],
    budgets: { unit: 'words', basis: 'per node', perClass: {} },
  };
  const digest = createHash('sha256').update(canonicalize(document)).digest('hex');
  const response = await POST(new NextRequest('http://localhost/api/story/graphs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...document, contentHash: `sha256:${digest}` }),
  }));
  expect(response.ok, await response.text()).toBe(true);
});
