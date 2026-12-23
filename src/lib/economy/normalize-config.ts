import type { SimulationConfig } from '@/types/economy-simulator';

/** A finite number from a client value; undefined for an empty one, which `Number()` alone reads as 0. */
export function configNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Coerce a client-supplied numeric config field to a finite integer within [min, max].
 * The server is the real trust boundary: the UI's `min=` attrs are bypassable (curl,
 * replayed requests, the load-run re-simulate path, or stored runs predating a clamp).
 * Without a lower bound + NaN guard, `agentCount: 0` reaches the engine and divides
 * `0/0`, poisoning every metric and the emitted UE5 C++ with NaN/undefined.
 */
export function clampConfigInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = configNumber(value);
  return n === undefined ? fallback : Math.min(Math.max(Math.floor(n), min), max);
}

const PHILOSOPHIES: readonly SimulationConfig['philosophy'][] = ['loot-driven', 'scarcity-based', 'balanced'];

/** Coerce to a known philosophy (fallback: the default `loot-driven`) so the stamped
 *  config label always equals the mechanics the engine actually simulates. */
export function normalizePhilosophy(value: unknown): SimulationConfig['philosophy'] {
  return PHILOSOPHIES.find((p) => p === value) ?? 'loot-driven';
}

/**
 * Normalize a raw client config — the single source of truth for EVERY
 * `runSimulation` entry point (`simulate`, `generate-code`'s re-simulate
 * branch, and the `/sweep` route). Clamping at one call site and not the
 * others reopens the NaN-codegen hole, and the sweep route amplifies an
 * oversized config 31× (1 + 2×15 full simulations per request).
 */
export function normalizeSimulationConfig(raw: unknown): SimulationConfig {
  const cfg = (raw ?? {}) as Record<string, unknown>;
  const seed = Number(cfg.seed);
  return {
    agentCount: clampConfigInt(cfg.agentCount, 1, 500, 100),
    maxLevel: clampConfigInt(cfg.maxLevel, 1, 100, 25),
    maxPlayHours: clampConfigInt(cfg.maxPlayHours, 1, 200, 80),
    philosophy: normalizePhilosophy(cfg.philosophy),
    seed: Number.isFinite(seed) ? seed : Math.floor(Math.random() * 999999),
    flowOverrides: cfg.flowOverrides as SimulationConfig['flowOverrides'],
    itemOverrides: cfg.itemOverrides as SimulationConfig['itemOverrides'],
  };
}
