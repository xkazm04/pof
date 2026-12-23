/**
 * What the wheel SAYS about a node — to a screen reader through the live region, and to a pointer
 * through the tooltip. Pure strings from the model, no DOM.
 *
 * Rule 8 of the brief: a screen reader gets the graph, not the geometry. Nothing announced here
 * mentions an angle, a ring or a pixel. It names the node, where it sits in the story, what is
 * inside it, what it connects to, whether its reach was measured — and, if the audit flagged it,
 * why.
 */

import type { ChoiceClass, OrreryModel, OrreryNode, NodeIx } from '@/lib/story/orrery';
import { cellSource, cellStatus, worseStatus } from '@/lib/story/orrery/status';
import type { EvidenceStatus } from '@/lib/story/evidence';
import { lensModeOf, lensValue } from '@/components/story/orrery/render/lod';
import { lensStatus } from '@/components/story/orrery/render/statusMark';

/** How each choice class reads out loud. The port's own class names, not the prototype's. */
const CHOICE_SPOKEN: Record<ChoiceClass, string> = {
  'ending-shaping': 'a choice that shapes which ending you reach',
  consequential: 'a choice something later reads',
  routing: 'a choice of route only',
  decoration: 'a choice that writes nothing anything reads',
  false: 'a FALSE choice: every option does the same thing',
  single: 'an unwired choice',
};

/** The same, compressed for a tooltip. */
const CHOICE_SHORT: Record<ChoiceClass, string> = {
  'ending-shaping': 'ending-shaping choice',
  consequential: 'consequential choice',
  routing: 'routing choice',
  decoration: 'decorative choice',
  false: 'FALSE choice',
  single: 'unwired choice',
};

const plural = (n: number, word: string) => `${n} ${n === 1 || /s$/.test(word) ? word : word + 's'}`;
const count = (n: number) => n.toLocaleString('en-US');

/** The node's own class label from the profile, falling back to its core kind. */
export function classLabel(model: OrreryModel, n: OrreryNode): string {
  const declared = (model.raw.profile.nodeClasses ?? []).find((c) => c.id === n.cls);
  return declared && n.cls !== 'beat' ? declared.label.toLowerCase() : n.kind;
}

/**
 * What the ACTIVE lens says about a node, as words: its figure, where the figure came from, and its
 * evidence status — the same status the wheel draws as a dashed (stale) or dotted (unverified)
 * outline, so a screen reader hears what a sighted user sees. `null` when the lens shows no figure
 * (kind lens, unmeasured node): the caller keeps its own "never measured" sentence for that.
 *
 *   measured:  "reach 40% - sampled, stale"
 *   derived:   "reach 40%, derived from 3 measured descendants - unverified"
 */
export function lensReachPhrase(model: OrreryModel, n: OrreryNode, lens: string | null): string | null {
  const mode = lensModeOf(model, lens);
  if (mode.mode === 'kind') return null;
  const v = lensValue(model, n, mode);
  if (v.state !== 'measured' && v.state !== 'derived') return null;
  const figure = mode.mode === 'diverge' ? `cohort spread ${Math.round(v.value)} points` : `reach ${Math.round(v.value)}%`;
  const status = lensStatus(model, n, mode);
  const source = v.state === 'measured' && mode.mode === 'cohort' ? cellSource(model.status, n.i, mode.cohort) : null;
  const tail = [source, status].filter(Boolean).join(', ');
  const derived = v.state === 'derived' ? `, derived from ${plural(n.reachMeasured, 'measured descendant')}` : '';
  return `${figure}${derived}${tail ? ` - ${tail}` : ''}${model.prov.provisional ? ', provisional' : ''}`;
}

/**
 * Can the reach figures on this surface be trusted for THIS version of the story? The worst status of
 * any figure shown, read off the same channel the wheel's outlines use, or `null` when none is shown.
 */
export function reachTrust(model: OrreryModel): EvidenceStatus | null {
  if (model.cohorts.length === 0) return null;
  let worst: EvidenceStatus | null = null;
  for (const n of model.R) {
    if (!n.reach) continue;
    for (const c of model.cohorts) worst = worseStatus(worst, cellStatus(model.status, n.i, c, 'own'));
    if (worst === 'stale') return worst;
  }
  return worst ?? (model.prov.unverified ? 'unverified' : 'verified');
}

/** {@link reachTrust} in words: the badge, the panel's chip and the legend all read these. */
export const TRUST_WORDS: Record<EvidenceStatus, { short: string; title: string; tone: 'ok' | 'warn' }> = {
  verified: { short: 'measured on this version', title: 'Every run behind these figures played this version of the story', tone: 'ok' },
  stale: { short: 'measured on another version', title: 'Some of the runs behind these figures played another version of the story', tone: 'warn' },
  unverified: { short: 'not tied to a story version', title: 'The runs behind these figures do not say which version of the story they played', tone: 'warn' },
};

