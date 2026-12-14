import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { api, checkCycles, lib, operations, ui } from './boundaries.mjs';
import { bundle } from './bundle.mjs';
import { reachability } from './reachability.mjs';
import { scan, stylesheet } from './rules.mjs';

const project = process.argv[2] === '--fixture' ? resolve(process.argv[3]) : process.cwd();
const paths = [ui, operations, lib, api].flatMap((base) => {
  const dir = resolve(project, base);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true })
    .filter((name) => /\.(?:tsx?|css)$/.test(name))
    .map((name) => base + '/' + name.replaceAll('\\', '/'));
}).sort();
const sources = paths.filter((p) => !p.endsWith('.css'));
const view = paths.filter((p) => p.startsWith(operations + '/') || (p.startsWith(ui + '/') && !/\/tokens\.(?:css|ts)$/.test(p)));
const entries = ['Overview', 'Cast'].filter((name) => paths.includes(ui + '/' + name + '.tsx'));
const generated = paths.filter((p) => p === ui + '/tokens.css' || p === ui + '/tokens.ts');
const graph = new Map(paths.map((file) => [file, new Set()]));
const keys = new Set();
const counts = {
  boundaries: sources.length,
  cycles: sources.length,
  hygiene: sources.length,
  size: paths.length,
  tokens: view.length,
  'token-drift': generated.length,
  'type-floor': view.length + generated.filter((p) => p.endsWith('.css')).length,
  narration: view.filter((p) => !p.endsWith('.css')).length,
  keymap: Number(paths.includes(ui + '/keys.ts')),
  strict: sources.length,
  bundle: entries.length,
};
const errors = new Map();
function fail(rule, issue) {
  errors.set(rule, (errors.get(rule) ?? 0) + 1);
  process.stderr.write('[' + rule + '] ' + issue + '\n');
}

// Use the host types for imported declarations, but scope additional diagnostics
// to the feature. The repository typecheck still checks the entire old tree.
function strict() {
  const path = resolve('tsconfig.games-overview.json');
  const { config, error } = ts.readConfigFile(path, ts.sys.readFile);
  if (error) throw new Error(error.messageText);
  const files = sources.map((file) => resolve(project, file));
  const parsed = ts.parseJsonConfigFileContent({ ...config, include: [], files }, ts.sys, process.cwd());
  const { options } = parsed;
  for (const flag of ['strict', 'noUncheckedIndexedAccess', 'exactOptionalPropertyTypes', 'verbatimModuleSyntax', 'erasableSyntaxOnly']) {
    if (!options[flag]) fail('strict', 'disabled ' + flag);
  }
  const program = ts.createProgram(files, options);
  const diagnostics = [...parsed.errors, ...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()];
  for (const path of files) {
    const file = program.getSourceFile(path);
    if (!file) throw new Error('Unchecked file ' + path);
    diagnostics.push(...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file));
  }
  for (const diagnostic of diagnostics) {
    fail('strict', ts.formatDiagnostic(diagnostic, {
      getCurrentDirectory: () => project, getCanonicalFileName: (s) => s, getNewLine: () => '\n',
    }).trim());
  }
}

for (const path of paths) {
  const text = readFileSync(resolve(project, path), 'utf8');
  const lines = text.trimEnd().split('\n').length;
  if (lines > 400) fail('size', path + ' ' + lines + '/400 LOC');
  if (path.endsWith('.css')) stylesheet(path, text, fail);
  else scan(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true), graph, keys, fail);
}
checkCycles(graph, fail);
if (sources.length) strict();
if (!keys.size) fail('keymap', 'no declared bindings');
else process.stdout.write(keys.size + ' distinct mode/key bindings\n');
if (generated.length !== 2) fail('token-drift', 'expected both generated outputs');
else {
  const result = spawnSync(process.execPath, [resolve('scripts/generate-blueprint.mjs'), '--check'],
    { cwd: project, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) fail('token-drift', (result.stderr + result.stdout).trim());
}
if (entries.length !== 2 || !paths.includes(ui + '/Blueprint.tsx')) fail('bundle', 'expected Blueprint, Overview and Cast');
else {
  try {
    await bundle(project, fail);
  } catch (error) {
    fail('bundle', error.message);
  }
}

const retired = reachability(project, fail);
counts.reachability = retired.checked;
for (const [rule, checked] of Object.entries(counts)) {
  const walked = rule === 'reachability' ? retired.walked : paths.length;
  process.stdout.write(rule + ': walked=' + walked + ' checked=' + checked +
    ' skipped=' + (walked - checked) + ' violations=' + (errors.get(rule) ?? 0) + '\n');
}
process.exitCode = Object.values(counts).includes(0) ? 2 : errors.size ? 1 : 0;
