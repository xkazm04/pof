/** A name an import may take: one rule for the plan and for the import it describes. */
const IMPORT_ASSET_NAME = /^[A-Za-z0-9_-]{1,64}$/;

/** The trimmed asset name, or null when it is missing or not one the importer may write. */
export function importAssetName(value: unknown): string | null {
  const name = typeof value === 'string' ? value.trim() : '';
  return IMPORT_ASSET_NAME.test(name) ? name : null;
}

export const IMPORT_ASSET_NAME_ERROR =
  'assetName is required (letters, digits, _ and -, at most 64 characters): an unnamed import lands on the shared /Game/Generated/TripoSRMesh and replaces the last one';