/** One sentence per fact, joined — what the live region says when the selection moves. */
export function describeNode(model: OrreryModel, i: NodeIx, lens: string | null = null): string {
  const R = model.R;
  const n = R[i];
  if (!n) return '';
  const parts: string[] = [];
  const cls = classLabel(model, n);
  parts.push(
    n.title + ', ' + cls + (cls !== n.kind && n.kind !== 'container' ? ` (${n.kind})` : ''),
  );

  const parent = n.par >= 0 ? R[n.par] : null;
  if (parent && !parent.virtual) {
    const at = parent.kids.indexOf(i) + 1;
    parts.push(at > 0 ? `${at} of ${parent.kids.length} in ${parent.title}` : `in ${parent.title}`);
  }
  if (n.kids.length > 0) {
    const by = new Map<string, number>();
    for (const k of n.kids) {
      const key = classLabel(model, R[k]);
      by.set(key, (by.get(key) ?? 0) + 1);
    }
    parts.push('contains ' + [...by].map(([k, v]) => plural(v, k)).join(', '));
  }
  if (n.ch) parts.push(CHOICE_SPOKEN[n.ch.cls]);

  const outs = (model.out[i] ?? []).slice(0, 4).map((e) => R[e.to].title);
  const ins = (model.inn[i] ?? []).slice(0, 3).map((e) => R[e.from].title);
  if (outs.length > 0) {
    const more = (model.out[i]?.length ?? 0) - 4;
    parts.push('connects to ' + outs.join(', ') + (more > 0 ? ` and ${more} more` : ''));
  }
  if (ins.length > 0) {
    const more = (model.inn[i]?.length ?? 0) - 3;
    parts.push('reached from ' + ins.join(', ') + (more > 0 ? ' and more' : ''));
  }

  // The honesty rule, spoken: unmeasured is never read out as a figure, and a derived figure says
  // so. `reachMeasured` is the model's own authority for "something below this was measured".
  const phrase = lensReachPhrase(model, n, lens);
  if (phrase) {
    parts.push(phrase);
  } else if (model.cohorts.length > 0) {
    if (n.reach) {
      parts.push(
        'reach measured' +
          (model.prov.unverified ? ', unverified' : '') +
          (model.prov.provisional ? ', provisional' : ''),
      );
    } else if (n.reachMean) {
      parts.push(`reach derived from ${plural(n.reachMeasured, 'measured descendant')}`);
    } else {
      parts.push('no reach row: never measured, which is not zero');
    }
  }
  if (n.flags) parts.push('audit: ' + [...new Set(n.flags)].join(', '));
  return parts.join('. ');
}

/** What the live region says when nothing is selected. */
export function describeWhole(model: OrreryModel, rootIx: NodeIx): string {
  const root = model.R[rootIx];
  const label = root?.virtual ? model.raw.project : root?.title ?? model.raw.project;
  const nodes = model.raw.nodes.length;
  return (
    `${label} loaded: ${count(nodes)} nodes. ` +
    'Press an arrow key to start walking the story, or Tab to the controls.'
  );
}

/** The tooltip's second line: what this thing is, in as few words as stay honest. */
export function describeShort(model: OrreryModel, n: OrreryNode, lens: string | null = null): string {
  let s = n.kind + (n.cls && n.cls !== 'beat' && n.cls !== n.kind ? ' · ' + n.cls : '');
  if (n.kids.length > 0) s += ` · ${count(n.w - 1)} inside`;
  if (n.ch) s += ' · ' + CHOICE_SHORT[n.ch.cls];
  if (n.flags) s += ' · flagged';
  const phrase = lensReachPhrase(model, n, lens);
  if (phrase) s += ' · ' + phrase;
  return s;
}

/** The hub's tooltip: where you are, and what clicking the centre does. */
export function describeHub(model: OrreryModel, focus: NodeIx, rootIx: NodeIx): string {
  return focus === rootIx ? 'centre: the whole story' : 'centre: click to go up one level';
}

/**
 * The stage's own `aria-label`. States the controls, because the canvas cannot show them, and the
 * size of the whole story, because the wheel folds what is too small to draw.
 */
export const stageLabel = (model: OrreryModel): string =>
  `Story wheel, ${count(model.raw.nodes.length)} nodes. ` +
  'Arrow keys move between nodes, Enter opens the one you are on, ' +
  'Escape goes up a level, plus and minus zoom, zero fits the whole story.';
