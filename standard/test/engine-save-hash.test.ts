/**
 * engine-core and engine-host each compute the `pof.save/1` hash (`sha256(canonicalJson(payload))`);
 * the host needs it without pulling the battle core into the host page. They must never disagree,
 * or a save written on one side is refused as damaged on the other.
 */
import { describe, expect, it } from 'vitest';
import { canonicalJson as coreCanonical, hashJson } from '@pof-std/engine-core';
import { canonicalJson as hostCanonical, payloadHash } from '@pof-std/engine-host';

const PAYLOADS: unknown[] = [
  null,
  0,
  -1.5,
  1e21,
  'é ✦ \u2028 "quoted"',
  [],
  {},
  { b: 1, a: [3, { z: null, y: 'x' }], 'ä': true, A: false },
  { at: new Date(0), when: [new Date(86_400_000)], gone: { toJSON: () => undefined } },
  { battle: 'first-gate', turn: 3, units: [{ id: 'cassia', hp: 41.25 }, { id: 'brennic', hp: 0 }] },
];

describe('pof.save/1 hash agreement between engine-core and engine-host', () => {
  for (const p of PAYLOADS) {
    it(`agrees on ${JSON.stringify(p)}`, () => {
      expect(hostCanonical(p)).toBe(coreCanonical(p));
      expect(payloadHash(p)).toBe(hashJson(p));
    });

    it(`keeps its hash through a file: ${JSON.stringify(p)}`, () => {
      expect(payloadHash(JSON.parse(JSON.stringify(p)))).toBe(payloadHash(p));
    });
  }
});
