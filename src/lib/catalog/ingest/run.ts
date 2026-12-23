/**
 * The ingest run: TSV text + a mapping table → PoF entities and the report that says what
 * did not fit.
 *
 * The entity and the audit are built from the SAME `FieldMap`. That is deliberate: a
 * mapper that walks its own list of assignments while a separate list describes the gaps
 * is two sources of truth for one mapping, and they drift the first time somebody adds a
 * field to only one of them. Here a rule is `mapped('data.stats[Level]')` exactly once,
 * and both the value and the coverage number follow from it.
 *
 * Nothing here writes to the database. A dry run is the point — the report is the
 * deliverable, and persisting 700 rows of another studio's balance data is a decision an
 * operator makes explicitly, not a side effect of looking.
 */
import { auditColumns, type ColumnAudit, type FieldMap } from './fieldMap';
import { parseTsv, type MalformedRow, type TsvRefusal, type TsvTable } from './tsv';
import { applyDecode, type DecodedValue, type StringDecodeStep } from './decode';
import type { CatalogEntityBase, CatalogLink, IngestProvenance } from '../types';

/**
 * An entity produced by ingest. `data` is an open bag rather than one of the strict
 * catalog payload types on purpose: a real source cannot fill every required field (see
 * `TARGET_GAPS`), and casting a partial object to `ArchetypeConfig` would put a lie in the
 * type system where nothing could find it. The unfilled fields are REPORTED instead.
 */
export interface IngestedEntity extends CatalogEntityBase {
  data: Record<string, unknown>;
  provenance: IngestProvenance;
}

/**
 * One cell its mapping's decoder (or one row its derivation) can not read. It names the table, the row and the
 * column, because a decoder only knows the value: `integer decoder received "x"` says nothing about where to look.
 */
