import { describe, expect, it } from 'vitest';
import {
  parseAiBlock,
  parseAiMessage,
  parseCertificate,
  parseChallenge,
  parseEvidence,
  parseFrameworkPack,
  parseGameManifest,
  parseKnowhowProposal,
  parsePackageManifest,
  parseTranscript,
  parseEngineGame,
  parseSave,
  parseHostMessage,
  parseBridgeAiResponse,
  parseWorld,
  parseCatalog,
  parseCatalogShard,
  type ParseResult,
} from '@pof-std/contracts';
import { fixtureNames, loadFixture } from './loadFixture.ts';

type Parser = (input: unknown) => ParseResult<unknown>;

interface Family {
  name: string;
  parse: Parser;
  /** The named rule `<name>.invalid.json` breaks, and the path its issue must sit at. */
  invalid: { rule: string; path: string };
}

const FAMILIES: Family[] = [
  { name: 'package', parse: parsePackageManifest, invalid: { rule: 'every engine path is listed in files', path: 'engine.entry' } },
  { name: 'ai-block', parse: parseAiBlock, invalid: { rule: "mode 'none' requires fallback 'authored'", path: 'capabilities.0.fallback' } },
  { name: 'ai-message', parse: parseAiMessage, invalid: { rule: 'reason is one of the AiRefusal values', path: 'reason' } },
  { name: 'evidence', parse: parseEvidence, invalid: { rule: 'commit is 7..64 hex characters', path: 'commit' } },
  { name: 'game', parse: parseGameManifest, invalid: { rule: 'designDir is a RelPath (no .. segment)', path: 'designDir' } },
  { name: 'framework', parse: parseFrameworkPack, invalid: { rule: 'rule ids are unique', path: 'rules.1.id' } },
  { name: 'knowhow-proposal', parse: parseKnowhowProposal, invalid: { rule: 'a proposed rule requires check', path: 'add.rule.check' } },
  { name: 'challenge', parse: parseChallenge, invalid: { rule: 'nonce is base64url of exactly 32 bytes', path: 'nonce' } },
  { name: 'transcript', parse: parseTranscript, invalid: { rule: 'reason is required when a check fails', path: 'checks.1.reason' } },
  { name: 'certificate', parse: parseCertificate, invalid: { rule: 'score is 0..100', path: 'score' } },
  { name: 'engine-game', parse: parseEngineGame, invalid: { rule: "playerProviders only for capabilities whose modes include 'player'", path: 'playerProviders.crowd-banter' } },
  { name: 'save', parse: parseSave, invalid: { rule: 'slot is auto-N, quick-N or manual-N', path: 'slot' } },
  { name: 'host-message', parse: parseHostMessage, invalid: { rule: "save.get reads only the host store (local never crosses the channel)", path: 'store' } },
  { name: 'bridge-ai', parse: parseBridgeAiResponse, invalid: { rule: 'provider is one of the bridge providers', path: 'provider' } },
  { name: 'world', parse: parseWorld, invalid: { rule: 'a route has at least two points', path: 'routes.0.points' } },
  { name: 'catalog', parse: parseCatalog, invalid: { rule: 'shards are unique by (x, z)', path: 'shards.1' } },
  { name: 'catalog-shard', parse: parseCatalogShard, invalid: { rule: "a placement's materials match its mesh's slots", path: 'cells.0.detail.placements.0.materials' } },
];

function issuesOf(r: ParseResult<unknown>): { path: string; message: string }[] {
  return r.ok ? [] : r.issues;
}

describe('fixtures', () => {
  it('covers seventeen families, each with a valid and an invalid fixture, and nothing unaccounted for', () => {
    expect(FAMILIES.length).toBe(17);
    const expected = new Set(FAMILIES.flatMap((f) => [`${f.name}.valid.json`, `${f.name}.invalid.json`]));
    expected.add('godot-evidence.legacy.json');
    expect(fixtureNames()).toEqual([...expected].sort());
  });

  for (const f of FAMILIES) {
    it(`${f.name}.valid.json parses`, () => {
      const raw = loadFixture(`${f.name}.valid.json`);
      // ai-message.valid.json holds one example of every message shape.
      const docs = Array.isArray(raw) ? raw : [raw];
      for (const doc of docs) {
        const r = f.parse(doc);
        expect(issuesOf(r)).toEqual([]);
        expect(r.ok).toBe(true);
      }
    });

    it(`${f.name}.invalid.json fails: ${f.invalid.rule} (at ${f.invalid.path})`, () => {
      const r = f.parse(loadFixture(`${f.name}.invalid.json`));
      expect(r.ok).toBe(false);
      expect(issuesOf(r).map((i) => i.path)).toContain(f.invalid.path);
    });
  }
});
