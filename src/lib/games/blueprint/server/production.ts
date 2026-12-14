import '@/lib/catalog/pipelines/registry.generated';
import { allCatalogPipelines } from '@/lib/catalog/pipeline-registry';
import { CATALOG_SECTIONS } from '@/lib/catalog/sections';
import { resolveUeRoot } from '@/lib/catalog/acceptance/ueStaticCheckers';
import { seededEntities } from '@/lib/catalog/seed';
import { listLifecycle } from '@/lib/catalog-db';
import { gameOfEntitySafe, gamePipelineRows, coverageText, bestReadiness } from '@/lib/games/scope';
import { GAMES } from '@/lib/games/registry';
import { listAllArtifacts, type PipelineArtifact } from '@/lib/pipeline-artifacts-db';
import { listVerdicts } from '@/lib/status/judge-verdicts-db';
import { listCraftVerdicts } from '@/lib/craft/craft-verdicts-db';
import { getAllFeatureStatuses } from '@/lib/feature-matrix-db';
import { buildSwimlane, isSyntheticEntity } from '@/lib/status/statusModel';
import { stepsFor } from '@/lib/status/statusReads';
import { readinessOf, READINESS_NAME } from '@/lib/status/readiness';
import { evidenceId, type Evidence, type Production, type Project } from '../production';
import { reviewRows, reference } from './reviews';

const key = (catalog: string, entity: string) => catalog + '\u0000' + entity;
const labels = new Map(CATALOG_SECTIONS.map(s => [s.catalogId, s.label]));
const output = (count: number) => count ? 'produced' : 'unproduced';
const id = (...parts: string[]) => evidenceId.parse(parts.map(encodeURIComponent).join('/'));

function checks(artifacts: PipelineArtifact[], names: Map<string, string>, steps: Set<string>) {
  return artifacts.map(a => ({
    ...reference(a), id: id(a.catalogId, a.entityId, a.step), name: names.get(key(a.catalogId, a.entityId)) ?? a.entityId,
    state: a.status, level: a.tier ?? 'Unknown tier', detail: a.reason || 'No checker reason recorded.',
    facts: { Updated: a.updatedAt ?? 'Unknown', Ladder: steps.has(key(a.catalogId, a.step)) ? 'Current' : 'Outside current ladder',
      Assets: a.ueAssets.join(', ') || 'None recorded' },
  }));
}

