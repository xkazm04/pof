import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

it('flags the deletion of a grouped API route still called by a page', () => {
  const root = makeTempDir('poof-deletion-boundary-');
  const route = 'src/app/(game)/api/status/route.ts';
  const routeFile = join(root, route);
  mkdirSync(dirname(routeFile), { recursive: true });
  writeFileSync(routeFile, 'export function GET() { return Response.json({ ready: true }); }');
  writeFileSync(join(root, 'src/app/page.tsx'), [
    '"use client";',
    'export default function Page() {',
    '  return <button onClick={() => fetch("/api/status")}>Refresh</button>;',
    '}',
  ].join('\n'));
  const report = join(root, 'boundary.json');

  execFileSync(process.execPath, [
    resolve('scripts/deletion-boundary.mjs'), '--root', root, '--delete', route, '--json', report,
  ]);
  const boundary = JSON.parse(readFileSync(report, 'utf8'));

  expect(boundary.stillReachable).toContainEqual(expect.objectContaining({ file: route }));
});
