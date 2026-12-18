/** The v1 seat adapters by CLI. grok / muse / agy have no adapter yet and are refused at start. */
import { claudeSeat } from '@/lib/council/seats/claude';
import { codexSeat } from '@/lib/council/seats/codex';
import type { SeatAdapters } from '@/lib/council/seats/types';

export function defaultSeatAdapters(): SeatAdapters {
  return { claude: claudeSeat(), codex: codexSeat() };
}
