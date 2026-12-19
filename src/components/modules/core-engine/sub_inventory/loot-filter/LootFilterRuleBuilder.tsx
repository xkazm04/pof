'use client';

import { useMemo } from 'react';
import { ListFilter, Eye, FileCode } from 'lucide-react';
import { useActiveRuleset } from '@/stores/lootFilterStore';
import { ACCENT } from '@/lib/seed-data/sub_inventory/data';
import { useInventoryItems } from '@/hooks/useInventoryItems';
import { evaluateRuleset } from '@/lib/loot-filter/engine';
import { analyzeRuleset } from '@/lib/loot-filter/impact';
import { BlueprintPanel, SectionHeader } from '../../unique-tabs/_design';
import { RulesetToolbar } from './RulesetToolbar';
import { RuleList } from './RuleList';
import { LivePreview } from './LivePreview';
import { ExportPanel } from './ExportPanel';
import { useEvaluationDelta } from './useEvaluationDelta';

/**
 * Loot Filter Rule Builder — ordered Show/Hide/Highlight rules keyed on rarity,
 * type, subtype, and affix axis, previewed live against the item catalog and
 * exported to UE as a DataTable through the catalog pipeline.
 */
export function LootFilterRuleBuilder() {
  const ruleset = useActiveRuleset();
  // DUMMY_ITEMS ∪ catalogStore items (catalog entries win on id collision).
  const previewItems = useInventoryItems();

  const evaluation = useMemo(() => evaluateRuleset(previewItems, ruleset), [previewItems, ruleset]);
  const impact = useMemo(() => analyzeRuleset(previewItems, ruleset.rules), [previewItems, ruleset.rules]);
  const delta = useEvaluationDelta(evaluation);

  return (
    <div className="space-y-3">
      <RulesetToolbar active={ruleset} accent={ACCENT} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <BlueprintPanel color={ACCENT} className="p-3">
          <SectionHeader label="Rules" color={ACCENT} icon={ListFilter} />
          <RuleList rulesetId={ruleset.id} rules={ruleset.rules} impact={impact} accent={ACCENT} />
        </BlueprintPanel>

        <BlueprintPanel color={ACCENT} className="p-3">
          <SectionHeader label={`Live Preview · ${previewItems.length} drops`} color={ACCENT} icon={Eye} />
          <LivePreview evaluation={evaluation} delta={delta} accent={ACCENT} />
        </BlueprintPanel>
      </div>

      <BlueprintPanel color={ACCENT} className="p-3">
        <SectionHeader label="Export to Unreal" color={ACCENT} icon={FileCode} />
        <ExportPanel ruleset={ruleset} accent={ACCENT} />
      </BlueprintPanel>
    </div>
  );
}
