/**
 * The plan's room Tech: what agents measured (`recordMetric`) and what the checks the game runs on itself say
 * (`../ownChecks`). A check of the same name as a reported pass or fail stands for both, so nothing is counted twice.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { FloorL0Area } from '@/lib/floor/types';
import { compact, trunc } from '../derive';
import type { FloorGame } from '../game';
import { checkFigures } from '../ownChecks';

type Reported = NonNullable<StatusSnapshot['production']>['metrics'];

const VERDICT = /^(fail|pass)(ed|ing)?$/i;

/** Null when nothing is known of the game's technology. `valueOf`: how the plan words a reported value. */
export function techArea(game: FloorGame, reported: Reported, valueOf: (v: Reported[number]['value']) => FloorL0Area['metrics'][number]['value']): FloorL0Area | null {
  const own = checkFigures(game);
  if (!reported.length && !own.metrics.length && !own.damage) return null;
  const read = new Set(own.metrics.filter((m) => m.kind === 'check').map((m) => m.label.toLowerCase()));
  const measures = reported.filter((m) => m.kind !== 'stack' && !(typeof m.value === 'string' && VERDICT.test(m.value) && read.has(m.label.toLowerCase())));
  const known = measures.length + own.metrics.length > 0;
  const source = [reported.length ? 'status snapshot production.metrics' : '', own.metrics.length || own.damage ? 'the check results in the game\u2019s evidence folder' : ''].filter(Boolean).join(' + ');
  return {
    id: 'tech', group: 'core', label: 'Tech', state: known ? 'measured' : 'partial',
    metrics: [...measures.map((m) => compact({ label: m.label, value: valueOf(m.value), unit: m.unit, target: m.target, better: m.better, kind: m.kind, note: trunc(m.note, 4000) })), ...own.metrics],
    ...(reported.length ? { stack: reported.filter((m) => m.kind === 'stack').map((m) => ({ label: m.label, value: String(m.value).slice(0, 600) })) } : {}),
    ...(own.damage ? { note: own.damage, damage: own.damage } : known ? {} : { note: 'only the stack is recorded; nothing measures performance yet' }),
    source,
  };
}
