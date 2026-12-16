/**
 * Ported cases for `fingerprint-unique`. `QUEST_OPTIONS` is the original guard's configuration
 * (three shape keys, the payoff as tiebreak, the new mechanic as a novelty key, the location never
 * compared), so each original case runs against the generalised comparison unchanged. The values
 * are neutral stand-ins; `VALUE_NOT_NEW` is the original's `MECHANIC_NOT_NEW` with the key named.
 */
import { describe, expect, it } from 'vitest';
import { compareFingerprint, fingerprintUniqueCheck, getCheck, shapeKeysOf, type FingerprintOptions } from '@pof-std/knowhow';

const QUEST_OPTIONS: FingerprintOptions = {
  titleKey: 'title',
  shapeKeys: ['giver', 'coreVerb', 'newMechanic'],
  tiebreakKey: 'payoffKind',
  noveltyKeys: ['newMechanic'],
};

type Fp = Record<string, string>;

const LEDGER_ENTRY = {
  id: 'long-night-shift',
  fingerprint: { title: 'The Long Night Shift', giver: 'lighthouse-keeper', coreVerb: 'repair', newMechanic: 'lamp-timing', location: 'cliff', payoffKind: 'gag' } as Fp,
};
const CLEAN: Fp = { title: 'Low Tide Errand', giver: 'harbour-master', coreVerb: 'deliver', newMechanic: 'tide-clock', location: 'docks', payoffKind: 'character-turn' };

const codes = (f: Fp, ledger = [LEDGER_ENTRY], selfId?: string) =>
  compareFingerprint(f, ledger, selfId === undefined ? QUEST_OPTIONS : { ...QUEST_OPTIONS, selfId }).map((h) => h.code);

describe('fingerprint-unique: ported cases', () => {
  it('the clean fingerprint has no collision with the ledger', () => {
    expect(compareFingerprint(CLEAN, [LEDGER_ENTRY], QUEST_OPTIONS)).toEqual([]);
  });

  const cases: [string, 'error' | 'warn', Fp][] = [
    ['DUPLICATE_SHAPE', 'error', { ...CLEAN, giver: 'Lighthouse-Keeper', coreVerb: 'repair', newMechanic: 'lamp-timing' }],
    ['NEAR_DUPLICATE', 'warn', { ...CLEAN, giver: 'lighthouse-keeper', coreVerb: 'repair', payoffKind: 'gag' }],
    ['DUPLICATE_TITLE', 'error', { ...CLEAN, title: '  the LONG night shift' }],
    ['VALUE_NOT_NEW', 'warn', { ...CLEAN, newMechanic: 'lamp-timing' }],
  ];
  it.each(cases)('%s fires as %s on its mutation and not on the clean fingerprint', (code, severity, f) => {
    const hit = compareFingerprint(f, [LEDGER_ENTRY], QUEST_OPTIONS).find((h) => h.code === code);
    expect(hit?.severity).toBe(severity);
    expect(hit?.ref).toBe(LEDGER_ENTRY.id);
    expect(codes(CLEAN)).not.toContain(code);
  });

  it('an absent new mechanic equals an absent one', () => {
    const { newMechanic: _drop, ...ledgerFp } = LEDGER_ENTRY.fingerprint;
    const merged: Fp = { ...CLEAN, giver: 'lighthouse-keeper', coreVerb: 'repair' };
    const { newMechanic: _drop2, ...candidate } = merged;
    expect(codes(candidate, [{ id: LEDGER_ENTRY.id, fingerprint: ledgerFp }])).toEqual(['DUPLICATE_SHAPE']);
  });

  it('NEAR_DUPLICATE needs the tiebreak (payoff) to match too', () => {
    expect(codes({ ...CLEAN, giver: 'lighthouse-keeper', coreVerb: 'repair' })).toEqual([]);
  });

  it('skips selfId', () => {
    expect(codes(LEDGER_ENTRY.fingerprint, [LEDGER_ENTRY], LEDGER_ENTRY.id)).toEqual([]);
    expect(codes(LEDGER_ENTRY.fingerprint)).toContain('DUPLICATE_SHAPE');
  });

  it('names the keys in the finding', () => {
    const [shape] = compareFingerprint({ ...CLEAN, giver: 'lighthouse-keeper', coreVerb: 'repair', newMechanic: 'lamp-timing' }, [LEDGER_ENTRY], QUEST_OPTIONS);
    expect(shape.message).toBe('DUPLICATE_SHAPE: same giver, coreVerb and newMechanic as long-night-shift');
    const near = compareFingerprint({ ...CLEAN, giver: 'lighthouse-keeper', coreVerb: 'repair', payoffKind: 'gag' }, [LEDGER_ENTRY], QUEST_OPTIONS)[0];
    expect(near.message).toContain('only newMechanic differs');
    expect(near.message).toContain('payoffKind (gag)');
  });
});

