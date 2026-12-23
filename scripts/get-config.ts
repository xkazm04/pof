/* eslint-disable no-console -- CLI helper; stdout is its interface. */
/**
 * Dump a catalog's stored step configs for the text-hardening loop. With --step, prints that
 * step's config JSON (to judge/diagnose). Without --step, prints ALL steps' configs keyed by
 * step (sibling context — author consistent content, don't contradict siblings). Media-heavy
 * fields (genHistory/audioAssets/_provenance) are stripped.
 *
 *   npx tsx scripts/get-config.ts --catalog items --step "Concept Brief" [--entity item-1] [--out f.json]
 *   npx tsx scripts/get-config.ts --catalog items                         # all siblings
 */
import { writeFileSync } from 'node:fs';
import { appData, appOrigin } from './app.mjs';

const ORIGIN = appOrigin(['POF_JUDGE_ORIGIN']);
const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : undefined; };

function clean(d: Record<string, unknown>): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) { if (k === 'genHistory' || k === 'audioAssets' || k === '_provenance') continue; o[k] = v; }
  return o;
}

async function main() {
  const catalog = arg('catalog'); const step = arg('step'); const entity = arg('entity'); const out = arg('out');
  if (!catalog) { console.error('need --catalog'); process.exit(2); }
  const stored = await appData(`${ORIGIN}/api/pipeline-artifacts?${new URLSearchParams({ catalogId: catalog })}`);
  const arts = (stored?.artifacts ?? stored ?? []) as { step: string; entityId: string; data: Record<string, unknown> }[];
  // Deterministic order (API order isn't stable) so --step without --entity always picks the same one.
  const scoped = (entity ? arts.filter((a) => a.entityId === entity) : arts)
    .slice().sort((a, b) => a.entityId.localeCompare(b.entityId) || a.step.localeCompare(b.step));

  let result: unknown;
  if (step) {
    const a = scoped.find((x) => x.step === step);
    // On stderr with exit 1, never on stdout: a caller pipes this into a judge, and an error object would be judged as the config.
    if (!a) { console.error(`no artifact for ${catalog}::${step}${entity ? ` [${entity}]` : ''}`); process.exitCode = 1; return; }
    result = clean(a.data);
  } else {
    result = Object.fromEntries(scoped.map((a) => [a.step, clean(a.data)]));
  }
  const text = JSON.stringify(result, null, 2);
  if (out) { writeFileSync(out, text); console.log(`wrote ${out} (${text.length} chars)`); }
  else console.log(text);
}
main().catch((e) => { console.error('FATAL', e instanceof Error ? e.message : e); process.exit(1); });
