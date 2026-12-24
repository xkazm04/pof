/**
 * An `input-schemes` row: every action with the physical control it sits on, per layer (play, dialogue, menu,
 * cinematic), and the clashes. Control ids are the source's own (`Gamepad_FaceButton_Bottom`, `KeyW`), so the drawn
 * pad and keyboard place each binding where the source puts it.
 */
import type { GraphBinding, GraphControls } from '@/lib/floor/model/l2/graph';
import type { StoredRecord } from '@/lib/records/types';
import { arr, catalogEntities, obj, str } from '../catalog';
import { stepReader, type Built, type StepData } from './built';
import { capital, firstClause, listWords, plural, wordsOf } from './words';

const KEY_NAME: Readonly<Record<string, string>> = {
  Escape: 'Esc', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', AltLeft: 'Left Alt', Space: 'Space', Tab: 'Tab', Enter: 'Enter',
  MouseLeft: 'Left mouse button', MouseRight: 'Right mouse button', MouseMiddle: 'Wheel press', MouseWheelAxis: 'Mouse wheel', MouseXY: 'Mouse movement',
  ArrowUp: '\u2191', ArrowDown: '\u2193', ArrowLeft: '\u2190', ArrowRight: '\u2192',
};
export const keyName = (code: string): string => KEY_NAME[code] ?? code.replace(/^(Key|Digit)/, '');

/** Player-facing action names, from any scheme of the catalog that has its text written. */
function actionNames(catalogId: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of catalogEntities(catalogId)) {
    const step = stepReader(catalogId, e);
    const text = new Map(arr(step('Localization')?.keys).flatMap((k) => { const m = /^(\S+) \| en-US "([^"]+)"/.exec(str(k) ?? ''); return m ? [[m[1], m[2]] as const] : []; }));
    if (!text.size) continue;
    for (const r of Object.values(obj(step('Action Mapping')?.mapping) ?? {}).map(obj)) {
      const action = str(r?.action); const name = text.get(str(r?.labelKey) ?? '');
      if (action && name && !out.has(action)) out.set(action, name.replace('{slot}', /(\d)$/.exec(action)?.[1] ?? '').trim());
    }
  }
  return out;
}

const CODE = /^[A-Z][A-Za-z0-9]+$/;
const keyParts = (t: string | undefined): string[] => (t ?? '').split('/').map((x) => x.trim()).filter(Boolean);

/** The rows whose action has a key the page cannot read, or none at all, each as "Jump (written “spacebar ”)". */
export function unreadKeys(step: StepData, names: ReadonlyMap<string, string>): string[] {
  const contexts = Object.entries(obj(step('Context Stack')?.contexts) ?? {}).flatMap(([k, v]) => { const maps = obj(v)?.maps; return k !== 'gameplay' && Array.isArray(maps) ? maps : []; });
  const rows = [...Object.values(obj(step('Action Mapping')?.mapping) ?? {}), ...contexts].map(obj);
  return [...new Set(rows.flatMap((r) => {
    const action = str(r?.action);
    if (!r || !action || /Gamepad_\w+/.test(str(r.key) ?? '')) return [];
    const written = [...keyParts(str(r.primaryBind) ?? str(r.key)), ...keyParts(str(r.altBind))];
    const bad = written.filter((x) => !CODE.test(x));
    if (written.length && !bad.length) return [];
    const name = names.get(action) ?? capital(wordsOf(action));
    return [bad.length ? `${name} (written \u201C${bad.join(', ')}\u201D)` : `${name} (no key written)`];
  }))];
}

function binding(r: Record<string, unknown>, names: ReadonlyMap<string, string>): GraphBinding[] {
  const action = str(r.action);
  if (!action) return [];
  const base = { action, name: names.get(action) ?? capital(wordsOf(action)), ...(r.remappable === false ? { fixed: true } : {}), ...(str(r.note) ?? str(r.rationale) ? { note: capital(firstClause((str(r.note) ?? str(r.rationale)) as string)) } : {}) };
  const pad = /Gamepad_(\w+)/.exec(str(r.key) ?? '');
  if (pad) return [{ ...base, controls: [pad[1]], shown: str(r.bind) ?? /\(([^)]+)\)/.exec(str(r.key) ?? '')?.[1] ?? capital(wordsOf(pad[1])) }];
  const codes = (t: string | undefined) => keyParts(t).filter((x) => CODE.test(x));
  const main = codes(str(r.primaryBind) ?? str(r.key));
  const alt = codes(str(r.altBind));
  return [
    ...(main.length ? [{ ...base, controls: main, shown: main.map(keyName).join(' ') }] : []),
    ...(alt.length ? [{ ...base, controls: alt, shown: alt.map(keyName).join(' '), alt: true }] : []),
  ];
}

const LAYER: Readonly<Record<string, { name: string; about: string }>> = {
  gameplay: { name: 'Playing', about: 'While the player controls the character.' },
  dialogue: { name: 'Talking', about: 'While a conversation is open. The play buttons are off.' },
  menu: { name: 'In a menu', about: 'While a menu is open. The play buttons are off.' },
  cinematic: { name: 'Cutscene', about: 'While a cutscene plays.' },
};

