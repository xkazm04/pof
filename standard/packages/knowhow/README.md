# @pof-std/knowhow

Know-how packs for the PoF Standard: the check registry, the pack loader and the proposal gate.
The packs themselves are data under `standard/knowhow/`; its README says what a pack is and how a
rule gets in. Node-only (`"pofStd": { "browser": false }`): the loader and the gate read and write
files. The checks under `src/checks/` are pure and touch no file.

## API

| Export | Does |
|--------|------|
| `getCheck(id)`, `listChecks()` | the check registry |
| `editorialTellsCheck`, `findEditorialTells`, `EDITORIAL_TELLS` | `editorial-tells`: stock rhetorical shapes in text |
| `fingerprintUniqueCheck`, `compareFingerprint`, `FingerprintOptions` | `fingerprint-unique`: a candidate against a ledger |
| `parseCheckSubject` | the strict door for a subject read from a file |
| `loadFramework(id, root?)`, `listFrameworks(root?)` | read packs; `loadFramework` returns `ParseResult<FrameworkPack>` |
| `validateFrameworkPack(input)` | the contract plus the registry, in memory |
| `applyProposal(proposal, { baseDir, root?, write? })`, `applyProposalFile(file, opts?)` | the gate |

A check is `{ id, title, appliesTo, run(subject) => { status, findings } }`. A check that finds
nothing to read fails: an unmeasured subject is not a passing one.

### `editorial-tells`

Fails when any text entry matches one of three editorial patterns: the "it's not X, it's Y"
reversal, a question answered by its own asker, and a line that closes on a generic aphorism. The
patterns are unmeasured, and every finding says so.

### `fingerprint-unique`

Compares the subject's `fingerprint` with every `ledger` entry, ignoring case and outer whitespace.
With the default options, `title` is the title key, `mechanic` is a novelty key, and every other key
of the candidate is a shape key. A match on every shape key or on the title fails. A near duplicate
(all but one of at least three shape keys) or a reused novelty value is reported as a warning
finding and still passes. `compareFingerprint` takes explicit shape, tiebreak, novelty and ignored
keys and a `selfId` for other callers.

## Ported from

The two checks copy the logic of two guards in this repository, which stay where they are and are
not imported:

- `src/lib/games/gtai-quest/lineGuard.ts`: the tell patterns, copied verbatim, and how a line is
  tested against them. The guard reports a tell as a warning; here a tell fails, because a check
  has two states.
- `src/lib/games/gtai-quest/uniqueness.ts`: the similarity logic (all shape keys match, two of
  three plus the tiebreak, title, a reused mechanic), generalised from four fixed keys to any keys.
  A `null` value there is an absent key here.

Their test cases are ported in `test/editorialTells.test.ts` and `test/fingerprintUnique.test.ts`.
The fingerprint port runs the original cases with the original key layout.

## Gates

```
node node_modules/@typescript/native/bin/tsc -p standard/packages/knowhow/tsconfig.json --noEmit
npx vitest run --config standard/vitest.config.ts standard/packages/knowhow
```
