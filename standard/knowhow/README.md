# Know-how

What the Standard knows about making one kind of game well, kept as versioned data. Each pack
covers one genre on one engine. A pack grows in one way only: through a gate that adds a rule when
it arrives with proof that its check works. Nothing unproven builds up here.

```
knowhow/
  frameworks/<id>/framework.json   one pack (pof.framework/1)
  proposals/                       proposed rules and the fixtures that prove them
```

The code that reads, checks and grows these files is `@pof-std/knowhow` (`standard/packages/knowhow`).

## What a pack holds

- **Pillars**: the four to six things this kind of game must get right, each with why it matters.
  They give the rules a reason; nothing checks a pillar directly.
- **Rules**: each one statement a reviewer could verify, written as "when X, do Y, because Z". A
  rule earns its place by changing what an agent would build. A rule may name a `check`, the id of
  a function in the check registry that tests it on a subject; a rule without a check is still
  guidance, but nothing proves it yet. Every rule records its `source` (`seed`, `certification`
  or `gate`) and `since`, the pack version that introduced it.
- **Evidence kinds**: the machine-written results a game of this kind produces (`validate`,
  `walk`, `boot`, ...), so a certifier knows what to ask for.
- **Rubric**: the dimensions a model judge scores a finished game on. Each has a `pass` and a
  `fail` anchor that describe what a player or reviewer would actually see, never a quality word
  on its own.

A pack loads only if the contracts package accepts it and every check its rules name exists in the
registry and applies to the pack's engine. A pack with one bad reference is refused whole.

Packs today: `decision-story` (branching stories on the story engine) and `web-action` (small
browser action games).

## How a rule is proposed

Anyone, an agent included, may propose a rule. A proposal is a `pof.knowhow-proposal/1` file in
`proposals/`:

- `framework`: the pack it is for.
- `add.rule`: the rule, which must name a `check`. A rule that cannot be checked cannot be proven,
  so it cannot be proposed; write the check first.
- `fixture.pass` and `fixture.fail`: two JSON files, each a check subject (`text`, `fingerprint`,
  `ledger`, `files`), with paths relative to the proposal file. The pass fixture is something the
  rule allows; the fail fixture is something it forbids.
- `because`: what was seen that makes the rule worth having.

## How a proposal is judged

The gate runs the named check on both fixtures and accepts only when the pass fixture passes and
the fail fixture fails. A check that cannot tell the two apart says nothing about the rule, however
sensible the rule sounds. On accept, the rule is appended with `source: "gate"`, the pack's version
goes up by one patch, and the rule's `since` is that new version. The gate writes the file only
when asked to.

A refusal names its reason:

| Reason | Means |
|--------|-------|
| `invalid-proposal` | the proposal is malformed, its framework does not load, a fixture is missing or not a check subject, or the check does not apply to the pack's engine |
| `unknown-check` | the registry has no check by that id |
| `duplicate-rule` | the pack already has a rule with that id, or the same statement under another id |
| `pass-fixture-failed` | the check refuses what the rule allows; the findings say why |
| `fail-fixture-passed` | the check lets through what the rule forbids |

## The worked examples

`proposals/` holds one proposal of each outcome. Both stay unapplied, as teaching material and as
the gate's test inputs.

- `decision-story--branch-not-a-reskin.json` is accepted. It adds a rule that a new branch must
  differ from the story's other branches in goal, verb and place, proven with `fingerprint-unique`:
  the pass fixture is a fresh branch, and the fail fixture repeats an existing branch under a new
  title.
- `web-action--no-hype-copy.json` is refused with `fail-fixture-passed`. It tries to ban hype words
  with `editorial-tells`, which looks for rhetorical shapes rather than vocabulary, so the copy it
  should catch goes through. The fix is a new check, not a reworded rule.