export class IngestCellError extends Error {
  constructor(file: string, row: string, column: string, cause: unknown) {
    super(`${file}, ${row}, column "${column}": ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = 'IngestCellError';
  }
}

export interface TableIngestResult {
  catalogId: string;
  sourceFile: string;
  entities: IngestedEntity[];
  audit: ColumnAudit;
  malformed: MalformedRow[];
  /**
   * Rows whose key column was blank, so identity fell back to row POSITION. Reported
   * because a positional id is stable only while the upstream file's row order is: it is a
   * working identity, not a good one.
   */
  positionalIds: number;
  /**
   * Keys the key column produced more than once. A duplicate is never merged away — two
   * rows sharing a key are two entities whose identities collide, and silently keeping the
   * last one is how an ingest loses balance data nobody notices is gone.
   */
  duplicateKeys: { key: string; rows: number[] }[];
  /** Present when an enum-backed positional table no longer matches its declared ids. */
  rowIdMismatch?: { expected: number; actual: number };
  refusal?: TsvRefusal;
}

/** Which catalog a `links[role=…]` target belongs to. */
const ROLE_CATALOG: Record<string, string> = {
  loot: 'loot-tables',
  ability: 'spellbook',
  quest: 'quests',
  'unique-drop': 'items',
  'base-item': 'items',
  gossip: 'dialog-trees',
  'quest-log-line': 'dialog-trees',
  base: 'bestiary',
  'talk-line': 'dialog-trees',
};

const LIST_PATH = /^data\.([A-Za-z0-9_]+)\[\]$/;

const STRUCTURED_LIST_PATH = /^data\.([A-Za-z0-9_]+)\[(\d+)\]\.([A-Za-z0-9_]+)$/;
const LABELLED_PATH = /^data\.([A-Za-z0-9_]+)\[(.+)\]$/;
const OBJECT_PATH = /^data\.([A-Za-z0-9_]+)\{([A-Za-z0-9_]+)\}$/;
const LINK_PATH = /^links\[role=(.+)\]$/;

/** Apply one `mapped(...)` destination path to the entity under construction. */
function applyTo(entity: IngestedEntity, path: string, value: DecodedValue): void {
  // A blank cell is "none", not "the empty string" — writing it would manufacture data.
  if (value === '') return;

  if (path === 'id' || path === 'name') { entity[path] = String(value); return; }

  if (path === 'tags') {
    const tag = String(value);
    if (!entity.tags.includes(tag)) entity.tags.push(tag);
    return;
  }

  const structured = STRUCTURED_LIST_PATH.exec(path);
  if (structured) {
    const values = (entity.data[structured[1]] ??= []) as Record<string, DecodedValue>[];
    const index = Number(structured[2]);
    (values[index] ??= {})[structured[3]] = value;
    return;
  }

  const labelled = LABELLED_PATH.exec(path);
  if (labelled) {
    const values = (entity.data[labelled[1]] ??= []) as { label: string; value: DecodedValue }[];
    values.push({ label: labelled[2], value });
    return;
  }

  const object = OBJECT_PATH.exec(path);
  if (object) {
    const values = (entity.data[object[1]] ??= {}) as Record<string, DecodedValue>;
    values[object[2]] = value;
    return;
  }

  const link = LINK_PATH.exec(path);
  if (link) {
    const role = link[1];
    const links = (entity.links ??= []) as CatalogLink[];
    // The referenced entity is named in the SOURCE's vocabulary; resolving it to a real
    // PoF entity id is a later pass that needs both catalogs ingested. Recording the raw
    // reference is honest; inventing an id that resolves nowhere is not.
    links.push({ catalogId: ROLE_CATALOG[role] ?? 'unknown', entityId: String(value), role });
    return;
  }

  const list = LIST_PATH.exec(path);
  if (list) {
    const arr = (entity.data[list[1]] ??= []) as DecodedValue[];
    if (!arr.includes(value)) arr.push(value);
    return;
  }

  if (path === 'data.abilities') {
    const abilities = (entity.data.abilities ??= []) as DecodedValue[];
    if (!abilities.includes(value)) abilities.push(value);
    return;
  }

  if (path.startsWith('data.')) { entity.data[path.slice(5)] = value; return; }

  // A destination the applier does not understand must not vanish: park it where the
  // report can see it rather than dropping the value on the floor.
  (entity.data.__unapplied ??= {} as Record<string, DecodedValue>);
  (entity.data.__unapplied as Record<string, DecodedValue>)[path] = value;
}

export interface IngestTableOptions {
  catalogId: string;
  sourceFile: string;
  /**
   * Column whose value identifies the row in the SOURCE. Optional, and blank cells are
   * tolerated, because a legacy table's identity is often POSITIONAL: Diablo's
   * `itemdat.tsv` gives a symbolic `id` to only the 50 rows the game code names directly
   * and leaves the other 118 droppable base items with no key at all — while `name`, the
   * obvious substitute, repeats 21 times. Keying such a table on a column either drops
   * two-thirds of it or collides rows; neither failure is visible from the output.
   */
  keyColumn?: string;
  map: FieldMap;
  provenanceFor: (sourceFile: string, sourceRow: string) => IngestProvenance;
  /** Prefix for generated entity ids, so ingested ids cannot collide with code seeds. */
  idPrefix: string;
  /**
   * Scopes a POSITIONAL key to its table (/diablo W11): two positional tables projected into one catalog (Diablo's affix
   * prefixes and suffixes) both produced `d1-row5`. A declared key is unaffected.
   */
  positionalTag?: string;
  /** Symbolic ids for an enum-backed table whose source file has no key column. */
  rowIds?: readonly string[];
  /** Fixed display name for a record whose source carries no name field. */
  displayName?: string;
  /** Prefix added to declared and positional keys in the projected entity id. */
  keyPrefix?: string;
  /** Serializable decoder applied to a declared key before duplicate checks and id construction. */
  keyDecode?: StringDecodeStep[];
}

/** Pure: text in, entities and report out. No database, no filesystem. */
export function ingestTable(tsvText: string, opts: IngestTableOptions): TableIngestResult {
  return ingestRecords(parseTsv(tsvText), opts);
}

/**
 * Pure: already-read records in, entities and report out. Separate from `ingestTable` so a
 * reading TECHNIQUE other than TSV (gamedata text, C arrays, a binary archive) can hand its
 * records to the same projection. `entities[i]` is always the projection of `table.rows[i]` —
 * no row is skipped — which is what lets a wrapper pair a raw record with its entity.
 */
export function ingestRecords(table: TsvTable, opts: IngestTableOptions): TableIngestResult {
  const audit = auditColumns(table.columns, opts.map);
  const entities: IngestedEntity[] = [];
  let positionalIds = 0;
  const seen = new Map<string, number[]>();
  const rowIdMismatch = opts.rowIds && opts.rowIds.length !== table.rows.length
    ? { expected: opts.rowIds.length, actual: table.rows.length }
    : undefined;

  table.rows.forEach((row, index) => {
    const declaredRaw = opts.keyColumn ? row[opts.keyColumn] : '';
    const declared = declaredRaw ? (applyDecode(declaredRaw, opts.keyDecode)[0] ?? '') : '';
    const rowId = opts.rowIds?.[index];
    const positional = opts.rowIds !== undefined || !declared;
    if (positional) positionalIds++;
    const key = rowId || declared || `${opts.positionalTag ?? ''}row${index}`;
    const keyLabel = rowId
      ? `row=${index} (${rowId})`
      : opts.keyColumn && declared ? `${opts.keyColumn}=${declared}` : `row=${index}`;
    seen.set(key, [...(seen.get(key) ?? []), index]);

    const entityKey = `${opts.keyPrefix ?? ''}${key}`;
    const entity: IngestedEntity = {
      id: `${opts.idPrefix}-${entityKey}`,
      catalogId: opts.catalogId,
      name: opts.displayName ?? key,
      categoryPath: [],
      tags: [],
      lifecycle: 'planned',
      data: {},
      provenance: opts.provenanceFor(opts.sourceFile, keyLabel),
    };

    for (const column of audit.mapped) {
      const rule = opts.map[column];
      if (rule.kind !== 'mapped') continue;
      let values: DecodedValue[];
      try {
        values = applyDecode(row[column], rule.decode);
      } catch (e) {
        throw new IngestCellError(opts.sourceFile, keyLabel, column, e);
      }
      for (const value of values) applyTo(entity, rule.to, value);
    }

    // Indexed power slots are sparse when an upstream row leaves an earlier slot empty.
    // The entity contract is an ordered list of actual powers, never JSON holes or value-only slots.
    if (Array.isArray(entity.data.powers)) {
      entity.data.powers = (entity.data.powers as ({ power?: string } | undefined)[])
        .filter((power): power is { power: string } => Boolean(power?.power));
    }

    // The source key stays the identity even when a `name` column overwrote the label —
    // an ingested entity must remain traceable to its row.
    entity.id = `${opts.idPrefix}-${entityKey}`;
    entities.push(entity);
  });

  return {
    catalogId: opts.catalogId,
    sourceFile: opts.sourceFile,
    entities,
    audit,
    malformed: table.malformed,
    positionalIds,
    duplicateKeys: [...seen.entries()]
      .filter(([, rows]) => rows.length > 1)
      .map(([key, rows]) => ({ key, rows })),
    ...(rowIdMismatch ? { rowIdMismatch } : {}),
    refusal: table.refusal,
  };
}
