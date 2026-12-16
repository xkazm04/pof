import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  HttpsUrl,
  IsoTime,
  RelPath,
  STANDARD_VERSION,
  SemVer,
  Sha256,
  Slug,
  fromGodotEvidence,
  isAiMessage,
  parseAiBlock,
  parseAiMessage,
  parseAnyEvidence,
  parseCheckResult,
  parseEvidence,
  parseFrameworkPack,
  parseKnowhowProposal,
  parsePackageManifest,
  parseTranscript,
  type ParseResult,
} from '@pof-std/contracts';
import { loadFixture, mutableFixture } from './loadFixture.ts';

function pathsOf(r: ParseResult<unknown>): string[] {
  return r.ok ? [] : r.issues.map((i) => i.path);
}
const accepts = (s: z.ZodType, v: unknown) => s.safeParse(v).success;

const capability = (over: Record<string, unknown>) => ({
  id: 'npc-dialogue',
  kind: 'text',
  modes: ['player'],
  fallback: 'authored',
  purpose: 'Vary small talk.',
  ...over,
});
const block = (...caps: Record<string, unknown>[]) => ({ capabilities: caps });

describe('AI block rules', () => {
  it("rule 'none' alone: modes ['none', 'player'] fails at modes", () => {
    expect(pathsOf(parseAiBlock(block(capability({ modes: ['none', 'player'] }))))).toContain('capabilities.0.modes');
  });

  it("rule 'none' needs fallback authored: ['none'] with fallback required fails at fallback", () => {
    expect(pathsOf(parseAiBlock(block(capability({ modes: ['none'], fallback: 'required' }))))).toEqual([
      'capabilities.0.fallback',
    ]);
  });

  it("rule developer iff mode: modes include 'developer' without developer fails at developer", () => {
    expect(pathsOf(parseAiBlock(block(capability({ modes: ['player', 'developer'] }))))).toEqual([
      'capabilities.0.developer',
    ]);
  });

  it("rule developer iff mode: developer present without mode 'developer' fails at developer", () => {
    const c = capability({ modes: ['player'], developer: { endpoint: 'https://ai.example.org' } });
    expect(pathsOf(parseAiBlock(block(c)))).toEqual(['capabilities.0.developer']);
  });

  it('developer with the mode and an https endpoint passes', () => {
    const c = capability({ modes: ['developer'], developer: { endpoint: 'https://ai.example.org' } });
    expect(parseAiBlock(block(c)).ok).toBe(true);
  });

  it('rule developer.endpoint is https: an http endpoint fails', () => {
    const c = capability({ modes: ['developer'], developer: { endpoint: 'http://ai.example.org' } });
    expect(pathsOf(parseAiBlock(block(c)))).toEqual(['capabilities.0.developer.endpoint']);
  });

  it('rule modes non-empty: [] fails at modes', () => {
    expect(pathsOf(parseAiBlock(block(capability({ modes: [] }))))).toContain('capabilities.0.modes');
  });

  it('rule modes unique: a repeated mode fails at its index', () => {
    expect(pathsOf(parseAiBlock(block(capability({ modes: ['player', 'device', 'player'] }))))).toEqual([
      'capabilities.0.modes.2',
    ]);
  });

  it('rule capability ids unique: a repeated id fails at the repeat', () => {
    expect(pathsOf(parseAiBlock(block(capability({}), capability({}))))).toEqual(['capabilities.1.id']);
  });

  it('an empty capability list is valid', () => {
    expect(parseAiBlock(block()).ok).toBe(true);
  });

  it('rule maxOutputTokens > 0: 0 fails', () => {
    expect(pathsOf(parseAiBlock(block(capability({ maxOutputTokens: 0 }))))).toEqual(['capabilities.0.maxOutputTokens']);
  });
});

