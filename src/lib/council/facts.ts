/**
 * Server-only: what the owner reads before starting a council: each preset's models, what it can make here, how long
 * it can run, and what earlier runs with the same models used. No model is called to find any of it out, and no price
 * is made up: use is shown in the units the CLIs reported.
 */
import { getCouncilDb } from '@/lib/council/councilDb';
import { cliStatus } from '@/lib/council/cliStatus';
import { listPresets } from '@/lib/council/presets';
import { DEFAULT_RUN_TIMEOUT_MS, SEAT_TIMEOUT_MS } from '@/lib/council/runner';
import { COUNCIL_SLOTS } from '@/lib/council/slots';
import type { CouncilFacts, CliStatus, PastUse, PresetFacts } from '@/lib/council/view';
import type { CouncilBrief, CouncilOutput, OutputKind, Seat, SeatCli } from '@/lib/council/types';

const KINDS: readonly OutputKind[] = ['text', 'image', 'spike'];
const PAST_SHOWN = 3;
/** How far back earlier use is looked for. */
const PAST_SCANNED = 200;

const signature = (seats: readonly Pick<Seat, 'cli' | 'model' | 'effort'>[]) => seats.map((s) => `${s.cli}/${s.model}/${s.effort ?? ''}`).sort().join(' ');

/** Why a preset can not make this kind here; undefined when nothing known stands in the way. */
export function whyNot(seats: readonly Pick<Seat, 'cli'>[], kind: OutputKind, clis: Partial<Record<SeatCli, CliStatus>>): string | undefined {
  if (kind === 'image' && seats.some((s) => s.cli === 'claude')) return 'Claude can not make images, so its seat would always fail.';
  for (const { cli } of seats) {
    const state = clis[cli]?.state;
    if (state === 'not-installed') return `The "${cli}" program is not installed on this computer.`;
    if (state === 'not-signed-in') return `The "${cli}" program is not signed in on this computer. Sign in with "${cli === 'codex' ? 'codex login' : 'claude auth login'}".`;
  }
  return undefined;
}

function json<T>(raw: string | null): T | undefined {
  if (!raw) return undefined;
  try { return JSON.parse(raw) as T; } catch { return undefined; }
}

function pastRuns(): Map<string, PastUse[]> {
  const db = getCouncilDb();
  const runs = db.prepare(`SELECT id, brief, seats, created_at FROM council_runs WHERE mode = 'attempts' AND state IN ('done', 'failed', 'cancelled')
    ORDER BY created_at DESC, rowid DESC LIMIT ?`).all(PAST_SCANNED) as { id: string; brief: string; seats: string; created_at: string }[];
  const usageOf = db.prepare('SELECT usage FROM council_outputs WHERE run_id = ?');
  const by = new Map<string, PastUse[]>();
  for (const r of runs) {
    const seats = json<Seat[]>(r.seats);
    const brief = json<CouncilBrief>(r.brief);
    if (!seats?.length || !brief) continue;
    const used = (usageOf.all(r.id) as { usage: string | null }[])
      .map((o) => json<NonNullable<CouncilOutput['usage']>>(o.usage))
      .filter((u): u is NonNullable<CouncilOutput['usage']> => !!u && !!((u.inputTokens ?? 0) + (u.outputTokens ?? 0)));
    if (!used.length) continue;
    const key = signature(seats);
    by.set(key, [...(by.get(key) ?? []), {
      at: r.created_at, kind: brief.kind, seats: seats.length, reported: used.length,
      inputTokens: used.reduce((n, u) => n + (u.inputTokens ?? 0), 0), outputTokens: used.reduce((n, u) => n + (u.outputTokens ?? 0), 0),
    }]);
  }
  return by;
}

/** How long a run may take, and how many seats work at once. */
export function councilLimits(): CouncilFacts['limits'] {
  const minutes = (ms: number) => Math.round(ms / 60_000);
  return {
    runMinutes: minutes(DEFAULT_RUN_TIMEOUT_MS), atOnce: COUNCIL_SLOTS,
    seatMinutes: { text: minutes(SEAT_TIMEOUT_MS.text), image: minutes(SEAT_TIMEOUT_MS.image), spike: minutes(SEAT_TIMEOUT_MS.spike) },
  };
}

export async function councilFacts(): Promise<CouncilFacts> {
  const presets = listPresets();
  const names = [...new Set(presets.flatMap((p) => p.seats.map((s) => s.cli)))];
  const clis = Object.fromEntries(await Promise.all(names.map(async (c) => [c, await cliStatus(c)] as const))) as CouncilFacts['clis'];
  const past = pastRuns();
  return {
    presets: presets.map((p): PresetFacts => {
      const mine = past.get(signature(p.seats)) ?? [];
      return {
        id: p.id, label: p.label, seats: p.seats,
        kinds: Object.fromEntries(KINDS.map((k) => {
          const why = whyNot(p.seats, k, clis);
          return [k, why ? { ok: false, why } : { ok: true }];
        })) as PresetFacts['kinds'],
        past: mine.slice(0, PAST_SHOWN), pastRuns: mine.length,
      };
    }),
    clis,
    limits: councilLimits(),
  };
}
