import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ui } from './boundaries.mjs';

// Each entry includes its own entire static dependency closure, including any
// shared chunks. React and Next are already present in the enclosing lab shell.
// Separate builds make the accounting independent of route traversal order.
export async function bundle(project, entry, report) {
  process.env.RAYON_NUM_THREADS ??= '2';
  const { rolldown } = await import('rolldown');
  const build = await rolldown({
    input: resolve(project, ui, entry + '.tsx'),
    platform: 'browser',
    external: /^(?:react|react-dom|next)(?:\/|$)|\.css$/,
    resolve: { alias: { '@': resolve(project, 'src') } },
    transform: { define: { 'process.env.NODE_ENV': '"production"' } },
    preserveEntrySignatures: 'strict',
    onLog(level, log, handler) {
      if (log.code === 'MODULE_LEVEL_DIRECTIVE') return; // the shell handles 'use client'
      if (log.code === 'UNRESOLVED_IMPORT') throw new Error(log.message);
      handler(level, log);
    },
  });
  try {
    const { output } = await build.generate({ format: 'es', minify: true });
    const chunks = output.filter((file) => file.type === 'chunk');
    const seen = new Set();
    function visit(chunk) {
      if (seen.has(chunk)) return;
      seen.add(chunk);
      for (const name of chunk.imports) {
        const dependency = chunks.find((other) => other.fileName === name);
        if (dependency) visit(dependency);
      }
    }
    for (const chunk of chunks.filter((item) => item.isEntry)) visit(chunk);
    let bytes = 0;
    let gzip = 0;
    for (const { code } of seen) {
      bytes += Buffer.byteLength(code);
      gzip += gzipSync(code, { level: 9 }).byteLength;
    }
    if (!bytes) throw new Error('Empty entry ' + entry);
    const message = entry + ' JS ' + bytes + '/393216 B, gzip ' + gzip + '/122880 B';
    process.stdout.write(message + '\n');
    if (bytes > 384 * 1024 || gzip > 120 * 1024) report('bundle', message);
  } finally {
    await build.close();
  }
}
