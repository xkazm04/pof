'use client';

import { Lbl } from '@/components/layout-lab/ui/controls';
import { StaticStepFrame } from './StaticStepFrame';
import { CliProduce } from './shared/CliProduce';
import { DataTable } from '@/components/layout-lab/ui/DataTable';
import { ITEM_ATTR_SCHEMA } from './itemsSteps';
import type { StepProps } from './stepProps';

const PEERS = [['Steel Saber', '31'], ['Worn Greatsword', '46'], ['Guard\'s Blade', '29'], ['Iron Mace', '38']];

/** Items · Attributes. View: the recorded table (persisted) | reference weapons + schema. Produce: CLI fills the mix. */
export function ItemAttributes({ t, entity, step }: StepProps) {
  return (
    <StaticStepFrame t={t} entity={entity} step={step} panels={({ art, runProduce }) => {
      const vals = (art?.data?.stats ?? {}) as Record<string, string | number>;
      return [
        {
          label: 'Attribute table',
          node: (
            <DataTable
              t={t}
              columns={ITEM_ATTR_SCHEMA.map((a) => ({ key: a.key, unit: a.unit }))}
              values={vals}
              header={['Attribute', 'Value']}
              caption={<>Recorded by Produce · type <span style={{ color: t.ink }}>Weapon</span></>}
            />
          ),
        },
        {
          label: 'Reference weapons · schema',
          node: (
            <div style={{ display: 'grid', gap: 12 }}>
              <Lbl t={t}>Damage of four fixed examples</Lbl>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {PEERS.map(([n, dmg]) => (
                  <span key={n} className={t.fontMono} style={{ fontSize: 14, padding: '5px 10px', border: `1px solid ${t.line}`, borderRadius: t.glass ? 6 : 0, color: t.muted }}>{n} · <span style={{ color: t.text }}>{dmg}</span></span>
                ))}
              </div>
              <span style={{ fontSize: 14, color: t.muted, lineHeight: 1.55 }}>
                The fields are the Weapon schema kept in this app. Nothing here is read from the UE project, so a field added there has to be added here too.
              </span>
            </div>
          ),
        },
        {
          label: 'Produce',
          node: (
            <CliProduce t={t} label="Produce attribute mix" rows={3}
              note="Stub: records the Weapon schema's default values in the pipeline store — nothing is written to the UE Weapon row."
              buildPrompt={(dir) => `Fill the Weapon attributes for ${entity.name} from its brief + peers (${PEERS.map((p) => p[0]).join(', ')}). ${dir}`}
              onComplete={runProduce} />
          ),
        },
      ];
    }} />
  );
}
