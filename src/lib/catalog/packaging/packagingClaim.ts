/**
 * What a packaging step CLAIMS (`ueAssets`): the `/Game/...` paths its drain looks up on disk.
 *
 * A pipeline's UE Packaging body writes a readable manifest (`WBP_Wallet`, `DT_Currencies :: Gold`,
 * `UARPGWalletComponent`) and used to claim every line of it under the pipeline's own folder. Measured
 * 2026-12-23 over the 24 catalogs that did: 33 names claimed in a folder the step that makes them does not
 * write to, 29 data-table ROWS claimed as files and 6 C++ classes claimed as assets. None of those can ever
 * be found, so a complete package stayed deferred. Items had the rule already (`itemAssetPaths.ts`: claim
 * only what a sibling declares, a row is never a file); this applies it to every pipeline at registration.
 *
 * Pure: names and paths only, no disk.
 */

/** A step is a packaging step via the explicit StepSpec flag, or the canonical
 *  "UE Packaging" label every catalog pipeline ends with (no 30-file rollout needed). */
export function isPackagingStep(spec: { packaging?: boolean; label: string }): boolean {
  return spec.packaging === true || spec.label === 'UE Packaging';
}

const ROW_SEPARATOR = ' :: ';
/** PoF's own C++ classes (`UARPGWalletComponent`, `AARPGHUD`, `FARPGCurrencyDef`): source, not content. */
const CPP_CLASS = /^[UAF]ARPG[A-Za-z0-9]*$/;
/** A line with no path is a class when it has Unreal's class prefix and no asset prefix (`ASpawnVolume`, not `MI_Bark`). */
const BARE_CLASS = /^[UAF][A-Z][A-Za-z0-9]*$/;

/** `/Game/X/DT_A :: Row` is a row INSIDE the table asset `/Game/X/DT_A`; a trailing `(note)` or `× 4` is for the reader. */
const fileOf = (path: string): string => path.split(ROW_SEPARATOR)[0].replace(/\s+[(×].*$/, '').trim();
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/**
 * `claim` with each name at the path a sibling step declares for it (the first declarer wins), rows reduced to
 * their table, C++ classes left out, and duplicates removed. A name no sibling declares keeps its own path.
 */
export function groundPackagingClaim(claim: readonly string[], declared: readonly string[]): string[] {
  const at = new Map<string, string>();
  for (const path of declared.map(fileOf)) {
    if (path.startsWith('/Game/') && !at.has(nameOf(path))) at.set(nameOf(path), path);
  }
  const out = new Set<string>();
  for (const path of claim.map(fileOf)) {
    const name = nameOf(path);
    if ((path.startsWith('/Game/') ? CPP_CLASS : BARE_CLASS).test(name)) continue;
    out.add(at.get(name) ?? path);
  }
  return [...out];
}
