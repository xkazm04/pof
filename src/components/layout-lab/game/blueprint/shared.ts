import type { ReactNode } from 'react';
import type { BuiltInGameId as GameId } from '@/lib/games/types';
import type { CastData, CastPerson } from '@/lib/games/blueprint/cast';
import type { SheetAddress } from '../voice/voiceRoomParam';

export interface CastProps {
  data: CastData;
  game: GameId;
  address: SheetAddress;
  open: (address: SheetAddress) => void;
  href: (address: SheetAddress) => string;
  onSaved: (person: CastPerson) => void;
  evidence: (catalog: string, entity: string) => void;
  tools: ReactNode;
}
