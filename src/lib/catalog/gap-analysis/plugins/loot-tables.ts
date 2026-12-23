import { asLootBinding, lootTierOf } from '@/lib/loot/economy';
import { register } from './registry';

register('loot-tables', {
  // Every field of a loot table is unique or a number: the tier its drop chance puts it in is what the
  // catalog divides into, by the rule the economy lint groups its peers with.
  dimensions: ['lootTier'],
  derived: {
    lootTier: (data) => {
      const binding = asLootBinding(data);
      return binding ? lootTierOf(binding.dropChance) : null;
    },
  },
  summarize: (data: unknown): string => {
    const d = data as { [key: string]: unknown };
    const dropChance = d['dropChance'] != null ? `p ${d['dropChance']}` : null;
    return [d['archetypeName'], dropChance].filter(Boolean).join(' · ');
  },
});
