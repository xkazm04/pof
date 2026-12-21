/**
 * An enemy's production checks from the game's register, as Done, Partial, Missing or Unknown with the reason in plain
 * words. The one function that says how far an enemy is: its page, its room row and anything else that counts it use
 * `enemyCoverage`. Pure: the register goes in as it was read, nothing is fetched here.
 *
 * The register knows pass, waived and fail. A waived check is Partial (accepted without a pass). A failed one is
 * Missing only when the register says that nothing exists; work that exists but has not passed is Partial, and a check
 * nobody has judged is Unknown.
 */
import { compact } from '../derive';
import { arr, obj, str } from './catalog';
import type { Raw } from './enemyTables';
import { wordsOf } from './enemyWords';

export type EnemyCheckState = 'done' | 'partial' | 'missing' | 'unknown';
export interface EnemyCheck { id: string; title: string; state: EnemyCheckState; reason?: string }
export interface EnemyCoverage {
  state: EnemyCheckState;
  done: number;
  total: number;
  /** In the register's order. */
  checks: EnemyCheck[];
  /** The first check still to do. A waived check is settled, so it is never the next one. */
  next?: EnemyCheck;
  /** The art name and standing the register gives the enemy. */
  art?: string;
  status?: string;
}

/** The register's stages in plain words; a stage this list does not know keeps the register's own title. */
const TITLE: Readonly<Record<string, string>> = {
  data: 'Its numbers are set', behaviour: 'Moves in a way of its own', sheets: 'All its moves are drawn', facings: 'Drawn from every side',
  hit_react: 'Reacts to every weapon', deaths_by_type: 'A death for every damage type', fatality: 'A finishing kill of its own', audio: 'An attack sound of its own',
  silhouette: 'Known by its outline alone', dots: 'Known by its movement alone', tells: 'The warning can be seen', ttk_band: 'The choice of weapon matters',
  react_matrix: 'Every reaction has been scored', feet_scale: 'Feet stay planted, size is right',
};

const CODE = /\w_\w|--\w|`|[/\\]|\.(?:json|gd|md|mjs|py)\b|\b[A-Z][a-z]+[A-Z]\w*|^under \d/;

/** The note's first statement without asides, when it reads as plain words. */
function firstStatement(note: string): string | undefined {
  const t = note.replace(/^n\d+ \w+:\s*/i, '').replace(/\s*\([^)]*\)/g, '').split(/;|(?<=\w)\.\s/)[0].replace(/\.$/, '').trim()
    .replace(/^not in the dots pack$/, 'it was left out of the movement test');
  return t && t.length <= 160 && !CODE.test(t) ? t : undefined;
}
const sentence = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}.`;

function judge(state: string, note: string): Pick<EnemyCheck, 'state' | 'reason'> {
  const said = firstStatement(note);
  if (state === 'pass') return { state: 'done' };
  if (state === 'waived') return { state: 'partial', reason: said ? `Accepted without a pass: ${said}.` : 'Accepted without a pass.' };
  if (state !== 'fail') return { state: 'unknown', reason: 'The register does not say.' };
  if (!note || /^not started/i.test(note)) return { state: 'missing', reason: 'Not started.' };
  if (/^not judged/i.test(note)) return { state: 'unknown', reason: 'Nobody has judged it yet.' };
  if (/^no /i.test(note)) return { state: 'missing', reason: said ? sentence(said) : 'Nothing exists yet.' };
  if (/\bnot scored\b/i.test(note)) return { state: 'partial', reason: 'Captured for every weapon, but nobody has scored it yet.' };
  return { state: 'partial', reason: said ? sentence(said) : 'Started, but it has not passed yet.' };
}

/** How far the enemy `id` is, from `enemy_register.json`; undefined when the register has no such enemy or no checks. */
export function enemyCoverage(register: Raw | undefined, id: string): EnemyCoverage | undefined {
  const kind = arr(register?.kinds).map(obj).find((k) => str(k?.id) === id);
  const stages = obj(kind?.stages);
  if (!kind || !stages) return undefined;
  let next: EnemyCheck | undefined;
  const checks = arr(register?.stages).map(obj).flatMap((s) => {
    const sid = str(s?.id), rec = sid ? obj(stages[sid]) : undefined, state = str(rec?.state);
    if (!sid || !state) return [];
    const check: EnemyCheck = compact({ id: sid, title: TITLE[sid] ?? str(s?.title) ?? wordsOf(sid), ...judge(state, str(rec?.reason) ?? str(rec?.note) ?? '') });
    if (!next && check.state !== 'done' && state !== 'waived') next = check;
    return [check];
  });
  if (!checks.length) return undefined;
  const done = checks.filter((c) => c.state === 'done').length;
  const begun = done > 0 || checks.some((c) => c.state === 'partial');
  return compact({ state: done === checks.length ? 'done' as const : begun ? 'partial' as const : checks.some((c) => c.state === 'missing') ? 'missing' as const : 'unknown' as const, done, total: checks.length, checks, next, art: str(kind.art), status: str(kind.status) });
}
