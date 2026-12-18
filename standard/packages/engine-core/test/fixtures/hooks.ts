/** The sample game's hooks module: one typed hook, `tremor`, that may stun each target. */
import { z } from 'zod';
import type { BattleEvent, HookRegistry } from '../../src/index.ts';

export const TremorArgs = z.strictObject({ chance: z.number().int().min(0).max(100) });

export function registerSampleHooks(registry: HookRegistry): void {
  registry.registerHook<z.infer<typeof TremorArgs>>(
    'tremor',
    (ctx, args) => {
      const state = ctx.state;
      const events: BattleEvent[] = [];
      for (const uid of ctx.targets) {
        const u = state.units.find((x) => x.uid === uid);
        if (u === undefined || u.hp <= 0) continue;
        if (ctx.draw('stun') * 100 < args.chance) {
          u.statuses = u.statuses.filter((s) => s.id !== 'stunned').concat({ id: 'stunned', turns: 1, source: ctx.actor });
          events.push({ kind: 'statusApplied', source: ctx.actor, target: uid, status: 'stunned', turns: 1 });
        }
      }
      return { state, events };
    },
    { args: TremorArgs },
  );
}
