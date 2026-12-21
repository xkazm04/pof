/**
 * "You are here": the drafted plan in miniature with the open room marked (the prototype's `l1.js` `planSvg`). The
 * rooms come from the plan package's draft, so the miniature is the plan, not a second layout of it. A room is solid
 * when measured or partial, outlined otherwise; a click goes to that room (or the Hall).
 */
import { CW, type Plan } from '../../plan/draft';
import { isAreaMeasured } from '@/lib/floor/states';
import s from './rail.module.css';

const PAD = 0.35;

export function PlanLocator({ plan, current, onRoom, onHall }: {
  plan: Plan;
  current: string;
  onRoom?: (id: string) => void;
  onHall?: () => void;
}) {
  const b = plan.bounds();
  const h = plan.hall;
  const box = [b.x0 * CW - PAD, b.y0 - PAD, (b.x1 - b.x0) * CW + 2 * PAD, b.y1 - b.y0 + 2 * PAD].join(' ');
  return (
    <svg className={s.plan} viewBox={box} role="img" aria-label="Where this room sits in the building" data-testid="room-locator">
      <rect className={s.lpHall} x={h.x * CW + 0.06} y={h.y + 0.06} width={h.w * CW - 0.12} height={h.h - 0.12} rx={0.16} onClick={onHall}>
        <title>The hall</title>
      </rect>
      {plan.rooms.map((r) => (
        <rect
          key={r.id}
          data-wing={r.group}
          data-solid={isAreaMeasured(r.s.state) ? '' : undefined}
          aria-current={r.id === current ? 'location' : undefined}
          className={s.lpRoom}
          x={r.x * CW + 0.08}
          y={r.y + 0.08}
          width={r.w * CW - 0.16}
          height={r.h - 0.16}
          rx={0.12}
          onClick={onRoom ? () => onRoom(r.id) : undefined}
        >
          <title>{r.s.label}</title>
        </rect>
      ))}
    </svg>
  );
}
