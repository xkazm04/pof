/**
 * gap-loop — inject real gated images into each 2D-art artifact (merge genHistory into
 * the existing passing data so the step's checker still holds) + POST VLM verdicts.
 * Consumes batch-generate.mjs's gate manifest + pof_vlm_batch.py's raw marker output.
 *
 * Promoted from the batch-3 scratchpad (2026-07-13); carries each entry's `styleDna`
 * (the Style DNA profile batch-generate recorded) into the injected payload/direction.
 *
 * Exits 1 when any image was not injected (no score, the stored step could not be read, a write was refused).
 *
 *   node scripts/gap-loop/batch-inject.mjs <gate-manifest.json> <gate-raw.txt>
 * env: POF_ORIGIN (default http://localhost:3001), POF_OPERATOR_TOKEN (sent when set)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { buildArtifactPayload, buildVerdictPayload, gateOutcome, writeHeaders } from './power-icon-payload.mjs';

const ORIGIN = process.env.POF_ORIGIN || 'http://localhost:3001';
const manifestPath = process.argv[2];
const rawPath = process.argv[3];
if (!manifestPath || !rawPath) { console.error('usage: node batch-inject.mjs <gate-manifest.json> <gate-raw.txt>'); process.exit(1); }

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const raw = readFileSync(rawPath, 'utf8');
const scores = {};
for (const line of raw.split('\n')) {
  const m = line.match(/POF_VLM_ITEM=(\{.*\})/);
  if (m) { const r = JSON.parse(m[1]); scores[r.id] = r; }
}

/** The stored data of THIS entity's step ({} when it has none). Throws when it cannot be read: the injection merges into it, so a guess of {} would erase it. */
async function currentData(catalogId, entityId, step) {
  const r = await fetch(`${ORIGIN}/api/pipeline-artifacts?${new URLSearchParams({ catalogId, entityId })}`);
  const j = await r.json();
  if (j.success === false) throw new Error(`HTTP ${r.status}: ${j.error}`);
  const arr = j.data?.artifacts || j.data || [];
  return arr.find((x) => x.step === step && x.entityId === entityId)?.data || {};
}

const out = [];
let missed = 0;
for (const m of manifest) {
  const g = scores[m.id];
  if (!g || g.score == null) { console.log(`SKIP ${m.id} (no score)`); missed++; continue; }
  const b64 = readFileSync(m.file).toString('base64');
  const dataUrl = `data:image/jpeg;base64,${b64}`;
  const candId = 'b0-c0';
  const gate = gateOutcome(g.score);
  const genHistory = { batches: [{ id: 'b0', createdAt: new Date().toISOString(),
    direction: `real Lucid Origin generation (${m.step})` + (m.styleDna ? ` (project style: ${m.styleDna})` : ''), prompt: m.prompt,
    candidates: [{ id: candId, swatch: `url(${dataUrl})`,
      payload: { provider: 'leonardo-lucid-origin', engine: 'Leonardo (Lucid Origin)', assetPath: m.file, vlmScore: g.score, styleDna: m.styleDna ?? null } }] }],
    selectedId: candId };
  let base;
  try { base = await currentData(m.catalogId, m.entityId, m.step); } catch (e) { console.log(`ERR ${m.id}: the stored step could not be read, nothing written (${e.message})`); missed++; continue; }
  const data = { ...base, genHistory };
  if ('selected' in base || base.selected === undefined) data.selected = base.selected ?? 0; // keep gallery selection valid
  data.selectedId = candId;

  const ar = await fetch(`${ORIGIN}/api/pipeline-artifacts`, { method: 'POST', headers: writeHeaders(),
    body: JSON.stringify(buildArtifactPayload({ catalogId: m.catalogId, entityId: m.entityId, step: m.step, data, gate })) });
  const aj = await ar.json();
  // No verdict on an image the app did not store: it would be read as one on the content that is still there.
  if (aj.success === false) { console.log(`ERR ${m.id}: the app refused the image (${aj.error})`); missed++; continue; }
  const artStatus = aj.data?.status ?? aj.data?.artifact?.status ?? '?';

  const verdict = gate.verdict;
  const findings = (`Qwen3-VL-4B scored ${g.score}/10 the Lucid Origin render for ${m.catalogId}::${m.step}. ` +
    (m.styleDna ? `Project style "${m.styleDna}" applied. ` : '') +
    `Defects: ${g.defects || 'none noted'}. Verdict: ${g.verdict || ''}`);
  const vr = await fetch(`${ORIGIN}/api/judge-verdicts`, { method: 'POST', headers: writeHeaders(),
    body: JSON.stringify(buildVerdictPayload({ catalogId: m.catalogId, entityId: m.entityId, step: m.step, gate, findings })) });
  const vj = await vr.json();
  if (vj.success === false) missed++;
  out.push({ id: m.id, catalogId: m.catalogId, step: m.step, score: g.score, verdict, artStatus, verdictOk: vj.success !== false });
  console.log(`${verdict.toUpperCase()} ${g.score}/10  ${m.catalogId}::${m.step}  art=${artStatus} verdictOk=${vj.success !== false}`);
}
console.log(`\nINJECTED ${out.length}; artPass=${out.filter((o) => o.artStatus === 'pass').length}; verdictPass=${out.filter((o) => o.verdict === 'pass').length}`);
writeFileSync(join(dirname(manifestPath), 'inject-out.json'), JSON.stringify(out, null, 1));
if (missed) { console.error(`${missed} of ${manifest.length} not fully injected`); process.exitCode = 1; }
