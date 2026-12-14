import { posix } from 'node:path';
import ts from 'typescript';

export const ui = 'src/components/layout-lab/game/blueprint';
export const operations = 'src/components/layout-lab/game/operations';
export const lib = 'src/lib/games/blueprint';
export const api = 'src/app/api/games/blueprint';

function layer(file) {
  if (file.startsWith(ui + '/') || file.startsWith(operations + '/')) return 'view';
  if (file.startsWith(api + '/')) return 'api';
  if (file.startsWith(lib + '/server/')) return 'server';
  if (file.startsWith(lib + '/')) return 'shared';
}

// Host adapters only. Neither the old Overview implementation nor the staged exports
// are public entry points. Tests and other Cockpit rooms are not dependency roots.
const host = {
  view: [
    /^react(?:-dom|-window)?(?:\/|$)/, /^(lucide-react|markdown-to-jsx)$/,
    /^src\/components\/(?:layout-lab\/)?ui(?:\/|$)/,
    /^src\/components\/layout-lab\/(?:theme|statusLanguage|canonStore|labArtifactCache|hooks\/useStepJudgeVerdicts)$/,
    /^src\/components\/layout-lab\/game\/(?:voice\/voiceRoomParam|cockpit\/cockpitData)$/,
    /^src\/components\/(?:modules\/shared\/InlineErrorRetry|layout-lab\/steps\/shared\/DataTable)$/,
    /^src\/lib\/games\/(?:runners\/runnerTypes|godot\/buildHealthTypes)$/,
    /^src\/lib\/(?:status-token|constants)$/, /^src\/hooks\/useSuspend$/, /^zod$/,
    /^src\/(?:hooks\/useHotkey|stores\/activeGameStore)$/,
    /^src\/lib\/(?:api-utils|status\/readiness|shell\/labRoute|catalog\/canon\/profiles)$/,
    /^src\/lib\/games\/(?:types|scope|rooms|registry)$/,
  ],
  api: [/^next\/server$/, /^src\/lib\/api-(?:utils|auth)$/],
  server: [
    /^node:/, /^(?:better-sqlite3|sharp|zod)$/,
    /^src\/lib\/games\/(?:laneJson|intake\/files|gtai-quest\/(?:campaignBaseline|loadContext|types)|story\/campaignMap|art\/(?:readArtRounds|artConfig)|registry|types|scope)$/,
    /^src\/lib\/catalog\/(?:seed|types|pipelines\/contracts\/contracts(?:Read|Snapshot|Parse))$/,
    /^src\/lib\/catalog\/(?:acceptance\/(?:judgeBridge|ueStaticCheckers)|pipeline-registry|sections|pipelines\/registry\.generated)$/,
    /^src\/lib\/(?:catalog|pipeline-artifacts|feature-matrix)-db$/,
    /^src\/lib\/craft\/(?:craft-verdicts-db|craftCell)$/,
    /^src\/lib\/status\/(?:judge-verdicts-db|statusModel|statusReads|readiness)$/,
    /^src\/lib\/voice\/(?:types|voice-db|castingDb|castingView|design|conn|lineQueue)$/,
    /^src\/lib\/visual-gen\/generated-(?:assets|icons)$/,
  ],
  shared: [/^zod$/, /^src\/lib\/games\/types$/],
};

const allowed = {
  view: ['view', 'shared'],
  api: ['server', 'shared'],
  server: ['server', 'shared'],
  shared: ['shared'],
};

function targetName(file, spec) {
  if (spec.startsWith('.')) return posix.join(posix.dirname(file), spec);
  if (spec.startsWith('@/')) return posix.join('src', spec.slice(2));
  return spec;
}

function specifier(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isImportTypeNode(node)) return node.argument.literal;
  if (ts.isExternalModuleReference(node)) return node.expression;
  if (ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.text === 'require')) {
    return node.arguments[0];
  }
}

export function link(graph, file, node, fail) {
  const spec = specifier(node);
  if (!spec) return;
  if (!ts.isStringLiteralLike(spec)) return fail('boundaries', 'computed module path');
  const name = targetName(file, spec.text).replace(/\.[mc]?[jt]sx?$/, '');
  const from = layer(file);
  const to = layer(name);
  if (!to) {
    if (!host[from].some((rule) => rule.test(name))) fail('boundaries', spec.text);
    return;
  }
  if (!allowed[from].includes(to)) fail('boundaries', from + ' -> ' + to + ' (' + spec.text + ')');
  const target = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
    .map((extension) => name + extension).find((path) => graph.has(path));
  if (target) graph.get(file).add(target);
  else fail('boundaries', 'unresolved ' + name);
}

// Include type-only, re-export, and lazy edges. A shared type can be moved
// into the owning lower layer instead of introducing a back edge.
export function checkCycles(graph, fail) {
  const path = [];
  const done = new Set();
  function visit(file) {
    if (done.has(file)) return;
    if (path.includes(file)) {
      fail('cycles', [...path.slice(path.indexOf(file)), file].join(' -> '));
      return;
    }
    path.push(file);
    for (const other of graph.get(file)) visit(other);
    path.pop();
    done.add(file);
  }
  for (const file of graph.keys()) visit(file);
}
