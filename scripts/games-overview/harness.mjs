import { mkdirSync, writeFileSync } from 'node:fs';

// Generate an ignored Next page only on a development checkout.
// Fixture volume is supplied by browser interception, never by a product query parameter.
const dir = 'src/app/blueprint-harness';
mkdirSync(dir, { recursive: true });
writeFileSync(dir + '/page.tsx', `
'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Surface } from '@/components/layout-lab/game/blueprint/Blueprint';
import { useRecords } from '@/components/layout-lab/game/blueprint/useRecords';
import type { SheetAddress } from '@/components/layout-lab/game/voice/voiceRoomParam';
import { ProjectFacts } from '@/components/layout-lab/game/operations/ProjectFacts';
import { GAMES } from '@/lib/games/registry';
import type { GameId } from '@/lib/games/types';
import { LIGHT } from '@/components/layout-lab/theme';
import { labFontVars } from '@/components/layout-lab/fonts';

export default function Harness() {
  const name = useSearchParams().get('state');
  const [game, changeGame] = useState<GameId>(name === 'overview' ? 'pof' : 'gtai');
  const [address, setAddress] = useState<SheetAddress | null>(name === 'overview' ? null :
    name === 'group' ? { group: 'prologue' } : name === 'sheet' ? { character: 'rivet', sheet: 'lore' } : {});
  const records = useRecords();
  return <div data-lab-root="" data-theme="blueprint" className={labFontVars}
    style={{ display:'flex', flexDirection:'column', height:'100dvh', overflow:'hidden' }}>
    <style>{'nextjs-portal {display:none}'}</style>
    <Surface game={game} changeGame={changeGame} records={records} tab={address ? 'cast' : 'overview'}
      address={address ?? {}} open={setAddress} up={() => setAddress({})}
      operations={<ProjectFacts game={GAMES[game]} t={LIGHT}/>}/>
  </div>;
}
`);
