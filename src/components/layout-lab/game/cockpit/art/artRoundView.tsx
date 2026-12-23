'use client';

/**
 * One art round: the image grid with keep/drop + comment per image, ONE submit for the round (changed images
 * only, carrying the human-gate token in `x-voice-gate`; no token = Submit disabled with the reason), and a
 * large view (`ui/Modal`) on click that carries the same toggles.
 */
import { useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { Button } from '@/components/layout-lab/ui/Button';
import type { ArtRound } from '@/lib/games/art/artTypes';
import { postArtVerdicts, type GateState } from '../cockpitData';
import { CockpitGateNote } from '../cockpitGateNote';
import { ArtImageCard, ArtVerdictToggles } from './artImageCard';
import { artSubmitBody, commentOnly, initialArtDraft, judgedCount, setArtComment, toggleArtVerdict, type ArtAnswer } from './artDraft';
import { useCockpitDraft } from '../cockpitDraft';

const NO_ANSWER: ArtAnswer = { comment: '' };

export function ArtRoundView({ gameId, round, gate, onSubmitted }: { gameId: string; round: ArtRound; gate: GateState; onSubmitted: () => void }) {
  const saved = useMemo(() => initialArtDraft(round), [round]);
  const { draft, setDraft, sent } = useCockpitDraft<ArtAnswer>(`pof:art-draft:${gameId}:${round.round}`, saved, NO_ANSWER);
  const [large, setLarge] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const body = useMemo(() => artSubmitBody(round, draft), [round, draft]);
  const pending = commentOnly(round, draft);
  const open = round.images.find((im) => im.id === large);

  const submit = () => {
    if (body.verdicts.length === 0 || !gate.token) return;
    setBusy(true); setError(null);
    void postArtVerdicts(gameId, body, gate.token).then((r) => {
      setBusy(false);
      if (!r.ok) { setError(r.error); return; }
      sent(body.verdicts.map((v) => v.id));
      onSubmitted();
    });
  };

  return (
    <div data-testid="art-round" style={{ display: 'grid', gap: 'var(--lab-s3)', minWidth: 0 }}>
      <header style={{ display: 'grid', gap: 'var(--lab-s1)' }}>
        <h3 style={{ margin: 0, fontSize: 'var(--lab-fs-lg)', color: 'var(--lab-ink-deep)' }}>{round.title ?? round.round}</h3>
        {round.problems.length > 0 && <span data-testid="art-problems" style={{ fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-warn)' }}>Not read: {round.problems.join(' · ')}</span>}
      </header>
      <div data-testid="art-submit-bar" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--lab-s3)', padding: 'var(--lab-s2) 0', borderBottom: '1px solid var(--lab-line)' }}>
        <span style={{ fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-ink-deep)' }}>{judgedCount(round, draft)} of {round.images.length} judged</span>
        <span style={{ fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-muted)' }}>
          {body.verdicts.length === 0 ? 'nothing new to send' : `${body.verdicts.length} new or changed`}
          {pending > 0 ? ` · ${pending} commented without keep/drop (not sent)` : ''}
        </span>
        <CockpitGateNote gate={gate} />
        <Button variant="accent" disabled={body.verdicts.length === 0 || busy || !gate.token} onClick={submit} data-testid="art-submit" style={{ marginLeft: 'auto' }}>
          {busy ? 'Sending…' : 'Submit the round'}
        </Button>
      </div>
      {error && <InlineErrorRetry message={`art verdicts not saved (${error})`} onRetry={submit} onDismiss={() => setError(null)} />}
      {round.images.length === 0
        ? <p style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-muted)' }}>This round folder holds no images.</p>
        : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 'var(--lab-s3)' }}>
            {round.images.map((im) => (
              <ArtImageCard key={im.id} image={im} answer={draft[im.id]}
                onVerdict={(v) => setDraft((d) => toggleArtVerdict(d, im, v))}
                onComment={(c) => setDraft((d) => setArtComment(d, im.id, c))}
                onOpen={() => setLarge(im.id)} />
            ))}
          </div>
        )}
      <Modal open={!!open} onClose={() => setLarge(null)} title={open?.image ?? ''} className="max-w-5xl">
        {open && (
          <div style={{ display: 'grid', gap: 'var(--lab-s3)', justifyItems: 'center' }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a served local file, size unknown */}
            <img src={open.url} alt={open.image} style={{ maxWidth: '100%', maxHeight: '72vh', objectFit: 'contain', display: 'block' }} />
            <ArtVerdictToggles image={open} answer={draft[open.id]} onVerdict={(v) => setDraft((d) => toggleArtVerdict(d, open, v))} />
          </div>
        )}
      </Modal>
    </div>
  );
}
