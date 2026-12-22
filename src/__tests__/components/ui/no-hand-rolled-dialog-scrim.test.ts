/**
 * Guard: no component outside `src/components/ui/` may hand-roll a modal scrim.
 *
 * A "scrim" here is the shape every hand-rolled dialog in this repo used:
 * a `fixed inset-0` layer at `z-50` (or higher) painted with a black wash —
 * either the `bg-black/NN` utility or an inline `rgba(0,0,0,…)` background.
 * `TemplatePicker` used the inline form, so a class-only rule would have missed
 * it; both spellings are matched.
 *
 * Such a file must ALSO contain `role="dialog"`. The shared `ui/Modal` shell
 * supplies it together with aria-modal, an Escape handler, a Tab focus trap and
 * focus restore — the six guarantees a bespoke backdrop silently drops.
 *
 * The rule is file-scoped on purpose: it is a cheap smell test, not a parser.
 * A file that legitimately owns dialog semantics passes on its own merits, so
 * the allowlist below is short and every entry states WHY.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const COMPONENTS_ROOT = join(process.cwd(), 'src', 'components');

/**
 * Files allowed to paint a full-screen black scrim without `role="dialog"`.
 * An unexplained entry is how a guard rots into decoration — each one names the
 * reason, and the reason is asserted to still hold.
 */
const ALLOWLIST: Record<string, string> = {
  // Empty since the legacy shell (its only entry, a command palette) was deleted 2026-12-22.
};

/** The evidence each allowlist entry rests on, re-checked so it cannot go stale. */
const ALLOWLIST_EVIDENCE: Record<string, RegExp[]> = {};

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

/** Files with a full-screen, high-z, black-washed layer. */
function findScrims(): { rel: string; hasDialogRole: boolean }[] {
  return walk(COMPONENTS_ROOT)
    .map((full) => ({ full, src: readFileSync(full, 'utf8') }))
    .filter(({ src }) =>
      /fixed inset-0/.test(src) &&
      /z-50|z-\[\s*\d{2,}\s*\]/.test(src) &&
      /bg-black\/|rgba\(\s*0\s*,\s*0\s*,\s*0\s*,/.test(src),
    )
    .map(({ full, src }) => ({
      rel: relative(COMPONENTS_ROOT, full).split(sep).join('/'),
      hasDialogRole: /role="dialog"/.test(src),
    }));
}

describe('no hand-rolled dialog scrims outside src/components/ui/', () => {
  it('every full-screen black scrim outside ui/ also declares role="dialog"', () => {
    const offenders = findScrims()
      .filter((f) => !f.rel.startsWith('ui/'))
      .filter((f) => !f.hasDialogRole)
      .filter((f) => !(f.rel in ALLOWLIST))
      .map((f) => f.rel);

    expect(offenders).toEqual([]);
  });

  it('the allowlist is not stale: every entry still exists and still earns its reason', () => {
    const scrims = new Set(findScrims().map((f) => f.rel));

    for (const [rel, reason] of Object.entries(ALLOWLIST)) {
      expect(reason.length, `${rel} needs a stated reason`).toBeGreaterThan(20);
      // Still a scrim — an entry for a file that no longer matches is dead weight
      // that would silently cover a future regression at the same path.
      expect(scrims.has(rel), `allowlisted file no longer matches the scrim shape: ${rel}`).toBe(true);

      const src = readFileSync(join(COMPONENTS_ROOT, ...rel.split('/')), 'utf8');
      for (const evidence of ALLOWLIST_EVIDENCE[rel] ?? []) {
        expect(evidence.test(src), `${rel} no longer satisfies ${evidence}`).toBe(true);
      }
    }
  });

});

describe('inline-spelled scrims (position: fixed + inset: 0) keep the dialog promise', () => {
  // The class-based rule above is blind to `style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,..)' }}`.
  // A slide-over that spells its scrim inline and declares aria-modal must carry Escape and Tab handling itself.
  it('every inline black scrim outside ui/ sits in a file that handles Escape and Tab', () => {
    const offenders = walk(COMPONENTS_ROOT)
      .map((full) => ({ full, src: readFileSync(full, 'utf8') }))
      .filter(({ src }) =>
        /position:\s*'fixed'/.test(src) && /inset:\s*0/.test(src) && /rgba\(\s*0\s*,\s*0\s*,\s*0\s*,/.test(src),
      )
      .map(({ full, src }) => ({ rel: relative(COMPONENTS_ROOT, full).split(sep).join('/'), src }))
      .filter(({ rel }) => !rel.startsWith('ui/'))
      .filter(({ src }) => !(/'Escape'|"Escape"/.test(src) && /'Tab'|"Tab"/.test(src)))
      .map(({ rel }) => rel);

    expect(offenders).toEqual([]);
  });
});
