/** The game's Voice page, opened from a record so that it leads back to it. */
import { voiceHref } from '@/components/voice/voiceAddress';
import type { DeskContext } from './L2Page';

export const voicePageOf = (ctx: DeskContext): string =>
  voiceHref({ gameId: ctx.gameId, from: { layer: 'item', room: ctx.room, kind: ctx.page.item.kind, key: ctx.page.key } });
