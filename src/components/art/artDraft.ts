/**
 * The Art room's keep/drop draft for one round (pure). Prefilled from each image's recorded `verdict`/`comment`;
 * ONE submit sends only the images whose verdict or (trimmed) comment changed. An image needs a keep or drop to be
 * sent (the verdicts file has no comment-only row), and a recorded verdict can be flipped but not withdrawn.
 */
import { ART_COMMENT_MAX, type ArtImage, type ArtRound, type ArtVerdict, type ArtVerdictsSubmit } from '@/lib/games/art/artTypes';

export interface ArtAnswer { verdict?: ArtVerdict; comment: string }
export type ArtDraft = Record<string, ArtAnswer>;

export function initialArtDraft(round: ArtRound): ArtDraft {
  const out: ArtDraft = {};
  for (const im of round.images) out[im.id] = { ...(im.verdict ? { verdict: im.verdict } : {}), comment: im.comment ?? '' };
  return out;
}

/** Pick `verdict` for the image; picking the current one again clears it unless it is the recorded verdict. */
export function toggleArtVerdict(draft: ArtDraft, image: ArtImage, verdict: ArtVerdict): ArtDraft {
  const cur = draft[image.id] ?? { comment: '' };
  if (cur.verdict === verdict) {
    if (image.verdict) return draft;
    return { ...draft, [image.id]: { comment: cur.comment } };
  }
  return { ...draft, [image.id]: { ...cur, verdict } };
}

export function setArtComment(draft: ArtDraft, id: string, comment: string): ArtDraft {
  return { ...draft, [id]: { ...(draft[id] ?? {}), comment: comment.slice(0, ART_COMMENT_MAX) } };
}

/** The submit body for the round: changed images only, in grid order. */
export function artSubmitBody(round: ArtRound, draft: ArtDraft): ArtVerdictsSubmit {
  const verdicts: ArtVerdictsSubmit['verdicts'] = [];
  for (const im of round.images) {
    const a = draft[im.id];
    if (!a?.verdict) continue;
    const comment = a.comment.trim();
    if (im.verdict === a.verdict && (im.comment ?? '').trim() === comment) continue;
    verdicts.push({ id: im.id, verdict: a.verdict, ...(comment ? { comment } : {}) });
  }
  return { round: round.round, verdicts };
}

/** Images with a comment typed but no keep/drop — they cannot be sent yet, and the room says so. */
export function commentOnly(round: ArtRound, draft: ArtDraft): number {
  return round.images.filter((im) => { const a = draft[im.id]; return !!a && !a.verdict && a.comment.trim() !== '' && a.comment.trim() !== (im.comment ?? '').trim(); }).length;
}

export function judgedCount(round: ArtRound, draft: ArtDraft): number {
  return round.images.filter((im) => !!draft[im.id]?.verdict).length;
}
