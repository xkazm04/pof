/* eslint-disable no-console -- CLI harness; stdout is its interface. */
/**
 * Realize the text-hardening wins on /status: apply each `.claude/quality-hardening/text-*.json`
 * deliverable's `bestContent` to its stored artifact (server re-grades with the shape checker),
 * (exit 1 when one was not applied) so a subsequent rejudge records the ≥90 verdict and the cell turns verified-green.
 *
 *   npx tsx scripts/realize-text.ts        # apply all text-* deliverables
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { appData, appOrigin, writeHeaders } from './app.mjs';

const ORIGIN = appOrigin(['POF_JUDGE_ORIGIN']);
const DIR = '.claude/quality-hardening';

async function main() {
  const files = readdirSync(DIR).filter((f) => f.startsWith('text-') && f.endsWith('.json'));
  let missed = 0;
  for (const f of files) {
    const d = JSON.parse(readFileSync(join(DIR, f), 'utf8')) as { subject: string; bestContent?: Record<string, unknown>; bestScore?: number };
    if (!d.bestContent) { console.log(`  SKIP ${f} — no bestContent`); continue; }
    const [catalogId, rest] = d.subject.split('::').map((s) => s.trim());
    const step = rest.split('(')[0].trim();

    // Find the artifact for this step; prefer an entity named in the subject, else first sorted.
    const arts = (await appData(`${ORIGIN}/api/pipeline-artifacts?${new URLSearchParams({ catalogId })}`) ?? []) as { entityId: string; step: string }[];
    const forStep = arts.filter((a) => a.step === step).sort((a, b) => a.entityId.localeCompare(b.entityId));
    const named = forStep.find((a) => d.subject.includes(a.entityId));
    const entityId = (named ?? forStep[0])?.entityId;
    if (!entityId) { console.log(`  MISS ${catalogId}::${step} — no artifact`); missed++; continue; }

    const graded = await appData(`${ORIGIN}/api/pipeline-artifacts`, {
      method: 'POST', headers: writeHeaders(),
      body: JSON.stringify({ catalogId, entityId, step, data: d.bestContent, status: 'pass' }),
    }).then((d: { status?: string } | null) => d?.status ?? '?', (e: Error) => { missed++; return `ERR ${e.message}`; });
    console.log(`  ${catalogId}::${step} [${entityId}] applied → checker=${graded} (target rejudge ${d.bestScore})`);
  }
  if (missed) { console.error(`${missed} deliverable(s) not applied`); process.exitCode = 1; }
}
main().catch((e) => { console.error('FATAL', e instanceof Error ? e.message : e); process.exit(1); });
