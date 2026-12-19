/** The verifier's report as markdown, for a person reading the command's output. */
import type { VerifyReport } from './verify.ts';

const MIB = 1_048_576;
const GIB = 1_073_741_824;
const MAX_PROBLEMS = 200;

const bytes = (n: number): string => (n >= GIB ? `${(n / GIB).toFixed(3)} GiB` : n >= MIB ? `${(n / MIB).toFixed(2)} MiB` : `${(n / 1024).toFixed(1)} KiB`);
const int = (n: number): string => n.toLocaleString('en-US');

export function reportMarkdown(r: VerifyReport): string {
  const lines: string[] = [];
  lines.push(`# Cooked world verification: ${r.world || '(unreadable)'} r${r.revision}`, '');
  lines.push(`**${r.ok ? 'PASS' : 'FAIL'}**: ${r.problems.length === 0 ? 'no problems' : `${int(r.problems.length)} problem(s)`}.`, '');
  if (r.catalogSha256) lines.push(`Catalog sha256 \`${r.catalogSha256}\`.`, '');

  lines.push('## World', '');
  if (r.unreadableBlobs > 0) {
    lines.push(`**The totals exclude ${int(r.unreadableBlobs)} unreadable blobs** (missing, unreadable or failing their hash): stored bytes, the per-kind table and the bootstrap size are not the world's, and the 4 GiB check cannot pass.`, '');
  }
  lines.push('| measure | value |', '| --- | --- |');
  lines.push(`| shards | ${int(r.shards)} |`, `| cells | ${int(r.cells)} |`, `| distinct entities | ${int(r.entities)} |`);
  lines.push(`| distinct blobs | ${int(r.blobs)} |`, `| unreadable blobs (excluded) | ${int(r.unreadableBlobs)} |`, `| stored bytes | ${int(r.storedBytes)} (${bytes(r.storedBytes)}) |`);
  lines.push(`| over 4 GiB (4,294,967,296 bytes) | ${r.passesFourGiB ? 'yes' : 'no'} |`);
  lines.push(`| container-only duplicates | ${int(r.containerOnlyDuplicates)} |`, '');
  lines.push(
    'Container-only duplicates are blobs with different sha256 but equal decoded content, counted over every blob: a mesh by its',
    'quantised vertices and LOD 0 indices, a heightfield by its samples, a texture by its size and its level 0 inflated from the',
    'container (zstd or as stored), so the same UASTC blocks in two containers count. Every texture level is inflated and held to',
    'its UASTC length; the transcode sample below is what is decoded to pixels.',
    '',
  );

  lines.push('| kind | blobs | stored bytes |', '| --- | ---: | ---: |');
  for (const k of ['texture', 'mesh', 'heightfield'] as const) lines.push(`| ${k} | ${int(r.byKind[k].blobs)} | ${int(r.byKind[k].storedBytes)} (${bytes(r.byKind[k].storedBytes)}) |`);
  lines.push('');

  const b = r.bootstrap;
  lines.push('## Bootstrap', '');
  lines.push(`${int(b.blobs)} blobs, ${int(b.storedBytes)} bytes (${bytes(b.storedBytes)}); with world.json and the catalog ${int(b.plusManifestAndCatalog)} bytes (${bytes(b.plusManifestAndCatalog)}). Code and decoders: ${b.codeAndDecoders}.`, '');

  lines.push('## Route demand', '');
  const routes = Object.entries(r.demand);
  if (routes.length === 0) lines.push('No route demand was computed.', '');
  else {
    lines.push('| route | policy | metres | cells | initial | admitted | peak | turnovers |', '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (const [id, d] of routes) {
      for (const [policy, x] of [['desktop (800 MiB)', d.desktop], ['phone floor (400 MiB)', d.phoneFloor]] as const) {
        lines.push(`| ${id} | ${policy} | ${x.routeMetres.toFixed(0)} | ${int(x.distinctCells)} | ${bytes(x.initialBytes)} | ${bytes(x.admittedBytes)} | ${bytes(x.peakBytes)} | ${x.turnovers.toFixed(2)} |`);
      }
    }
    lines.push('');
  }

  const t = r.transcoded;
  lines.push('## Transcode sample', '');
  lines.push(`${int(t.sampled)} textures sampled, ${int(t.failed)} failed; level 0 to BC7: ${t.msPerMegapixel === 'unmeasured' ? 'unmeasured' : `${t.msPerMegapixel.bc7.toFixed(2)} ms per megapixel (mean)`}.`, '');

  if (r.problems.length > 0) {
    lines.push('## Problems', '');
    for (const p of r.problems.slice(0, MAX_PROBLEMS)) lines.push(`- \`${p.where}\`${p.blob ? ` blob \`${p.blob}\`` : ''}: ${p.detail}`);
    if (r.problems.length > MAX_PROBLEMS) lines.push(`- ... and ${int(r.problems.length - MAX_PROBLEMS)} more in verify-report.json`);
    lines.push('');
  }
  return lines.join('\n');
}