describe('fingerprint-unique: generalised keys and the check wrapper', () => {
  const ledger = [{ id: 'g1', fingerprint: { premise: 'a lighthouse that steers ships wrong', coreVerb: 'repair', mechanic: 'lamp-timing', title: 'Wrong Light' } }];

  it('is registered under its id', () => {
    expect(getCheck('fingerprint-unique')).toBe(fingerprintUniqueCheck);
  });

  it('by default every non-title key is a shape key', () => {
    expect(shapeKeysOf({ title: 't', premise: 'p', coreVerb: 'v' }, { titleKey: 'title' })).toEqual(['premise', 'coreVerb']);
  });

  it('passes a fingerprint new on every key, and an empty ledger', () => {
    const fp = { premise: 'a ferry that will not dock', coreVerb: 'bargain', mechanic: 'tide-clock', title: 'Last Ferry' };
    expect(fingerprintUniqueCheck.run({ fingerprint: fp, ledger })).toEqual({ status: 'pass', findings: [] });
    expect(fingerprintUniqueCheck.run({ fingerprint: fp, ledger: [] }).status).toBe('pass');
  });

  it('fails a full shape match and a title match, naming the ledger entry', () => {
    const shape = fingerprintUniqueCheck.run({ fingerprint: { ...ledger[0].fingerprint, title: 'Another Name' }, ledger });
    expect(shape.status).toBe('fail');
    expect(shape.findings[0]).toEqual({ message: 'DUPLICATE_SHAPE: same premise, coreVerb and mechanic as g1', where: 'g1' });
    const title = fingerprintUniqueCheck.run({ fingerprint: { premise: 'x', coreVerb: 'y', mechanic: 'z', title: 'wrong light' }, ledger });
    expect(title.status).toBe('fail');
    expect(title.findings.map((f) => f.message)).toEqual(['DUPLICATE_TITLE: title "wrong light" is already g1\'s']);
  });

  it('reports a near duplicate and a reused mechanic as warnings that do not fail', () => {
    const r = fingerprintUniqueCheck.run({ fingerprint: { premise: 'a lighthouse that steers ships wrong', coreVerb: 'repair', mechanic: 'fog-horn', title: 'Fog' }, ledger });
    expect(r.status).toBe('pass');
    expect(r.findings.map((f) => f.message.split(' ')[0])).toEqual(['NEAR_DUPLICATE']);
    const m = fingerprintUniqueCheck.run({ fingerprint: { premise: 'other', coreVerb: 'sail', mechanic: 'lamp-timing', title: 'Other' }, ledger });
    expect(m.status).toBe('pass');
    expect(m.findings.map((f) => f.message.split(' ')[0])).toEqual(['VALUE_NOT_NEW']);
  });

  it('fails when there is no fingerprint or no ledger: unmeasured is not unique', () => {
    expect(fingerprintUniqueCheck.run({ ledger }).status).toBe('fail');
    expect(fingerprintUniqueCheck.run({ fingerprint: {}, ledger }).status).toBe('fail');
    expect(fingerprintUniqueCheck.run({ fingerprint: { premise: 'p' } }).status).toBe('fail');
  });
});
