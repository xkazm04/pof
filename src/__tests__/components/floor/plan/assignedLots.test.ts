import { expect, it } from 'vitest';
import { buildPlanModel } from '@/components/floor/plan/model';
import type { FloorL0, FloorL0Area } from '@/lib/floor/types';

it('keeps the assigned lot when new data adds a room without a lot', () => {
  const measured: FloorL0Area = {
    id: 'crafting-materials', label: 'Crafting materials', group: 'equipment',
    state: 'measured', metrics: [{ label: 'materials', value: 4 }],
  };
  const readPlan = (areas: FloorL0Area[]) => {
    const l0: FloorL0 = {
      gameId: 'workshop', asOf: '2026-12-29T12:00:00Z', meta: { title: 'Workshop' },
      groups: [{ id: 'equipment', label: 'Equipment', order: 0 }],
      areas, structure: { source: 'agent', reason: 'Reserve a place for tools' },
      hall: {
        pendingDecisions: { state: 'no-source', note: 'No decisions recorded' },
        workingAgents: { state: 'measured', value: 0, source: 'work log' },
      },
    };
    return buildPlanModel(l0).plan.rooms;
  };
  const [{ x, y }] = readPlan([measured]);
  const lot = { x, y };
  const tools: FloorL0Area = {
    id: 'tools', label: 'Tools', group: 'equipment', state: 'proposed', metrics: [], lot,
  };

  expect(readPlan([tools]).find((room) => room.id === tools.id)).toMatchObject(lot);
  const expanded = readPlan([tools, measured]);
  expect(expanded.find((room) => room.id === measured.id)).toBeDefined();
  expect(expanded.find((room) => room.id === tools.id)).toMatchObject(lot);
});
