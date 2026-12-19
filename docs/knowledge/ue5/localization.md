# Localization: string QA, pseudo-locale, budgets, source hazards

Harvested from `src/lib/localization/**`. Sources are cited at commit `4c2bf1b4f`. `LO/` = `src/lib/localization/`.

**Liveness.** `src/app/api/localization-pipeline/route.ts` imports `definitions`, `project-source`, `qa-engine`, `scan-engine` and
`translation-engine` (and, through them, `hash` and `fixtures`). Entries from those files are a snapshot, so read the live file.
Only legacy code imports `pseudo-locale`, `readiness` and `extract`.

Tags: **[UE]** UE5-specific, **[N]** engine-neutral.

## Translation QA (`qa-engine.ts`, `definitions.ts`)

1. **[N] Severities and the ship gate** (`LO/definitions.ts:149-191`, `LO/qa-engine.ts:282`):
   - Critical: placeholder parity, empty target.
   - Warning: number parity, untranslated, glossary.
   - Info: whitespace.

   Critical and warning both block shipping. A locale is ready when it has at least one entry and no blocking findings. Placeholder
   parity is critical because a missing `FText::Format` argument crashes.
2. **[N] Placeholders** are `{...}` tokens compared as multisets, so a repeated token is counted each time it appears.
   (`qa-engine.ts:30,47-64,138`)
3. **[N] Numbers** are digit runs compared after stripping `.` and `,`, so `1,000.00` and `1.000,00` count as equal. (`:32,39-41`)
4. **[N] Untranslated.** The target equals the source (ignoring case), and none of these apply:
   - the source is 1 character long;
   - the source is only digits or punctuation;
   - the glossary explains it (do-not-translate, or the approved translation equals the source).

   (`:69-93,175-189`)
5. **[N] Empty and whitespace.** An empty target skips every other check. Leading or trailing spaces, two or more spaces in a row, or
   any tab is flagged. (`:130-135,192`)
6. **[N] Thresholds.** Detection confidence floor 0.7. Auto-apply review gate 0.85. Default targets: de, fr, es, ja, zh-Hans.
   (`LO/definitions.ts:99,106,112`)
7. **[N] Expansion factor per locale:**
   - de 1.35
   - ru and pl 1.3
   - fr and es 1.25
   - pt-BR, it, ar and tr 1.2
   - ko 0.7, ja 0.6, zh-Hans 0.5

   ru, pl and ar have complex plurals. ar is right-to-left. (`LO/definitions.ts:16-30`)

## Pseudo-locale (`pseudo-locale.ts`, legacy-only)

8. **[N] Expansion depends on source length**, because short strings grow the most:

   | Source length | Multiplier |
   |---|---|
   | ≤ 10 | 2.0 |
   | ≤ 20 | 1.8 |
   | ≤ 30 | 1.6 |
   | ≤ 70 | 1.4 |
   | longer | 1.3 |

   Compute the projected length in integer tenths (15 × 1.8 = 27, not 27.000…1). The tag is `qps-ploc` and the padding character
   is `~`. Wrap the string in `[ ]` and accent its letters, but never touch `{}` or `<>` tokens. (`:14-38,53-61`)

## Character budgets per UI surface (`readiness.ts`, legacy-only)

9. **[N] Budgets** (`:28-42`):

   | Surface | Characters |
   |---|---|
   | Button, stat label | 16 |
   | UI label, menu title, ability name | 24 |
   | Item name | 32 |
   | Quest title | 40 |
   | Notification | 48 |
   | Description, tooltip, dialogue, tutorial | none (text reflows) |

10. **[UE] Readiness verdicts** (`:45,88,96-108,134`):
    - *Overflow*: the projected length exceeds the budget.
    - *Near budget*: the source already uses 85 % or more of its budget.
    - *Bypasses the catalogue*: the string is not `NSLOCTEXT`, `LOCTEXT` or a string table.

    Triage order: overflow, then unbudgeted, then fits, then reflow.

## Scanning UE source (`scan-engine.ts`, `extract.ts`, `hash.ts`)

11. **[UE] Context detection.** The first matching regex wins. Confidence ranges from AbilityName 0.95 down to a generic
    `SetText|Label` match at 0.6, and unknown scores 0.3. Below 0.5, the declared context wins. (`scan-engine.ts:24-48,253`)
12. **[UE] Source hazards** (`scan-engine.ts:100-188`):

    | Severity | Hazard |
    |---|---|
    | Critical | Concatenation: `+` used with `FString` or `TEXT(` |
    | Warning | Expansion: over 20 characters in a button, UI label or stat label (German ×1.35) |
    | Warning | An idiom from the list |
    | Warning | Plural: `\d+ (second\|minute\|hour\|day\|item\|point\|enemy)s?` |
    | Info | Number formatting |
    | Info | Tooltip over 40 characters |
13. **[N] Loc key format.** The first 4 words of the source in PascalCase, then `_`, then 4 base-36 characters of a djb2 hash. Never
    change the hash, because changing it renames every existing key. (`LO/scan-engine.ts:78-87`, `LO/hash.ts:11-17`)
14. **[UE] String tables.** One row per key and source pair. The same key with a different source is a `[KEY COLLISION]`. A string
    is translatable unless it is already `LOCTEXT` or `NSLOCTEXT`. (`scan-engine.ts:332,378-401`)
15. **[UE] Account for every literal.** Each literal is either a translation unit or one of the excluded classes: log, metadata,
    loc-key, include, fragment, unclassified. Literals seen = units + excluded. `UE_LOG`, `checkf` and `UPROPERTY(...)` metadata are
    excluded. (`extract.ts:6-16,37-63`)
16. **[N] Mock translation confidence.** Glossary do-not-translate 1.0, glossary 0.98, database hit 0.85-0.95, automatic 0.6-0.8.
    A UI string longer than source × expansion × 1.1 raises an expansion warning. Quality = mean confidence × 100.
    (`translation-engine.ts:79-104,162`)