export function controlsOf(step: StepData, names: ReadonlyMap<string, string>): GraphControls | undefined {
  const mapping = obj(step('Action Mapping')?.mapping);
  const play = Object.values(mapping ?? {}).map(obj).flatMap((r) => (r ? binding(r, names) : []));
  if (!play.length) return undefined;
  const layers: GraphControls['layers'] = [{ key: 'gameplay', ...LAYER.gameplay, bindings: play }];
  for (const [key, v] of Object.entries(obj(step('Context Stack')?.contexts) ?? {})) {
    const maps = obj(v)?.maps;
    if (key === 'gameplay' || !Array.isArray(maps)) continue;
    layers.push({ key, ...(LAYER[key] ?? { name: capital(wordsOf(key)) }), bindings: maps.flatMap((m) => { const r = obj(m); return r ? binding(r, names) : []; }) });
  }
  const conflicts: GraphControls['conflicts'] = layers.flatMap((l) => {
    const by = new Map<string, Set<string>>();
    for (const b of l.bindings) for (const c of b.controls) by.set(c, (by.get(c) ?? new Set()).add(b.action));
    return [...by].filter(([, a]) => a.size > 1).map(([control, a]) => {
      const who = [...a].map((id) => l.bindings.find((b) => b.action === id)?.name ?? id);
      const shown = l.bindings.find((b) => b.controls.includes(control))?.shown ?? control;
      return { layer: l.key, control, actions: who, text: `${shown} does ${listWords(who)} at the same time.` };
    });
  });
  const open = arr(mapping?.unboundControls).map(str).filter((t): t is string => !!t).map((t) => {
    const pad = /^Gamepad_\w+ \u2014 (.+)$/.exec(t);
    return pad ? `${capital(firstClause(pad[1], 160))}. No action uses it.` : t;
  });
  return { device: layers.some((l) => l.bindings.some((b) => /^(FaceButton|DPad|LeftShoulder)/.test(b.controls[0] ?? ''))) ? 'gamepad' : 'keyboard', layers, conflicts, ...(open.length ? { open } : {}) };
}

function controlChecks(c: GraphControls): Built['checks'] {
  const out: Built['checks'] = [];
  const n = new Set(c.layers.flatMap((l) => l.bindings.map((b) => b.action))).size;
  out.push(c.conflicts.length
    ? { key: 'clash', tone: 'warn', title: 'Buttons that clash', text: c.conflicts.map((x) => x.text).join(' '), nodes: c.conflicts.map((x) => x.control) }
    : { key: 'clash', tone: 'good', title: 'No clashes', text: `${plural(n, 'action', 'actions')}, and no button does two things at once.`, nodes: [] });
  const play = c.layers[0].bindings;
  const twice = [...new Set(play.map((b) => b.action))].map((a) => play.filter((b) => b.action === a)).filter((b) => b.length > 1);
  if (twice.length) out.push({ key: 'twice', tone: 'note', title: 'More than one way', text: twice.map((b) => `${b[0].name} works on ${listWords(b.map((x) => x.shown))}.`).join(' '), nodes: twice.flatMap((b) => b.flatMap((x) => x.controls)) });
  const reuse = c.layers.slice(1).flatMap((l) => l.bindings.flatMap((b) => {
    const p = play.find((x) => x.controls.some((k) => b.controls.includes(k)));
    return p && p.action !== b.action ? [{ text: `${p.shown} is ${p.name} in play and ${b.name} ${l.key === 'cinematic' ? 'in a cutscene' : l.key === 'menu' ? 'in a menu' : 'in a conversation'}`, control: b.controls[0] }] : [];
  }));
  if (reuse.length) out.push({ key: 'reuse', tone: 'note', title: 'Same button, other moment', text: `${reuse.map((x) => x.text).join('; ')}. Never at the same time, so it is not a clash.`, nodes: reuse.map((x) => x.control) });
  // Fixed everywhere it appears: an action that is only fixed inside a menu can still be moved in play.
  const all = c.layers.flatMap((l) => l.bindings);
  const fixed = [...new Set(all.filter((b) => all.every((x) => x.action !== b.action || x.fixed)).map((b) => b.name))];
  if (fixed.length) out.push({ key: 'fixed', tone: 'note', title: 'Cannot be changed', text: `The player cannot move ${listWords(fixed)} to another button.`, nodes: [] });
  return out;
}

export function buildControls(entity: StoredRecord, step: StepData): Built {
  const names = actionNames(entity.catalogId);
  const controls = controlsOf(step, names), unread = unreadKeys(step, names);
  const lost: Built['checks'] = unread.length
    ? [{ key: 'unread', tone: 'warn', title: 'Keys that can not be read', text: `${plural(unread.length, 'action is', 'actions are')} missing a key this page can read: ${listWords(unread, 12)}.`, nodes: [] }]
    : [];
  if (!controls) return { form: 'controls', checks: lost.length ? lost : [{ key: 'none', tone: 'note', title: 'No buttons assigned', text: 'Nobody has written which control does what.', nodes: [] }] };
  const gaps = arr(obj(obj(step('Action Mapping')?.mapping)?.realizationGaps)?.open).map(str).filter((t): t is string => !!t).map(capital);
  return { form: 'controls', controls, checks: [...lost, ...controlChecks(controls)], ...(gaps.length ? { limits: gaps } : {}) };
}
