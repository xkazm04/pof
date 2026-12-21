/**
 * The words a graph source writes for an engine, as words a person reads. Mechanical only: a rule is reworded, never
 * reinterpreted, and the source text always travels beside it (`condition`), so a reader can check the wording.
 */
const FIXED: Readonly<Record<string, string>> = { hud: 'HUD', ui: 'UI', npc: 'NPC', los: 'line of sight', hp: 'HP', id: 'ID' };

/** `DistanceToTarget`, `char_stats_overlay`, `IA_OpenInventory` as lower-case words. */
export function wordsOf(id: string): string {
  return id
    .replace(/^(IA|GA|GE|WBP|AM|BS|NS|SC|b)_/, '')
    .replace(/_+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z])(\d)/gi, '$1 $2')
    .trim().split(/\s+/)
    .map((w) => FIXED[w.toLowerCase()] ?? w.toLowerCase())
    .join(' ');
}

export const capital = (t: string): string => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/** A name: `EMBER_PACT_UNLOCKED` and `DEFY` become "Ember pact unlocked", "Defy"; an ordinary title is kept. */
export function nameOf(t: string): string {
  const s = t.trim();
  return /^[A-Z0-9_ ]+$/.test(s) && /[A-Z]{2}/.test(s) && !FIXED[s.toLowerCase()] ? capital(s.replace(/_/g, ' ').toLowerCase()) : s;
}

const OPS: Readonly<Record<string, string>> = { '<=': '\u2264', '>=': '\u2265', '<': '<', '>': '>', '==': 'is', '!=': 'is not' };

function negated(name: string): string {
  const w = wordsOf(name).split(' ');
  return w.length > 1 ? [...w.slice(0, -1), 'not', w[w.length - 1]].join(' ') : `not ${w[0]}`;
}

function clause(raw: string): string {
  const t = raw.trim().replace(/^\((.*)\)$/, '$1');
  const m = /^([A-Za-z_][\w.]*)\s*(<=|>=|==|!=|<|>)\s*(\S+)(.*)$/.exec(t);
  if (!m) return /^[A-Z]\w*[a-z][A-Z]\w*$/.test(t) ? wordsOf(t) : t;
  const [, name, op, value, rest] = m;
  const tail = rest.trim() ? ` ${rest.trim()}` : '';
  if (value === 'null') return `${op === '==' ? 'no' : 'has a'} ${wordsOf(name.replace(/Actor$/, ''))}${tail}`;
  if (value === 'true' || value === 'false') return `${(value === 'true') === (op === '==') ? wordsOf(name) : negated(name)}${tail}`;
  if (/Pct$/.test(name) && Number(value) <= 1) return `${wordsOf(name.replace(/Pct$/, ''))} ${OPS[op]} ${Math.round(Number(value) * 100)}%${tail}`;
  return `${wordsOf(name)} ${OPS[op]} ${value}${tail}`;
}

/** `guard: HealthPct < 0.25 AND FleeUsed == false - why` as "Health < 25% and flee not used". */
export function plainRule(raw: string): string {
  const head = raw.replace(/^(guard|condition):\s*/i, '').split(' \u2014 ')[0];
  const parts = head.split(/(\s+AND\s+|\s+OR\s+|\(|\))/);
  const out = parts.map((p) => {
    if (/^\s+(AND|OR)\s+$/.test(p)) return ` ${p.trim().toLowerCase()} `;
    if (p === '(' || p === ')' || !p.trim()) return p;
    // A bracket that only carries a figure ("800 cm") is not a clause.
    return /[<>=]/.test(p) ? `${/^\s/.test(p) ? ' ' : ''}${clause(p)}${/\s$/.test(p) ? ' ' : ''}` : p;
  }).join('');
  return capital(out.replace(/\s+/g, ' ').trim());
}

/** A control or menu trigger as its button or its event: engine names, brackets of implementation and arrows dropped. */
export function plainTrigger(raw: string): string {
  let t = raw.replace(/\bIA_(\w+)/g, (_, w: string) => wordsOf(w));
  t = t.replace(/\s*\u2192\s*.*$/, '').replace(/\s*\([^)]*\b(or|IA_|row)\b[^)]*\)/g, '').replace(/\s*\([^)]*\)$/, (m) => (/[a-z][A-Z]|::/.test(m) ? '' : m));
  const [head, ...rest] = t.split(' \u2014 ');
  const tail = rest.join(' \u2014 ');
  if (tail && !/[a-z][A-Z]|\(|::/.test(tail)) t = `${head}: ${tail}`;
  else t = head;
  return capital(t.trim());
}

/** An engine name as a page title: `AM_Heavy_Overhead` -> "Heavy overhead". Other names are kept. */
export function clipName(name: string): string {
  if (!/^AM_/.test(name)) return name;
  const side: Readonly<Record<string, string>> = { l: 'left', r: 'right', fwd: 'forward' };
  return capital(wordsOf(name).replace(/ (l|r|fwd)$/, (_, s: string) => ` ${side[s]}`).replace(/^i frame/, 'i-frame'));
}

/** The first clause of a long engineering sentence, for a line that must stay short. */
export function firstClause(t: string, max = 220): string {
  const cut = t.split(/(?<=[^\d.])[.;](?:\s|$)| \u2014 /)[0].trim();
  return cut.length > max ? `${cut.slice(0, max).replace(/\s+\S*$/, '')}\u2026` : cut;
}

/** `IDLE - holds post` as its name and its line. */
export function titleAndBody(label: string): { title: string; body?: string } {
  const [head, ...rest] = label.replace(/\s*\[(root|terminal)\]/gi, '').split(' \u2014 ');
  const body = rest.join(' \u2014 ').trim();
  return { title: nameOf(head.replace(/^\[(.*)\]$/, '$1')) || label, ...(body ? { body: capital(body) } : {}) };
}

export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export function listWords(names: readonly string[], max = 4): string {
  const shown = names.slice(0, max);
  const more = names.length - shown.length;
  if (more > 0) return `${shown.join(', ')} and ${more} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0] ?? '';
}
