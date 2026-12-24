/** What is wrong with a page of Poof, read the same way by `walk.mjs` (every page) and `scripts/look.mjs` (one). */
import { createRequire } from 'node:module';

/** The accessibility checker comes with the lint rules of Next; without it a caller says that nothing measured it. */
const AXE = (() => { try { return createRequire(import.meta.url).resolve('axe-core/axe.min.js'); } catch { return null; } })();

/** Stops every request that is not a read before it leaves the browser; `onStop` hears of each. */
export const onlyReads = (context, onStop = () => {}) => context.route('**/*', (r) => {
  if (['GET', 'HEAD'].includes(r.request().method())) return r.continue();
  onStop(`${r.request().method()} ${new URL(r.request().url()).pathname}`);
  return r.abort();
});

/** Resolves when the page shows its content and nothing says it is loading; false when it still loads after 30 s. */
export async function settled(page) {
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
  return page.waitForFunction(() => document.querySelector('h1, h2, [data-testid]') && !document.querySelector('[aria-busy="true"]'), null, { timeout: 30_000 }).then(() => true, () => false);
}

/** `wider`: px of text wider than the screen; `faults`: accessibility faults, one line each. */
export async function faultsOf(page) {
  if (AXE) await page.addScriptTag({ path: AXE }).catch(() => {});
  return page.evaluate(async () => ({
    wider: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    faults: (await globalThis.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map((v) => `${v.id} at ${v.nodes[0].target}`),
  })).catch((e) => ({ wider: 0, faults: [`not measured: ${e.message.split('\n')[0]}`] }));
}

/** The address of a place of a game as the page writes it: `hall`, `weapons`, `weapons/pipeline:weapons.weapons-3`; '' is the plan. */
export const placeUrl = (game, place) => `/?g=${encodeURIComponent(game)}${place ? `&at=${encodeURIComponent(place).replace(/%2F/g, '/').replace(/%3A/g, ':')}` : ''}`;
