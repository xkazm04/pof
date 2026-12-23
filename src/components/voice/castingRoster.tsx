'use client';

/**
 * The Casting page layout ("Roster", the owner's pick 2026-11-06 over Dossier and Spotlight): a sticky sidebar lists the cast grouped by role (Lead, Souls, Bosses, Cast) with
 * avatars and status; the main column opens with a compact header (art left, name + role + bible sections as
 * small cards right) and then the rounds as a striped list.
 */
import { Tooltip } from '@/components/ui/Tooltip';
import { TONE } from '@/components/workroom/tone';
import { CASTING_GROUPS, type CastingCharacter } from '@/lib/voice/castingTypes';
import type { CastingView } from '@/lib/voice/castingView';
import { openCasting } from './voiceAddress';
import { useCastingDemand } from './voiceRoomData';
import { CastingDemandPanel } from './castingDemandPanel';
import { parseBible, BibleItems } from './castingBibleText';
import { ArtViewer, Avatar, CastingRounds, statusWord } from './castingParts';
import layout from './castingRoster.module.css';

function Roster({ characters, current, noLines }: { characters: CastingCharacter[]; current: string | null; noLines: ReadonlySet<string> }) {
  return (
    <nav aria-label="Characters to cast" className={layout.list}>
      {CASTING_GROUPS.map((g) => {
        const list = characters.filter((c) => c.group === g);
        if (!list.length) return null;
        return (
          <div key={g} style={{ display: 'grid', gap: 2 }}>
            <span style={{ fontFamily: 'var(--font-label)', fontSize: 14, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', padding: '0 8px 4px' }}>{g}</span>
            {list.map((c) => {
              const on = c.id === current;
              const s = statusWord(c);
              return (
                <Tooltip key={c.id} content={noLines.has(c.id) ? 'Cast, but speaks no present quest line' : null}>
                <button type="button" className="focus-ring" data-testid="casting-pick" data-character={c.id} aria-current={on ? 'page' : undefined} onClick={() => openCasting(c.id)}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px', borderRadius: 6, border: 'none', cursor: 'pointer', textAlign: 'left',
                    background: on ? 'var(--tint)' : 'transparent', boxShadow: on ? 'inset 3px 0 0 var(--accent)' : 'none' }}>
                  <Avatar c={c} size={30} ring={on} />
                  <span style={{ minWidth: 0, display: 'grid' }}>
                    <span style={{ fontSize: 15, fontWeight: on ? 700 : 500, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.title.replace(/\s*\(.*\)/, '')}</span>
                    <span style={{ fontSize: 14, color: s.tone === 'muted' ? 'var(--ink-3)' : TONE[s.tone] }}>{s.word}{noLines.has(c.id) && <span data-testid="casting-zero-lines"> · 0 lines</span>}</span>
                  </span>
                </button>
                </Tooltip>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

export function CastingRoster({ v, characters, current, gate, onChanged }: {
  v: CastingView | null; characters: CastingCharacter[]; current: string | null; gate: string | null; onChanged: () => void;
}) {
  const sections = parseBible(v?.bibleExcerpt ?? null);
  const { read } = useCastingDemand();
  const demand = read.kind === 'ready' ? read.data.demand : null;
  const noLines = new Set((demand?.castWithoutLines ?? []).map((c) => c.characterId));
  return (
    <div style={{ display: 'grid', gap: 18 }}>
    <CastingDemandPanel demand={demand} castable={new Set(characters.map((c) => c.id))} />
    <div data-testid="casting-roster" style={{ display: 'flex', flexWrap: 'wrap', gap: 28, alignItems: 'flex-start' }}>
      <div className={layout.side}><Roster characters={characters} current={current} noLines={noLines} /></div>
      {!v ? <p style={{ color: 'var(--ink-3)', fontSize: 15 }}>Pick a character from the roster.</p> : (
        <div style={{ flex: '999 1 520px', display: 'grid', gap: 24, minWidth: 0 }}>
          <header style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 20, alignItems: 'start' }}>
            <ArtViewer v={v} height={260} />
            <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
              <div>
                <h2 style={{ margin: 0, fontFamily: 'var(--font-label)', fontSize: 26, color: 'var(--ink)' }}>{v.title}</h2>
                <p style={{ margin: '2px 0 0', fontSize: 15, color: 'var(--ink-3)' }}>{v.role || 'no role recorded'}{v.cast ? ` · cast: ${v.cast.name}` : ''}</p>
              </div>
              <div style={{ display: 'grid', gap: 10, maxHeight: 300, overflow: 'auto' }}>
                {sections.map((s) => (
                  <section key={s.title} style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid var(--line)' }}>
                    <h3 style={{ margin: '0 0 6px', fontFamily: 'var(--font-label)', fontSize: 14, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--accent)' }}>{s.title}</h3>
                    <BibleItems items={s.items} />
                  </section>
                ))}
              </div>
            </div>
          </header>
          <CastingRounds v={v} gate={gate} onChanged={onChanged} />
        </div>
      )}
    </div>
    </div>
  );
}
