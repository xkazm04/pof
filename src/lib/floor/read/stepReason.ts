/**
 * Why a production step stands where it does, in plain words: the one place every record page takes a step's reason
 * from (characters, weapons, abilities, spells, items, rules tables, encounters, pipelines). Pure. The check's own
 * words are written for the tool that wrote them ("UNGRADED: content invariant ..."); they stay on the step as `raw`
 * and are read under Sources. A reason nobody has worded here falls back to the step's status, never to the raw text.
 */
import { stepPurpose } from './stepPurpose';

/** Field names of the checks that do not read as words by themselves. */
const FIELD: Readonly<Record<string, string>> = {
  ilvl: 'item level', implicit: 'built-in bonus', statTarget: 'which stat it changes', baseDPS: 'base damage per second', critChancePct: 'critical chance', critMulti: 'critical multiplier',
  tree: 'behavior tree', aggroRange: 'the distance at which it attacks', leash: 'how far it gives chase', attackSelection: 'how it picks an attack', onHitIgnite: 'whether a hit sets fire',
  bed: 'the background layer', oneShots: 'single sounds', gridSpec: 'the beat grid', loopAuthoring: 'how the loop was cut', bases: 'items that can drop',
};
const field = (f: string): string => FIELD[f] ?? f.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
const listOf = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const fields = (raw: string): string => listOf(raw.split(',').map((x) => x.trim()).filter((x) => /^\w+$/.test(x)).map(field));

const RULES: readonly (readonly [RegExp, string | ((m: RegExpMatchArray) => string)])[] = [
  [/^SOURCED:(?: seeded from ([^(;]+?) \()?/, (m) => `Copied from the ${m[1] ?? 'Diablo I'} reference; not made for this game.`],
  [/^UNGRADED:/, 'Written. It cannot be graded yet: nobody has set the limits that apply to it.'],
  [/non-decreasing/, 'The rule check refused it: the top value does not rise from tier to tier.'],
  [/^field "\w+": (\w+ has no unit.*?)(?: \u2014|$)/, (m) => `Written, but these values name no unit: ${fields([...m[1].matchAll(/(\w+) has no unit/g)].map((x) => x[1]).join(','))}.`],
  [/missing: ([\w, ]+?) \(declared gap:.*not in the reference/, (m) => `Copied from a reference that does not state ${fields(m[1])}.`],
  [/not in the reference/, 'Copied from a reference that leaves some of the needed fields out.'],
  [/not found in UE Source/, 'The design is written. The engine code it names does not exist yet.'],
  [/not found in (?:seed_|author_)/, 'The design is written. Its row is not yet in the data the game loads.'],
  [/^(\d+) UE declaration\(s\) not realized/, (m) => `The design is written. ${m[1]} planned engine ${m[1] === '1' ? 'asset is' : 'assets are'} not in the project yet.`],
  [/no packageable file outputs/, 'The design is written. No finished file exists to put into the engine project.'],
  [/no test matched/, 'The checks are written down. The engine test that would run them is not built yet.'],
  [/report: \d+ passed/, 'Its test passed in the running engine.'],
  [/swatch preview/, 'Only a colour swatch stands in for it; no picture or model was generated.'],
  [/no generation history/, 'A picture is marked as chosen, but there is no record of it being generated.'],
  [/^candidate \d+/, 'A picture was generated and chosen.'],
  [/^unresolved:/, 'Written. It names another record that does not exist yet.'],
  [/links? resolve|no links declared/, 'Passed: every link to another record is good.'],
  [/power target:.*?=(-?[\d.]+) is outside .*?\(allowed (-?[\d.]+)\D+?([\d.]+)\)/, (m) => `Too ${Number(m[1]) < Number(m[2]) ? 'weak' : 'strong'} for its tier: it deals ${m[1]} damage per second, and ${m[2]} to ${m[3]} is allowed.`],
  [/has 0 item/, 'The list the check counts is still empty.'],
  [/missing(?: numeric field\(s\))?: (\w+(?:, \w+)*)/, (m) => `Written, but still open: ${fields(m[1])}.`],
];

const BY_STATUS: Readonly<Record<string, string>> = {
  pass: 'Passed its automatic check.', deferred: 'Written. It waits for a check in the engine.',
  pending: 'Written. Its automatic check has not passed yet.', fail: 'Failed its automatic check.',
};

/** The reason a step stands where it does, in one or two plain sentences (`status` undefined: nobody has started it). */
export function stepReason(step: string, status: string | undefined, raw: string | null | undefined, catalogId?: string): string {
  if (!status) {
    const what = stepPurpose(step, catalogId);
    return what ? `Not started. This step decides ${what}.` : 'Not started.';
  }
  for (const [re, say] of RULES) {
    const m = raw?.match(re);
    if (m) return typeof say === 'string' ? say : say(m);
  }
  return BY_STATUS[status] ?? 'Written.';
}
