/**
 * `@pof-std/knowhow` - know-how packs per genre and engine, the checks that prove their rules, and
 * the gate a new rule must pass. Node-only (reads and writes pack files); the checks under
 * `checks/` are pure and touch no file.
 */
export type { CheckEngine, CheckFinding, CheckResult, CheckSubject, KnowhowCheck } from './checks/types.ts';
export { getCheck, listChecks } from './checks/registry.ts';
export { CheckSubjectSchema, parseCheckSubject } from './checks/subject.ts';
export { EDITORIAL_PREFIX, EDITORIAL_TELLS, editorialTellsCheck, findEditorialTells, type TellHit } from './checks/editorialTells.ts';
export {
  DEFAULT_FINGERPRINT_OPTIONS,
  compareFingerprint,
  fingerprintUniqueCheck,
  shapeKeysOf,
  type FingerprintCode,
  type FingerprintHit,
  type FingerprintOptions,
} from './checks/fingerprintUnique.ts';
export {
  DEFAULT_KNOWHOW_ROOT,
  FRAMEWORKS_DIR,
  PROPOSALS_DIR,
  checkIssues,
  frameworkPath,
  listFrameworks,
  loadFramework,
  validateFrameworkPack,
} from './packs.ts';
export {
  applyProposal,
  applyProposalFile,
  bumpPatch,
  type GateAccepted,
  type GateOptions,
  type GateRefusalReason,
  type GateRefused,
  type GateResult,
} from './gate.ts';
