/**
 * What closing or reloading the page would interrupt. The whole page goes, so it counts the running CLI sessions and
 * an in-flight one-shot phase (no one-shot request survives a reload: `oneShotJobStore` rests it at
 * reload-interrupted).
 *
 * Every reason is a WARNING the user can override, never a block: the browser's prompt offers "leave anyway". The
 * drain lane is a server lease and is never a reason. Pure: `useLeaveGuard` collects the sources.
 */
import { IN_FLIGHT_PHASES, type OneShotPhase } from '@/stores/oneShotJobStore';

export interface LeaveReason {
  source: 'cli-session' | 'one-shot';
  /** The work ("CLI task running"). */
  what: string;
  /** Where it runs (terminal label, panel). */
  where: string;
}

export interface LeaveSources {
  sessions?: Readonly<Record<string, { isRunning: boolean; label: string }>>;
  oneShotPhase?: OneShotPhase;
}

export function leaveRisk(sources: LeaveSources): LeaveReason[] {
  const out: LeaveReason[] = [];
  for (const s of Object.values(sources.sessions ?? {})) {
    if (s.isRunning) out.push({ source: 'cli-session', what: 'CLI task running', where: s.label });
  }
  const phase = sources.oneShotPhase;
  if (phase && IN_FLIGHT_PHASES.includes(phase)) {
    out.push({ source: 'one-shot', what: `One-shot run ${phase}`, where: 'One-shot' });
  }
  return out;
}