/** Absence is an inventory fact. Only a measured cell may claim a rung. */
export function readProduction(): Production {
  const registered = allCatalogPipelines().map(p => p.catalogId).sort();
  if (!registered.length) throw new Error('The pipeline registry is unavailable.');
  const current = new Set(registered.flatMap(c => stepsFor(c).map(step => key(c, step.label))));
  const seeds = Object.fromEntries(registered.map(c => [c, Object.fromEntries(seededEntities(c).map(e => [e.id, e]))]));
  const names = new Map<string, string>();
  const owners = new Map<string, Project['id']>();
  const lifecycles = new Map(registered.flatMap(c => listLifecycle(c).map(row => [key(c, row.entityId), row] as const)));
  for (const [catalog, entities] of Object.entries(seeds)) {
    for (const seed of Object.values(entities)) {
      names.set(key(catalog, seed.id), seed.name);
      owners.set(key(catalog, seed.id), gameOfEntitySafe(seed) ?? 'unknown');
    }
  }
  const artifacts = listAllArtifacts().filter(a => !isSyntheticEntity(a.entityId));
  const verdicts = listVerdicts();
  const craft = listCraftVerdicts();

  function build(game: Project['id']): Project {
    const owns = (row: { catalogId: string; entityId: string }) =>
      (owners.get(key(row.catalogId, row.entityId)) ?? 'unknown') === game;
    const rows = artifacts.filter(owns);
    const judges = verdicts.filter(owns);
    const reviews = reviewRows(rows, judges, craft.filter(owns));
    const steps: Evidence[] = [];
    const entities: Evidence[] = [];
    const pipelines: Evidence[] = [];
    let target: Project['target'] = null;
    if (game !== 'unknown') {
      for (const entry of gamePipelineRows(game, registered, seeds)) {
        const catalog = entry.catalogId;
        const built = entry.registered && entry.fit !== 'planned';
        const outputs = rows.filter(a => a.catalogId === catalog);
        const reached = [];
        if (built) {
          if (entry.expected !== undefined) {
            target ??= { count: 0, expected: 0 };
            target.expected += entry.expected;
            target.count += Math.min(entry.count, entry.expected);
          }
          const lane = buildSwimlane(catalog, catalog, stepsFor(catalog), outputs, judges.filter(v => v.catalogId === catalog));
          for (const cell of lane.cells) {
            const total = Object.values(cell.counts).reduce((sum, n) => sum + n, 0);
            const reading = total ? readinessOf(cell) : null;
            if (reading) reached.push(reading);
            steps.push({
              id: id(catalog, cell.label), catalog, name: cell.label, step: cell.label,
              state: reading?.state ?? 'unmeasured', level: reading?.state === 'reached' ? reading.level : undefined,
              detail: reading?.because ?? 'No artifact for this game and named step.',
              facts: { Checks: String(total), Engine: cell.engine, Source: cell.engineSource ?? 'Unknown',
                ...(reading ? { Rung: reading.level + ' · ' + READINESS_NAME[reading.level] + ' · ' + reading.state } : {}),
                ...(cell.auditNote ? { Audit: cell.auditNote } : {}) },
            });
          }
          for (const seed of Object.values(seeds[catalog] ?? {})) {
            const entity = seed.id;
            if (owners.get(key(catalog, entity)) !== game) continue;
            const life = lifecycles.get(key(catalog, entity));
            const count = outputs.filter(a => a.entityId === entity).length;
            entities.push({ id: id(catalog, entity), name: seed.name, catalog, entity, state: life?.lifecycle ?? 'unknown',
              detail: life ? 'Last recorded lifecycle stage' : 'No lifecycle record.',
              facts: { Checks: String(count), Profile: seed.provenance?.canonProfile ?? 'PoF default',
                Verified: life?.lastVerifiedAt ?? 'Unknown', Assets: life?.ueAssets.join(', ') || 'None recorded' } });
          }
        }
        const missing = entry.fit === 'planned' ? 'not built' : 'not registered';
        pipelines.push({
          id: id(catalog), name: labels.get(catalog) ?? catalog, catalog,
          state: built ? output(outputs.length) : entry.fit === 'planned' ? 'planned' : 'unregistered',
          detail: entry.note ?? (entry.fit === 'all' ? 'Part of the full registry.' : 'No manifest note.'),
          facts: { Fit: entry.fit, Checks: String(outputs.length), Coverage: built ? coverageText(entry) : missing,
            Readiness: built ? bestReadiness(outputs.length, reached) : missing },
        });
      }
    }
    const engine = game === 'unknown' ? null : GAMES[game].engine;
    return {
      id: game, title: game === 'unknown' ? 'Game unknown' : GAMES[game].title,
      engine: engine?.kind === 'godot' ? 'Godot ' + engine.version : engine?.kind === 'ue5' ? 'Unreal Engine 5' : 'Undecided',
      pipelines, entities, steps, target, gates: checks(rows, names, current), ...reviews,
      features: game === 'pof' ? getAllFeatureStatuses(resolveUeRoot() ?? undefined).map(f => ({
        id: id(f.moduleId, f.featureName), name: f.featureName, catalog: f.moduleId, state: f.status,
        detail: 'Last recorded Unreal Engine feature review.', facts: { Module: f.moduleId },
      })) : [],
    };
  }
  return { pof: build('pof'), gtai: build('gtai'), unknown: build('unknown') };
}