describe('package manifest rules', () => {
  it('rule files paths unique: a repeated path fails at the repeat', () => {
    const m = mutableFixture('package.valid.json');
    m.files.push({ ...m.files[0] });
    expect(pathsOf(parsePackageManifest(m))).toEqual(['files.3.path']);
  });

  it('rule engine paths listed: a story game file missing from files fails at engine.game', () => {
    const m = mutableFixture('package.valid.json');
    m.files = m.files.filter((f: { path: string }) => f.path !== 'game/story.json');
    expect(pathsOf(parsePackageManifest(m))).toEqual(['engine.game']);
  });

  it('rule engine paths listed: a story player file missing from files fails at engine.player', () => {
    const m = mutableFixture('package.valid.json');
    m.engine.player = 'player/missing.html';
    expect(pathsOf(parsePackageManifest(m))).toEqual(['engine.player']);
  });

  it('rule engine is discriminated on kind: an unknown kind fails at engine.kind', () => {
    const m = mutableFixture('package.valid.json');
    m.engine = { kind: 'flash', entry: 'game.swf' };
    expect(pathsOf(parsePackageManifest(m))).toContain('engine.kind');
  });

  it('rule optional keys are omitted, never null: framework null fails', () => {
    const m = mutableFixture('package.valid.json');
    m.framework = null;
    expect(pathsOf(parsePackageManifest(m))).toEqual(['framework']);
  });

  it('rule bytes is an int >= 0: -1 fails', () => {
    const m = mutableFixture('package.valid.json');
    m.files[1].bytes = -1;
    expect(pathsOf(parsePackageManifest(m))).toEqual(['files.1.bytes']);
  });

  it('rule title 1..120: a 121-char title fails', () => {
    const m = mutableFixture('package.valid.json');
    m.title = 'x'.repeat(121);
    expect(pathsOf(parsePackageManifest(m))).toEqual(['title']);
  });

  it("rule license is SPDX or 'proprietary': both pass, free prose fails", () => {
    const m = mutableFixture('package.valid.json');
    m.license = 'proprietary';
    expect(parsePackageManifest(m).ok).toBe(true);
    m.license = 'all rights reserved';
    expect(pathsOf(parsePackageManifest(m))).toEqual(['license']);
  });

  it('rule unknown keys are refused: a stray top-level key fails', () => {
    const m = mutableFixture('package.valid.json');
    m.homepage = 'https://example.org';
    expect(parsePackageManifest(m).ok).toBe(false);
  });
});

describe('certification rules', () => {
  const check = (over: Record<string, unknown>) => ({
    id: 'seeded-playthrough',
    tier: 'playability',
    status: 'pass',
    seedDerived: true,
    detail: 'ok',
    ...over,
  });

  it("rule reason required on fail: status 'fail' without reason fails at reason", () => {
    expect(pathsOf(parseCheckResult(check({ status: 'fail' })))).toEqual(['reason']);
  });

  it("rule reason required on deferred: status 'deferred' without reason fails at reason", () => {
    expect(pathsOf(parseCheckResult(check({ status: 'deferred' })))).toEqual(['reason']);
  });

  it('a pass needs no reason; a fail with a reason passes', () => {
    expect(parseCheckResult(check({})).ok).toBe(true);
    expect(parseCheckResult(check({ status: 'fail', reason: 'stuck in chapter 2' })).ok).toBe(true);
  });

  it('rule analysis score 0..100: 120 fails at its path', () => {
    const t = mutableFixture('transcript.valid.json');
    t.analysis.dimensions[0].score = 120;
    expect(pathsOf(parseTranscript(t))).toEqual(['analysis.dimensions.0.score']);
  });

  it("rule signature alg is 'ed25519': rsa fails", () => {
    const t = mutableFixture('transcript.valid.json');
    t.signature.alg = 'rsa';
    expect(pathsOf(parseTranscript(t))).toEqual(['signature.alg']);
  });
});

describe('framework rules', () => {
  it('rule a proposal requires check: a rule without check fails at add.rule.check', () => {
    const p = mutableFixture('knowhow-proposal.valid.json');
    delete p.add.rule.check;
    expect(pathsOf(parseKnowhowProposal(p))).toEqual(['add.rule.check']);
  });

  it('a rule without check is valid inside a framework pack', () => {
    const f = mutableFixture('framework.valid.json');
    expect(f.rules[1].check).toBe(undefined);
    expect(parseFrameworkPack(f).ok).toBe(true);
  });

  it('rule pillar ids unique', () => {
    const f = mutableFixture('framework.valid.json');
    f.pillars[1].id = f.pillars[0].id;
    expect(pathsOf(parseFrameworkPack(f))).toEqual(['pillars.1.id']);
  });

  it('rule dimension ids unique', () => {
    const f = mutableFixture('framework.valid.json');
    f.rubric.dimensions.push({ ...f.rubric.dimensions[0] });
    expect(pathsOf(parseFrameworkPack(f))).toEqual(['rubric.dimensions.1.id']);
  });
});

