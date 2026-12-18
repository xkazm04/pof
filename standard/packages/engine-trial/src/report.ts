/**
 * The probe report (`pof.trial-probe/1`) and its two readings: the phase verdict and a Markdown table.
 * Pure: no Node, no browser.
 */
import type { ExecutorId, ExecutorInfo, ExecutorStats, GraphicsApi, ProbeFailure } from '@pof-std/engine-render3d';

export type BrowserId = 'chromium-swiftshader' | 'chrome-gpu' | 'firefox';
export type CellStatus = 'pass' | 'fail' | 'unsupported' | 'not-built';

export interface ProbeCell {
  browser: BrowserId;
  browserVersion: string;
  api: GraphicsApi;
  executor: ExecutorId;
  status: CellStatus;
  /** Required non-empty unless status is 'pass'. */
  detail: string;
  failures: ProbeFailure[];
  info?: ExecutorInfo;
  stats?: ExecutorStats;
  ms: number;
}

export interface ProbeReport {
  format: 'pof.trial-probe/1';
  at: string;
  commit: string;
  machine: { os: string; cpu: string; gpu: string };
  cells: ProbeCell[];
  /** Task 10. */
  env: unknown[];
  kernel?: { rawBytes: number; brotliBytes: number };
}

export const BROWSER_ORDER: readonly BrowserId[] = ['chromium-swiftshader', 'chrome-gpu', 'firefox'];
export const API_ORDER: readonly GraphicsApi[] = ['cpu', 'webgl2', 'webgpu'];
export const EXECUTOR_ORDER: readonly ExecutorId[] = ['cpu', 'playcanvas', 'poof', 'wgpu'];

/** Blocking: every 'fail' and 'not-built' cell, and every non-pass cell with an empty detail. */
export function phaseCheck(r: ProbeReport): { pass: boolean; blocking: ProbeCell[] } {
  const blocking = r.cells.filter(
    (c) => c.status === 'fail' || c.status === 'not-built' || (c.status !== 'pass' && c.detail.trim() === ''),
  );
  return { pass: blocking.length === 0, blocking };
}

const ordered = <T>(seen: Iterable<T>, order: readonly T[]): T[] => {
  const set = new Set(seen);
  return [...order.filter((x) => set.has(x)), ...[...set].filter((x) => !order.includes(x))];
};

const esc = (s: string): string => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

const cellText = (c: ProbeCell): string => (c.status === 'pass' ? 'pass' : `${c.status}: ${esc(c.detail)}`);

/** One row per browser and api, a column per executor; then the failures of every non-pass cell. */
export function toMarkdown(r: ProbeReport): string {
  const verdict = phaseCheck(r);
  const executors = ordered(r.cells.map((c) => c.executor), EXECUTOR_ORDER);
  const browsers = ordered(r.cells.map((c) => c.browser), BROWSER_ORDER);
  const apis = ordered(r.cells.map((c) => c.api), API_ORDER);
  const out: string[] = [
    '# Phase 1a probe',
    '',
    `- at: ${r.at}`,
    `- commit: ${r.commit}`,
    `- machine: ${esc(r.machine.os)}; cpu ${esc(r.machine.cpu)}; gpu ${esc(r.machine.gpu)}`,
    `- phase check: **${verdict.pass ? 'pass' : 'blocked'}** (${verdict.blocking.length} blocking of ${r.cells.length} cells)`,
    '',
    `| browser | api | ${executors.join(' | ')} |`,
    `| --- | --- | ${executors.map(() => '---').join(' | ')} |`,
  ];
  for (const b of browsers) {
    for (const a of apis) {
      const row = r.cells.filter((c) => c.browser === b && c.api === a);
      if (row.length === 0) continue;
      const cols = executors.map((e) => {
        const c = row.find((x) => x.executor === e);
        return c ? cellText(c) : '-';
      });
      out.push(`| ${b} | ${a} | ${cols.join(' | ')} |`);
    }
  }
  const versions = new Map(r.cells.map((c) => [c.browser, c.browserVersion]));
  out.push('', '## Browsers', '');
  for (const b of browsers) out.push(`- ${b}: ${versions.get(b) ?? 'unmeasured'}`);
  const notPass = r.cells.filter((c) => c.status !== 'pass');
  if (notPass.length > 0) {
    out.push('', '## Not passing', '');
    for (const c of notPass) {
      out.push(`- ${c.browser} / ${c.api} / ${c.executor}: ${c.status}: ${esc(c.detail) || '(no detail)'}`);
      for (const f of c.failures) out.push(`  - ${f.sample} ${f.field}: expected ${f.expected}, got ${f.actual}`);
    }
  }
  return `${out.join('\n')}\n`;
}
