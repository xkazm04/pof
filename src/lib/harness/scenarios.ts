/**
 * Named harness scenarios — curated `ModuleArea` sets that swap in for the
 * auto-generated registry plan. Shared so EVERY control surface (CLI
 * `run-harness.ts`, HTTP `POST /api/harness`, MCP `pof_harness_start`) selects
 * from the SAME map instead of the CLI owning it privately.
 *
 * Adding an entry here makes `--scenario <name>` (CLI) and `scenario: <name>`
 * (API/MCP) real everywhere at once.
 */

import type { ModuleArea } from './types';

export interface ScenarioDef {
  /** Human-readable name shown when the scenario loads. */
  label: string;
  /** Curated areas fed to the orchestrator as `config.areas`. */
  areas: ModuleArea[];
  /** Per-phase area counts, printed as a breakdown on load. */
  phases: Array<{ label: string; count: number }>;
  /** Total area count (== areas.length). */
  total: number;
}

/** The plans that can be started. None at present. */
export const SCENARIOS: Record<string, ScenarioDef> = {};

const MODULES_UI_DELETED = 'it reworks src/components/modules, which was deleted on 2026-12-22';

/** Plans that were removed, and why: an old command or script is told the reason, not "unknown". */
const RETIRED: Record<string, string> = { 'ui-overhaul': MODULES_UI_DELETED, 'content-overhaul': MODULES_UI_DELETED };

/** The scenarios that can be started, for validation + error messages. */
export function scenarioNames(): string[] {
  return Object.keys(SCENARIOS);
}

/** Why `name` can not be started, or null when it can. One rule for the CLI and the HTTP start. */
export function scenarioError(name: unknown): string | null {
  // Own keys only: `constructor` finds an inherited member.
  const key = typeof name === 'string' ? name : '';
  if (Object.hasOwn(RETIRED, key)) return `Scenario "${name}" can no longer be started: ${RETIRED[key]}.`;
  return Object.hasOwn(SCENARIOS, key) ? null : `Unknown scenario "${name}". Available: ${scenarioNames().join(', ') || 'none'}.`;
}