describe('evidence', () => {
  it('fromGodotEvidence maps godotVersion to engine { kind: godot, version }', () => {
    const r = fromGodotEvidence(loadFixture('godot-evidence.legacy.json'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.schema).toBe('pof.evidence/1');
    expect(r.value.engine).toEqual({ kind: 'godot', version: '4.7.2' });
    expect(r.value.kind).toBe('unit-tests');
    expect(r.value.counts).toEqual({ passed: 214, failed: 0, skipped: 3 });
    expect('godotVersion' in r.value).toBe(false);
    expect('metrics' in r.value).toBe(false);
  });

  it('fromGodotEvidence normalises an offset builtAt to the same instant in UTC', () => {
    const legacy = mutableFixture('godot-evidence.legacy.json');
    legacy.builtAt = '2026-11-02T11:00:00+01:00';
    const r = fromGodotEvidence(legacy);
    expect(r.ok && r.value.builtAt).toBe('2026-11-02T10:00:00.000Z');
  });

  it('fromGodotEvidence keeps the legacy rule: a null optional key fails', () => {
    const legacy = mutableFixture('godot-evidence.legacy.json');
    legacy.counts = null;
    expect(pathsOf(fromGodotEvidence(legacy))).toEqual(['counts']);
  });

  it('fromGodotEvidence refuses a document that is not the legacy format', () => {
    expect(pathsOf(fromGodotEvidence(loadFixture('evidence.valid.json')))).toContain('schema');
  });

  it('parseAnyEvidence accepts both formats and returns pof.evidence/1', () => {
    const a = parseAnyEvidence(loadFixture('evidence.valid.json'));
    const b = parseAnyEvidence(loadFixture('godot-evidence.legacy.json'));
    expect(a.ok && a.value.schema).toBe('pof.evidence/1');
    expect(b.ok && b.value.schema).toBe('pof.evidence/1');
    expect(parseAnyEvidence({ schema: 'pof.other/1' }).ok).toBe(false);
    expect(parseAnyEvidence(null).ok).toBe(false);
  });

  it('rule artifacts are RelPaths: an absolute artifact fails at its index', () => {
    const e = mutableFixture('evidence.valid.json');
    e.artifacts = ['ok.png', '/etc/passwd'];
    expect(pathsOf(parseEvidence(e))).toEqual(['artifacts.1']);
  });
});

describe('pof.ai/1 messages', () => {
  it('isAiMessage is a cheap check on pof and type', () => {
    expect(isAiMessage({ pof: 'pof.ai/1', type: 'ai.status', id: 'x' })).toBe(true);
    expect(isAiMessage({ pof: 'pof.ai/1', type: 'ai.status.result' })).toBe(true);
    expect(isAiMessage({ pof: 'pof.ai/2', type: 'ai.status' })).toBe(false);
    expect(isAiMessage({ pof: 'pof.ai/1', type: 'ai.other' })).toBe(false);
    expect(isAiMessage('pof.ai/1')).toBe(false);
    expect(isAiMessage(null)).toBe(false);
  });

  it('rule a successful result carries no reason (the two result shapes do not mix)', () => {
    const r = parseAiMessage({
      pof: 'pof.ai/1', type: 'ai.result', id: 'r', ok: true, reason: 'timeout',
      output: {}, ranOn: { mode: 'device', provider: 'local', model: 'm' }, usage: {},
    });
    expect(r.ok).toBe(false);
  });

  it('rule ranOn.mode is an AiMode: a result run on "cloud" fails', () => {
    const r = parseAiMessage({
      pof: 'pof.ai/1', type: 'ai.result', id: 'r', ok: true,
      output: { text: 'hi' }, ranOn: { mode: 'cloud', provider: 'x', model: 'y' }, usage: {},
    });
    expect(pathsOf(r)).toEqual(['ranOn.mode']);
  });
});

describe('primitives', () => {
  it('STANDARD_VERSION is 0.1.0', () => {
    expect(STANDARD_VERSION).toBe('0.1.0');
  });

  it('Slug', () => {
    for (const ok of ['ab', 'a1', '0-x', 'lantern-keeper', 'a'.repeat(63)]) expect(accepts(Slug, ok)).toBe(true);
    for (const bad of ['a', '-ab', 'Ab', 'a_b', 'a b', 'a'.repeat(64), '']) expect(accepts(Slug, bad)).toBe(false);
  });

  it('SemVer', () => {
    for (const ok of ['0.1.0', '10.20.30', '1.0.0-beta.2', '1.0.0-rc-1']) expect(accepts(SemVer, ok)).toBe(true);
    for (const bad of ['1.0', '01.0.0', '1.0.0+build', 'v1.0.0', '1.0.0-']) expect(accepts(SemVer, bad)).toBe(false);
  });

  it('Sha256', () => {
    expect(accepts(Sha256, 'a'.repeat(64))).toBe(true);
    expect(accepts(Sha256, 'A'.repeat(64))).toBe(false);
    expect(accepts(Sha256, 'a'.repeat(63))).toBe(false);
  });

  it('RelPath', () => {
    for (const ok of ['index.html', 'a/b/c.json', '.well-known/x', 'a..b/c']) expect(accepts(RelPath, ok)).toBe(true);
    for (const bad of ['', '/abs', 'a/../b', '..', 'a\\b', 'C:/x', 'c:x', './a', 'a//b', 'a/']) {
      expect(accepts(RelPath, bad)).toBe(false);
    }
  });

  it('IsoTime is UTC only', () => {
    expect(accepts(IsoTime, '2026-12-16T09:30:00Z')).toBe(true);
    expect(accepts(IsoTime, '2026-12-16T09:30:00.123Z')).toBe(true);
    expect(accepts(IsoTime, '2026-12-16T09:30:00+01:00')).toBe(false);
    expect(accepts(IsoTime, '2026-12-16')).toBe(false);
  });

  it('HttpsUrl is https only', () => {
    expect(accepts(HttpsUrl, 'https://example.org/x')).toBe(true);
    expect(accepts(HttpsUrl, 'http://example.org')).toBe(false);
    expect(accepts(HttpsUrl, 'example.org')).toBe(false);
  });
});
