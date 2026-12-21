#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { installResolveHook } from './resolveHook.ts';

installResolveHook();
const [command, out] = process.argv.slice(2);
if (!out) throw new Error('Usage: node standard/packages/engine-trial/src/rollCli.ts fit|preview|proof|study|dress|watch|guide|audit|film|stills|review <directory> [destination] [samples] [view]');
mkdirSync(out, { recursive: true });
const file = join(out, 'fit.json');
if (command === 'guide') {
  const { paintGuide } = await import('./rollGuide.ts');
  const { encodePng } = await import('@pof-std/engine-cook');
  writeFileSync(join(out,'courier-uv.png'),await encodePng(paintGuide()));
} else if (command === 'fit') {
  const { rehearse } = await import('./rollFit.ts');
  const rows = rehearse(12, step => process.stdout.write(`iteration ${step.iteration}, error ${step.error.toFixed(3)}\n`));
  writeFileSync(file, JSON.stringify(rows));
} else if (command === 'dress') {
  const { dressFit, rehearse } = await import('./rollFit.ts');
  const log = ({iteration,error}: {iteration:number;error:number}) =>
    process.stdout.write(`iteration ${iteration}, error ${error.toFixed(3)}\n`);
  const seed = rehearse(12,log);
  writeFileSync(file, JSON.stringify(dressFit(seed,12,log)));
} else if (command === 'stills') {
  const { rollStills } = await import('./rollStillsNode.ts');
  const destination = process.argv[4] ?? out;
  mkdirSync(destination,{recursive:true});
  await rollStills(JSON.parse(readFileSync(file,'utf8')),destination,Number(process.argv[5] ?? 16));
} else if (command === 'film') {
  const { rollFilm } = await import('./rollFilmNode.ts');
  const destination = process.argv[4] ?? out;
  mkdirSync(destination,{recursive:true});
  await rollFilm(JSON.parse(readFileSync(file,'utf8')),destination,Number(process.argv[5] ?? 16),process.argv[6]);
} else if (command === 'review') {
  const { review } = await import('./rollReviewNode.ts');
  await review(out);
} else if (command === 'audit') {
  const { audit } = await import('./rollAudit.ts');
  const destination = process.argv[4] ?? out;
  mkdirSync(destination,{recursive:true});
  const result = audit(JSON.parse(readFileSync(file,'utf8')));
  writeFileSync(join(destination,'metrics.json'),JSON.stringify(result,(_,v)=>
    typeof v==='number' ? Number(v.toPrecision(9)) : v,2)+'\n');
  process.stdout.write(JSON.stringify({pass:result.pass,failed:result.failed,tuck:result.tuck})+'\n');
  if (!result.pass) process.exitCode = 1;
} else if (command === 'watch') {
  const { watch } = await import('./rollCaptureNode.ts');
  await watch(JSON.parse(readFileSync(file,'utf8')),out);
} else if (command === 'preview') {
  const { preview } = await import('./rollPreview.ts');
  await preview(JSON.parse(readFileSync(file, 'utf8')), out);
} else if (command === 'study') {
  const { study } = await import('./rollCaptureNode.ts');
  await study(JSON.parse(readFileSync(file, 'utf8')), out, JSON.parse(readFileSync(join(out,'study.json'),'utf8')));
} else if (command === 'proof') {
  const { proofs } = await import('./rollCaptureNode.ts');
  await proofs(JSON.parse(readFileSync(file, 'utf8')), out);
} else {
  throw new Error('Unknown roll command');
}
