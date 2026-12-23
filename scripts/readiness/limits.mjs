/**
 * Did a failed judge run stop at a usage limit? Then the rest of a sweep would hit the same wall, so it stops there and
 * resumes later. Whole phrases only: a bare "rate" is inside "generated", "accurate" and "calibrated", and any failed
 * judgement about those would end the sweep with a limit that was never reached.
 * @param {string} output
 */
export function hitUsageLimit(output) {
  return /\brate[- _]?limit|\b(?:usage|session|weekly|daily|5-hour) limit|limit reached|\bquota\b|too many requests|\b429\b/i.test(output);
}
