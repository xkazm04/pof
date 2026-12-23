/**
 * The catalogs a game's records are kept in: name, section, place on the Floor Plan and the ordered production steps.
 * The list is data (`catalogs.json`): it is the vocabulary an agent's records use, and nothing in it is code.
 * A step's `field` names the main field of its stored content.
 */
import catalogs from './catalogs.json';

export interface CatalogStep { label: string; field?: string }

export interface CatalogDecl {
  id: string;
  label: string;
  section: string;
  description: string;
  /** Where the Floor Plan draws it: the group, and the name of its room. */
  area?: { group: string; label: string; note?: string };
  /** A catalog without a room of its own: the room that counts it. */
  partOf?: string;
  steps: readonly CatalogStep[];
}

/** Every declared catalog, in the order the plan draws them. */
export const DECLARED_CATALOGS: readonly CatalogDecl[] = catalogs;

const BY_ID: ReadonlyMap<string, CatalogDecl> = new Map(DECLARED_CATALOGS.map((c) => [c.id, c]));

export const catalogDecl = (catalogId: string): CatalogDecl | undefined => BY_ID.get(catalogId);

/** The name of a catalog's room; one that nobody declared reads as its id in words. */
export function catalogLabel(catalogId: string): string {
  const c = catalogDecl(catalogId);
  return c?.area?.label ?? c?.label ?? catalogId.replace(/-/g, ' ').replace(/^\w/, (m) => m.toUpperCase());
}

/** The step labels of a declared catalog, in production order. */
export const stepLabels = (catalogId: string): string[] => catalogDecl(catalogId)?.steps.map((s) => s.label) ?? [];
