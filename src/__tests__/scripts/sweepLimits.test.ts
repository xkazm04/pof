import { describe, expect, it } from 'vitest';
import { hitUsageLimit } from '../../../scripts/readiness/limits.mjs';

describe('hitUsageLimit', () => {
  it.each(['API Error: 429 Too Many Requests', 'Claude usage limit reached, resets 3am', 'rate_limit_error', 'rate limited', 'You have hit your session limit', 'quota exceeded'])(
    'stops the sweep on: %s', (out) => { expect(hitUsageLimit(out)).toBe(true); });
  it.each(['error: unparseable judge output for a generated icon', 'calibration labels unreachable', 'the silhouette is accurate but limited in value range', '0 judged, 1429 tokens'])(
    'goes on after: %s', (out) => { expect(hitUsageLimit(out)).toBe(false); });
});
