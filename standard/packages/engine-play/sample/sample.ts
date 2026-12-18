/**
 * The sample game's logic, kept free of page bootstrapping so a test can run it against a fake
 * host. It walks the whole loop: hello -> welcome, save + load through `host`, the same through
 * `local` (inside the opaque-origin frame), and one model request that shows its refusal when no
 * bridge is running. Export and import are on buttons (a download / picker needs the player).
 */
import type { SaveDoc } from '@pof-std/contracts';
import { makeSave, type HostClient, type SaveStore } from '@pof-std/engine-host';

export const SAMPLE_ID = 'poof-sample';
export const SAMPLE_VERSION = '0.1.0';
export const PAYLOAD_V = 1;

export interface SampleEnv {
  client: HostClient;
  local: SaveStore;
  log(line: string): void;
  /** ISO UTC now; the host page's clock, passed in. */
  now(): string;
  /** The authored fallback line from the game's data. */
  authoredLine: string;
}

export interface SampleState {
  gold: number;
  lastSave?: SaveDoc;
}

export function sampleSave(state: SampleState, env: SampleEnv, slot: 'manual-1' | 'quick-1'): SaveDoc {
  return makeSave({ gameId: SAMPLE_ID, gameRev: SAMPLE_VERSION, slot, v: PAYLOAD_V, playMs: state.gold * 1000, payload: { gold: state.gold }, at: env.now() });
}

export async function saveHost(state: SampleState, env: SampleEnv): Promise<void> {
  state.gold += 7;
  const doc = sampleSave(state, env, 'manual-1');
  const r = await env.client.saves.put('host', doc);
  state.lastSave = doc;
  env.log(r.ok ? `host save: ok gold=${state.gold}` : `host save: refused ${r.reason}${r.detail === undefined ? '' : ` (${r.detail})`}`);
}

export async function loadHost(env: SampleEnv): Promise<void> {
  const r = await env.client.saves.get('manual-1');
  env.log(r.ok ? `host load: ok gold=${String((r.value.payload as { gold?: unknown }).gold)}` : `host load: refused ${r.reason}`);
}

export async function roundTripLocal(state: SampleState, env: SampleEnv): Promise<void> {
  if (!(await env.local.available())) {
    env.log('local: unavailable (IndexedDB is denied in this opaque-origin frame)');
    return;
  }
  const put = await env.local.put(sampleSave(state, env, 'quick-1'));
  if (!put.ok) {
    env.log(`local save: refused ${put.reason}${put.detail === undefined ? '' : ` (${put.detail})`}`);
    return;
  }
  const got = await env.local.get(SAMPLE_ID, 'quick-1');
  env.log(got.ok ? `local: ok gold=${String((got.value.payload as { gold?: unknown }).gold)}` : `local load: refused ${got.reason}`);
}

export async function exportSave(state: SampleState, env: SampleEnv): Promise<void> {
  const r = await env.client.saves.export(state.lastSave ?? sampleSave(state, env, 'manual-1'));
  env.log(r.ok ? 'export: ok (the host started a download)' : `export: refused ${r.reason}`);
}

export async function importSave(state: SampleState, env: SampleEnv): Promise<void> {
  const r = await env.client.saves.import();
  if (r.ok) state.gold = Number((r.value.payload as { gold?: unknown }).gold ?? 0);
  env.log(r.ok ? `import: ok gold=${state.gold}` : `import: refused ${r.reason}${r.detail === undefined ? '' : ` (${r.detail})`}`);
}

export async function askNarrator(env: SampleEnv): Promise<void> {
  const r = await env.client.ai.request('narrator', { messages: [{ role: 'user', content: 'One short line for a closed castle gate.' }] });
  if (r.ok) env.log(`ai: ok "${r.output.text ?? ''}" (${r.ranOn.provider})`);
  else env.log(`ai: refused ${r.reason}${r.detail === undefined ? '' : ` (${r.detail})`} -> authored: ${env.authoredLine}`);
}

/** The automatic part of the loop, run once on load. */
export async function runSample(env: SampleEnv): Promise<SampleState> {
  const state: SampleState = { gold: 35 };
  const w = await env.client.hello();
  if (!w.ok) {
    env.log(`hello: no host (${w.reason})`);
    return state;
  }
  env.log(`welcome: stores=${w.value.stores.join(',') || 'none'} ai=${w.value.ai}${w.value.tier === undefined ? '' : ` tier=${w.value.tier}`}`);
  env.client.ready();
  env.client.onLifecycle((s) => env.log(`lifecycle: ${s}`));
  // What an earlier session left on the host origin (proves persistence across reloads).
  const listed = await env.client.saves.list('host');
  env.log(listed.ok ? `host list: ${listed.value.map((s) => `${s.slot}(v${s.v})`).join(',') || 'empty'}` : `host list: refused ${listed.reason}`);
  await saveHost(state, env);
  await loadHost(env);
  await roundTripLocal(state, env);
  await askNarrator(env);
  return state;
}
