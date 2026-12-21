import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { installResolveHook } from './resolveHook.ts';
import type { Course } from './liveGround.ts';

const [out, courseFile, fitFile, exchange] = process.argv.slice(2);
if (!fitFile) throw new Error('Usage: node liveCli.ts out course.json fit.json [Kestrel export folder]');
installResolveHook();
const pack = exchange ? (await import('./kestrelCook.ts')).cookCast(exchange) : undefined;
const course: Course = JSON.parse(readFileSync(courseFile, 'utf8'));
const rows: number[][] = JSON.parse(readFileSync(fitFile, 'utf8'));
course.stations = course.stations.map(({ primitives }) => ({ primitives }));
const local = (p: string) => fileURLToPath(new URL(p, import.meta.url)).replaceAll('\\', '/');
const result = await build({
  define: { __KESTREL__: JSON.stringify(!!pack) },
  configFile: false, publicDir: false, logLevel: 'error',
  resolve: { alias: [{ find: /^@pof-std\/([a-z0-9-]+)$/, replacement: local('../../') + '$1/src/index.ts' }] },
  build: {
    target: 'es2023', write: false,
    lib: { entry: local('../harness/live.ts'), formats: ['iife'], name: 'PoofLive' },
  },
});
const chunks = (Array.isArray(result) ? result : [result]).flatMap(b => 'output' in b ? b.output : []);
const [main] = chunks;
if (chunks.length !== 1 || main.type !== 'chunk') throw new Error('Expected one browser bundle');
const data = JSON.stringify({ course, rows, pack }).replaceAll('<', '\\u003c');
const template = readFileSync(local('../harness/live.html'), 'utf8');
const output = template.replace('__DATA__', () => data).replace('__CODE__', () => main.code.replace(/<\/script/gi,'<\\/script'));
mkdirSync(out, { recursive:true });
writeFileSync(join(out,'index.html'),output);
process.stdout.write('Live build written to ' + out + '\n');
