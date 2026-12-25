/**
 * Named seat sets. v1 ships them in code; a preset expands to `Seat[]` with ids `s1`, `s2`, ...
 *
 * Model ids checked 2026-12-18: `claude --help` (Claude Code 2.1.352) takes `--model <full name>`
 * and `--effort low|medium|high|xhigh|max`; codex-cli 0.177.4's model cache lists `gpt-6.3-astra`
 * and `gpt-6.1-sol`, both with reasoning levels low..max.
 */
import type { CouncilPreset, Seat, SeatCli, SeatEffort } from '@/lib/council/types';

export const COUNCIL_PRESETS: readonly CouncilPreset[] = [
  {
    id: 'fable-high-vs-astra-xhigh',
    label: 'Fable 5.2 high vs GPT 6.3 Astra xhigh',
    seats: [
      { cli: 'claude', model: 'claude-fable-5-2', effort: 'high', label: 'Fable 5.2 high' },
      { cli: 'codex', model: 'gpt-6.3-astra', effort: 'xhigh', label: 'GPT 6.3 Astra xhigh' },
    ],
  },
  {
    id: 'opus-vs-sol',
    label: 'Opus 5.5 high vs GPT 6.1 Sol high',
    seats: [
      { cli: 'claude', model: 'claude-opus-5-5', effort: 'high', label: 'Opus 5.5 high' },
      { cli: 'codex', model: 'gpt-6.1-sol', effort: 'high', label: 'GPT 6.1 Sol high' },
    ],
  },
  // Codex seats only: the preset that can make pictures (Claude Code has no image-generation tool).
  {
    id: 'astra-vs-sol',
    label: 'GPT 6.3 Astra high vs GPT 6.1 Sol high',
    seats: [
      { cli: 'codex', model: 'gpt-6.3-astra', effort: 'high', label: 'GPT 6.3 Astra high' },
      { cli: 'codex', model: 'gpt-6.1-sol', effort: 'high', label: 'GPT 6.1 Sol high' },
    ],
  },
];

/** The CLIs v1 can drive. The other `SeatCli` names are refused at start. */
export const SUPPORTED_CLIS: readonly SeatCli[] = ['claude', 'codex'];
export const SEAT_EFFORTS: readonly SeatEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

export function listPresets(): CouncilPreset[] {
  return COUNCIL_PRESETS.map((p) => ({ ...p, seats: p.seats.map((s) => ({ ...s })) }));
}

export function findPreset(id: string): CouncilPreset | undefined {
  return COUNCIL_PRESETS.find((p) => p.id === id);
}

/** Expand a preset (or any seat list without ids) into run seats `s1`, `s2`, ... */
export function seatsFrom(seats: readonly Omit<Seat, 'id'>[]): Seat[] {
  return seats.map((s, i) => ({ ...s, id: `s${i + 1}` }));
}

/**
 * The seats in a drawn order. Labels and seat folders follow the seat order, and a preset's order is public, so a blind
 * run in preset order names its models: A would always be the first one.
 */
export function drawn<T>(seats: readonly T[]): T[] {
  const out = [...seats];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** `A`, `B`, ... `Z`, then `AA`, `AB`, ... */
export function labelFor(index: number): string {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}
