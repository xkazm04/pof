'use client';

/**
 * Pieces of the Casting page: the character avatar (its first art image, else initials), the art viewer
 * (a large image + thumbnails), the status words, and the rounds section (open round, waiting state, history).
 */
import { useState } from 'react';
import { gatedPost } from '@/components/workroom/gate';
import { useKeptText } from '@/components/workroom/keptText';
import type { CastRequest, CastingCharacter } from '@/lib/voice/castingTypes';
import type { CastingView } from '@/lib/voice/castingView';
import { useVoiceApi } from './voiceApi';
import { OpenRound, PastRound } from './castingRoundPanel';

export const initials = (title: string) => title.replace(/\(.*\)/, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');

/**
 * The word under a character in a selector: a round that waits for the owner's verdicts (said first, also for a
 * character who is already cast, with which voice), cast, rounds so far, or nothing yet.
 */
export function statusWord(c: Pick<CastingCharacter, 'cast' | 'castName' | 'open' | 'rounds' | 'asked'>): { word: string; tone: 'ok' | 'warn' | 'muted' } {
  const cast = c.cast ? ` · cast: ${c.castName ?? 'a voice'}` : '';
  if (c.open) return { word: `your verdicts${cast}`, tone: 'warn' };
  if (c.asked) return { word: `voices asked for${cast}`, tone: 'muted' };
  if (c.cast) return { word: 'cast', tone: 'ok' };
  if (c.rounds) return { word: `${c.rounds} round${c.rounds === 1 ? '' : 's'}`, tone: 'muted' };
  return { word: 'not started', tone: 'muted' };
}

export function Avatar({ c, size, ring }: { c: Pick<CastingCharacter, 'id' | 'title' | 'hasArt'>; size: number; ring?: boolean }) {
  const { castingArt } = useVoiceApi();
  const box = { width: size, height: size, borderRadius: '50%', flex: 'none' as const, border: `${ring ? 2 : 1}px solid ${ring ? 'var(--accent)' : 'var(--line)'}`, overflow: 'hidden' as const };
  return c.hasArt
    // eslint-disable-next-line @next/next/no-img-element -- a served local file
    ? <img src={castingArt(c.id, 0)} alt="" style={{ ...box, objectFit: 'cover', background: 'var(--surface)' }} />
    : <span aria-hidden style={{ ...box, display: 'grid', placeItems: 'center', background: 'var(--tint)', color: 'var(--ink)', fontFamily: 'var(--font-label)', fontSize: size * 0.36, fontWeight: 700 }}>{initials(c.title)}</span>;
}

export function ArtViewer({ v, height }: { v: CastingView; height: number }) {
  const { castingArt } = useVoiceApi();
  const [n, setN] = useState(0);
  if (v.art.length === 0) {
    return <div style={{ height: 90, display: 'grid', placeItems: 'center', border: '1px dashed var(--line)', borderRadius: 8, fontSize: 14, color: 'var(--ink-3)', padding: 12, textAlign: 'center' }}>No art yet: add it to games/gtai/voice/casting/art.json</div>;
  }
  return (
    <figure style={{ margin: 0, display: 'grid', gap: 6 }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a served local file */}
      <img src={castingArt(v.characterId, n)} alt={v.art[n]?.label ?? v.title} data-testid="casting-art"
        style={{ width: '100%', height, objectFit: 'contain', borderRadius: 8, background: 'var(--surface)', border: '1px solid var(--line)' }} />
      <figcaption style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        {v.art.length > 1 && v.art.map((a) => (
          <button key={a.n} type="button" className="focus-ring" onClick={() => setN(a.n)} aria-label={`Show ${a.label}`} aria-pressed={a.n === n}
            style={{ padding: 0, border: `${a.n === n ? 2 : 1}px solid ${a.n === n ? 'var(--accent)' : 'var(--line)'}`, borderRadius: 4, background: 'none', cursor: 'pointer', lineHeight: 0 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- thumbnail of a served local file */}
            <img src={castingArt(v.characterId, a.n)} alt="" style={{ width: 56, height: 36, objectFit: 'cover', borderRadius: 3 }} />
          </button>
        ))}
        <span style={{ fontSize: 14, color: 'var(--ink-3)', flex: '1 1 160px' }}>{v.art[n]?.label}</span>
      </figcaption>
    </figure>
  );
}

/**
 * The owner asks for voices (no round open), from the Casting page and the Hall. `base` = `/api/games/<id>/voice` of
 * the game whose voices these are. It starts nothing: the request waits for an agent.
 */
export function AskForVoices({ base, characterId, request, gate, onChanged }: {
  base: string; characterId: string; request: CastRequest | { direction?: string | null; askedAt?: string | number } | null | undefined;
  gate: string | null; onChanged: () => void;
}) {
  const [words, setWords, clearSent] = useKeptText(`ask:${base}:${characterId}`);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (body: { direction?: string; takeBack?: boolean }) => {
    setSending(true);
    const typed = words;
    const r = await gatedPost(`${base}/casting/request`, { characterId, ...body }, `${base}/gate`, gate);
    setSending(false);
    setError(r.ok ? null : r.error);
    if (!r.ok) return;
    if (body.direction) clearSent(typed);
    onChanged();
  };
  const button = { font: 'inherit', fontSize: 15, padding: '6px 14px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--tint)', color: 'var(--ink)', cursor: 'pointer' };
  const small = { margin: 0, fontSize: 14, color: 'var(--ink-3)' };
  return (
    <div data-testid="casting-ask" style={{ display: 'grid', gap: 8, padding: 12, border: '1px solid var(--line)', borderRadius: 8 }}>
      {request ? (
        <p role="status" data-testid="casting-asked" style={{ margin: 0, fontSize: 15, color: 'var(--ink)' }}>
          Voices asked for on {new Date(request.askedAt ?? 0).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.
          {request.direction ? ` Your words: “${request.direction}”` : ' No direction given.'}
        </p>
      ) : null}
      <textarea className="focus-ring" rows={2} aria-label="Direction for the voices" value={words} onChange={(e) => setWords(e.target.value)}
        placeholder={request ? 'A new direction, in your words…' : 'A direction, in your words (optional)…'}
        style={{ font: 'inherit', fontSize: 15, padding: 8, borderRadius: 6, border: '1px solid var(--line)', background: 'transparent', color: 'var(--ink)' }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="focus-ring" style={button} disabled={!gate || sending || (!!request && !words.trim())}
          onClick={() => void send({ direction: words.trim() || undefined })}>{request ? 'Change the direction' : 'Ask for voices'}</button>
        {request ? <button type="button" className="focus-ring" style={button} disabled={!gate || sending} onClick={() => void send({ takeBack: true })}>Take back</button> : null}
        <span style={small}>An agent prepares the voices; nothing is generated by this click.</span>
      </div>
      {error ? <p role="alert" style={small}>Not sent: {error}</p> : null}
    </div>
  );
}

export function CastingRounds({ v, gate, onChanged }: { v: CastingView; gate: string | null; onChanged: () => void }) {
  const names = new Map(v.rounds.flatMap((r) => r.candidates.map((c, i) => [c.voice.id, `R${r.round.roundNo} #${i + 1} ${c.candidate.label}`] as const)));
  const { base } = useVoiceApi();
  const lineageName = (id: string) => names.get(id) ?? null;
  const open = v.rounds.find((r) => r.round.status === 'open');
  const past = v.rounds.filter((r) => r.round.status !== 'open').reverse();
  const note = { margin: 0, fontSize: 15, color: 'var(--ink-3)', padding: 12, border: '1px dashed var(--line)', borderRadius: 8 };
  return (
    <div style={{ display: 'grid', gap: 16, alignContent: 'start', minWidth: 0 }}>
      {v.rounds.length === 0 && <p data-testid="casting-empty" style={note}>No rounds yet.</p>}
      {!open && past.length > 0 && !v.cast && <p data-testid="casting-waiting" role="status" style={note}>Round {past[0].round.roundNo} is submitted with nobody cast. The next round is the agent&apos;s move; it appears here on its own.</p>}
      {!open && <AskForVoices key={v.characterId} base={base} characterId={v.characterId} request={v.request} gate={gate} onChanged={onChanged} />}
      {open && v.cast && <p data-testid="casting-open-cast" role="status" style={note}>Round {open.round.roundNo} waits for your verdicts. {v.cast.name} stays cast until you cast another voice.</p>}
      {open && <OpenRound key={open.round.id} r={open} gate={gate} onChanged={onChanged} lineageName={lineageName} />}
      {past.map((r) => <PastRound key={r.round.id} r={r} lineageName={lineageName} />)}
    </div>
  );
}
