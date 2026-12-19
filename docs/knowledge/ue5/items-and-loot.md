# Items and loot: the item-DNA roller (affixes, coherence, mutation, evolution, breeding)

Harvested from `src/lib/item-dna/**`. The only importers are `src/stores/itemGenomeStore.ts` and
`src/lib/genome/genre-genome-templates.ts`, and nothing outside the legacy shell imports either of them, so this folder is
legacy-only. Sources are cited at commit `4c2bf1b4f`. `ID/` = `src/lib/item-dna/`.

These rules are engine-neutral. The weapon templates built on this model are in
[../genre-templates/README.md](../genre-templates/README.md). For the live loot design rules (drop tables, rarity bands, affix
pools) used by the catalog pipeline, see `src/lib/module-registry.ts` (module `arpg-loot`) and the loot catalog under
`src/lib/catalog/`.

## Rules

1. **Rarity sets the affix count.** The rarity order is Common, Uncommon, Rare, Epic, Legendary. An affix can roll only on items at
   or above its minimum rarity. (`ID/rules.ts:16-39`, `ID/rolling-engine.ts:19-21`)

   | Rarity | Affixes |
   |---|---|
   | Common | 0 |
   | Uncommon | 1-2 |
   | Rare | 3-4 |
   | Epic | 4-5 |
   | Legendary | 5-6 |
2. **Level scaling.** value × (1 + 0.1 × itemLevel), rounded to one decimal place. (`rules.ts:50-54`, `rolling-engine.ts:140`)
3. **Effective affix weight.** Rolls are drawn without replacement. (`rolling-engine.ts:36-56`, `rules.ts:97`)
   - **On-axis affix:** base × (0.5 + 2.5 × geneWeight) × (1 + 0.5 × matching tags) × (1 + 0.15 × evolutionTier), where the
     evolution term applies only if one of the gene's dominant tags matches.
   - **Off-axis affix:** base × 0.3.
4. **Mutation.** Each slot mutates with probability mutationRate, up to maxMutations. A *wild* mutation picks any affix uniformly.
   A normal mutation picks, by weight, from the axes other than the dominant one. Defaults: rate 0.08, max 1, wild off.
   (`rolling-engine.ts:94-120`, `ID/defaults.ts:24`)
5. **Coherence and the god roll.** Coherence is the share of affixes on the dominant axis. A *god roll* needs coherence of at least
   0.85 and the maximum affix count for the rarity. The dominant axis is the one with the largest weight; on a tie, the later axis
   wins. (`rules.ts:63-75`, `rolling-engine.ts:146-149,330-334`)
6. **Evolution tiers from use.** Each tier's bonus is added to the dominant gene, capped at 1.0. A tier is never lost.
   (`rules.ts:88-117`, `rolling-engine.ts:216-255`)

   | XP | Tier | Bonus |
   |---|---|---|
   | 100 | Awakened | +0.05 |
   | 500 | Empowered | +0.10 |
   | 2000 | Ascended | +0.15 |
7. **Breeding two genomes.** (`rolling-engine.ts:183-202`)
   - Each axis blends wA·b + wB·(1 − b), with b between 0.3 and 0.7, plus noise of ±0.05, capped at 1.
   - The child's tags are the union of both parents' tags.
   - There is a 15 % chance of a crossover bonus of 0.10-0.25.
8. **Defaults and simulation.** (`defaults.ts:23,90`, `rolling-engine.ts:300,389`)
   - A new genome starts at 0.25 on each of the four axes.
   - A sanitized tier is clamped to 0-3.
   - The roll simulation uses a coherence histogram with 10 buckets.
   - If the total weight is zero, each axis is predicted at 0.25.
