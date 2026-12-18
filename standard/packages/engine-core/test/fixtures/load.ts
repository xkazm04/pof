/** Test helper: read the sample game from disk and load it. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHookRegistry, loadContent, type Content } from '../../src/index.ts';
import { registerSampleHooks } from './hooks.ts';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export function readJson(rel: string): unknown {
  return JSON.parse(readFileSync(here(rel), 'utf8')) as unknown;
}

export function sampleManifest(): { data: string[] } & Record<string, unknown> {
  return readJson('game.json') as { data: string[] } & Record<string, unknown>;
}

export function sampleFiles(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of sampleManifest().data) out[f] = readJson(f);
  return out;
}

export function sampleRegistry() {
  const r = createHookRegistry();
  registerSampleHooks(r);
  return r;
}

export function sampleContent(): Content {
  const r = loadContent(sampleManifest(), sampleFiles(), sampleRegistry());
  if (!r.ok) throw new Error(`sample content failed to load: ${JSON.stringify(r.issues)}`);
  return r.value;
}
