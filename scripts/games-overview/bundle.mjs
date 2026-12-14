import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import ts from 'typescript';
import { ui } from './boundaries.mjs';

// Only static value imports already loaded by LayoutLab at a67350f00 qualify.
// If the host moves a dependency out of its initial graph, charge it again.
function hostImports(project) {
  function imports(file) {
    const path = resolve(project, 'src/components/layout-lab', file);
    if (!existsSync(path)) return new Set();
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest);
    const names = new Set();
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement)) continue;
      const clause = statement.importClause;
      const bindings = clause?.namedBindings;
      if (clause?.isTypeOnly || (!clause?.name && bindings && ts.isNamedImports(bindings)
        && bindings.elements.every((item) => item.isTypeOnly))) continue;
      names.add(statement.moduleSpecifier.text);
    }
    return names;
  }
  const lab = imports('LayoutLab.tsx');
  const shared = new Set();
  if (lab.has('@/stores/activeGameStore')) shared.add('@/stores/activeGameStore');
  if (lab.has('./hooks/useLabRouteSync') && imports('hooks/useLabRouteSync.ts').has('@/lib/shell/labRoute')) {
    shared.add('@/lib/shell/labRoute');
  }
  if (lab.has('./CatalogMatrix') && imports('CatalogMatrix.tsx').has('./hooks/useStepJudgeVerdicts')) {
    shared.add('@/components/layout-lab/hooks/useStepJudgeVerdicts');
  }
  return shared;
}

function closure(chunks, root) {
  const seen = new Set();
  function visit(chunk) {
    if (seen.has(chunk)) return;
    seen.add(chunk);
    for (const name of chunk.imports) {
      const dependency = chunks.find((other) => other.fileName === name);
      if (dependency) visit(dependency);
    }
  }
  visit(root);
  return seen;
}

function size(chunks) {
  let bytes = 0;
  let gzip = 0;
  for (const { code } of chunks) {
    bytes += Buffer.byteLength(code);
    gzip += gzipSync(code, { level: 9 }).byteLength;
  }
  return { bytes, gzip };
}

// A single split build preserves the production dependency graph. Overview
// needs Blueprint's static closure. A direct Cast link needs that same closure
// plus the lazy sheet chunk and its dependencies, each paid for exactly once.
async function measure(project, host) {
  const { rolldown } = await import('rolldown');
  const build = await rolldown({
    input: resolve(project, ui, 'Blueprint.tsx'),
    platform: 'browser',
    external: (id) => /^(?:react|react-dom|next)(?:\/|$)|\.css$/.test(id) || host.has(id),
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
    const entry = chunks.find((chunk) => chunk.isEntry);
    const cast = chunks.find((chunk) => chunk.isDynamicEntry && chunk.facadeModuleId === resolve(project, ui, 'Cast.tsx'));
    if (!entry || !cast) throw new Error('Expected Blueprint with a lazy Cast entry');
    const overview = closure(chunks, entry);
    if (![...overview].some((chunk) => Object.hasOwn(chunk.modules, resolve(project, ui, 'Overview.tsx')))) {
      throw new Error('Overview is not reachable from Blueprint');
    }
    const extra = [...closure(chunks, cast)].filter((chunk) => !overview.has(chunk));
    return { Overview: size(overview), Cast: size([...overview, ...extra]), increment: size(extra) };
  } finally {
    await build.close();
  }
}

export async function bundle(project, report) {
  process.env.RAYON_NUM_THREADS ??= '2';
  const host = hostImports(project);
  const routes = await measure(project, host);
  if (host.size) {
    const full = await measure(project, new Set());
    process.stdout.write('Before host deductions (raw/gzip B): Overview ' + full.Overview.bytes + '/' +
      full.Overview.gzip + ', Cast ' + full.Cast.bytes + '/' + full.Cast.gzip + '\n');
    process.stdout.write('Static host imports: ' + [...host].join(', ') + '\n');
  }
  process.stdout.write('Incremental Cast JS ' + routes.increment.bytes + ' B, gzip ' + routes.increment.gzip + ' B\n');
  for (const entry of ['Overview', 'Cast']) {
    const { bytes, gzip } = routes[entry];
    const message = entry + ' JS ' + bytes + '/393216 B, gzip ' + gzip + '/122880 B';
    process.stdout.write(message + '\n');
    if (!bytes || bytes > 384 * 1024 || gzip > 120 * 1024) report('bundle', message);
  }
}
