/**
 * The Studio half of the owner's inbox, phrased for the agent: requests (a new round, a note, the Floor Plan hand-off)
 * and notices (a question set aside or taken up again, saved marks). The wire shape is `StudioWaiting`
 * (`src/lib/decision-studio/ownerWaiting.ts`). Every item names the one call that settles it.
 */

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length ? v : undefined);

/** A tool needs something the running Poof does not send: the same words everywhere. */
export const POOF_IS_OLDER = 'The running Poof is older than this tool: restart or update Poof';

/** The call that settles an inbox item, as every item names it. */
export function settleCall(gameId: string, id: string, note = '<one line: what you did>'): string {
  return `poof_inbox_ack { gameId: "${gameId}", id: "${id}", state: "applied", note: "${note}" } (state "failed" with the reason if you cannot)`;
}

const MARK: Record<string, string> = { keep: 'kept', drop: 'dropped', none: 'no mark' };

/** One mark in words: `round 1 B kept: "too busy"`. */
export function markLine(m: Rec): string {
  return `round ${String(m.round)} ${String(m.label)} ${MARK[String(m.verdict)] ?? String(m.verdict)}${str(m.note) ? `: "${String(m.note)}"` : ''}`;
}

/** One waiting Studio item: what the owner did, on what, in their words, and what to do next. */
export function phraseStudioItem(item: Rec, gameId: string): Rec {
  const id = String(item.id);
  const kind = String(item.kind);
  const exploration = str(item.explorationId);
  const dimension = str(item.dimension);
  const on = `"${str(item.question) ?? exploration ?? 'a question'}"${dimension ? ` (${dimension})` : ''}`;
  const words = arr(item.words).filter((w): w is string => typeof w === 'string');
  const marks = arr(item.marks).filter(isObj).map(markLine);
  const read = `pof_decide_list { gameId: "${gameId}", explorationId: "${exploration ?? ''}" }`;
  const done = `Then ${settleCall(gameId, id)}.`;
  const out = (said: string, todo: string): Rec => ({
    id, kind, createdAt: item.createdAt,
    ...(exploration ? { target: { explorationId: exploration, ...(dimension ? { dimension } : {}) } } : {}),
    said, ...(words.length ? { ownerWords: words } : {}), ...(marks.length ? { marks } : {}), todo: `${todo} ${done}`,
  });

  if (kind === 'handoff') {
    return out('The owner moved the game to production: "hand off to the agent" on the Floor Plan.', String(item.direction ?? ''));
  }
  const quoted = words.map((w) => `"${w}"`).join(' and ');
  const before = arr(item.earlier).filter(isObj)
    .map((e) => `"${String(e.note)}" (said when ${e.when === 'set-aside' ? 'setting it aside' : 'taking it up'}, which they have since undone)`);
  const feedback = `${marks.length ? ` Marks: ${marks.join('; ')}.` : ''}${before.length ? ` Earlier: ${before.join('; ')}.` : ''}`;
  if (kind === 'set-aside') {
    return out(`The owner set aside ${on}.${quoted ? ` They wrote: ${quoted}` : ''}${feedback}`,
      'Nothing to answer: stop working on this question and add no round. Settling only says you read it.');
  }
  if (kind === 'taken-up') {
    return out(`The owner took ${on} up again.${quoted ? ` They wrote: ${quoted}` : ''}${feedback}`,
      'It is open again and no round is asked for. Settling only says you read it.');
  }
  if (kind === 'feedback') {
    return out(`The owner saved feedback on ${on}.${quoted ? ` They wrote: ${quoted}` : ''}${feedback}`,
      `No round is asked for. Use it in the next round and in anything that depends on the decision (${read}).`);
  }
  const state = str(item.state);
  const moved = state && state !== 'exploring' ? `The question has since been ${state === 'parked' ? 'set aside' : 'picked'}: add no round.` : '';
  if (kind === 'note') {
    return out(`The owner wrote a note on ${on}: ${quoted}${feedback}`,
      moved || `Work out what it asks: another round (${read}, then pof_decide_add_round), an answer of their own (poof_status_write writeDecision with action "propose", which they confirm with a click), or a question back in chat.`);
  }
  const asked = str(item.asked);
  return out(`The owner asked for a new round${asked ? ` of ${asked} variants` : ''} on ${on}: ${quoted}${feedback}`,
    moved || `Read the earlier rounds (${read}), make the variants and add them with pof_decide_add_round.`);
}

/** The most files of one option an item names; the rest are counted and read with pof_decide_list. */
const PICK_FILES = 40;
const PICK_BODY = 600;

const fileLine = (f: Rec) => ({ path: f.path, folder: `${String(f.folder)}'s folder`, ...(f.gone ? { gone: 'the file is gone' } : {}) });

const shortBody = (body: string, full: string) => (body.length > PICK_BODY ? `${body.slice(0, PICK_BODY)}… (${body.length - PICK_BODY} more characters: ${full})` : body);

/**
 * Several options kept (`payload.pick.kept`): every one by round and label, with the owner's note on it and its files.
 * The files named are shared among them, so one option can not take the whole allowance.
 */
function phraseKept(pick: Rec, kept: Rec[], others: string[], full: string): { said: string; fields: Rec } {
  const share = Math.max(2, Math.floor(PICK_FILES / kept.length));
  const lines = kept.map((k) => `round ${String(k.round)} ${String(k.label)}: "${String(k.summary)}"${str(k.note) ? ` (they wrote: "${String(k.note)}")` : ''}`);
  const notes = [str(pick.ownerNote) ? `On the question: "${String(pick.ownerNote)}".` : '', others.length ? `On the other options: ${others.join('; ')}.` : ''].filter(Boolean).join(' ');
  return {
    said: `The owner kept ${kept.length} options for "${String(pick.question)}" (${String(pick.dimension)}), and all ${kept.length} are the answer: ${lines.join('; ')}.${notes ? ` ${notes}` : ''}`,
    fields: {
      pick: {
        dimension: pick.dimension, explorationId: pick.explorationId,
        kept: kept.map((k) => {
          const files = arr(k.files).filter(isObj).map(fileLine);
          const body = str(k.body);
          return {
            round: k.round, option: k.label, variantId: k.variantId, summary: k.summary,
            ...(str(k.note) ? { ownerNote: k.note } : {}), ...(body ? { body: shortBody(body, full) } : {}),
            ...(files.length ? { files: files.slice(0, share) } : {}),
            ...(files.length > share ? { moreFiles: `${files.length - share} more: ${full}` } : {}),
          };
        }),
        ...(others.length ? { otherOptions: others } : {}),
      },
    },
  };
}

/**
 * A click that was a pick in the Hall (`payload.pick`, `ownerPick.ts`): the option (or every kept option), the owner's
 * notes and the files, so the agent can open what was picked. Null for any other click.
 */
export function phrasePick(pick: unknown, gameId: string): { said: string; fields: Rec } | null {
  if (!isObj(pick)) return null;
  const files = arr(pick.files).filter(isObj).map(fileLine);
  const others = arr(pick.others).filter(isObj).map(markLine);
  const body = str(pick.body);
  const full = `pof_decide_list { gameId: "${gameId}", explorationId: "${String(pick.explorationId)}" }`;
  const kept = arr(pick.kept).filter(isObj);
  if (kept.length > 1) return phraseKept(pick, kept, others, full);
  const notes = [str(pick.note) ? `On it they wrote: "${String(pick.note)}".` : '', str(pick.ownerNote) ? `On the question: "${String(pick.ownerNote)}".` : '',
    others.length ? `On the other options: ${others.join('; ')}.` : ''].filter(Boolean).join(' ');
  return {
    said: `The owner picked option ${String(pick.label)} of round ${String(pick.round)} for "${String(pick.question)}" (${String(pick.dimension)}): "${String(pick.summary)}".${notes ? ` ${notes}` : ''}`,
    fields: {
      pick: {
        dimension: pick.dimension, explorationId: pick.explorationId, round: pick.round, option: pick.label, variantId: pick.variantId,
        ...(str(pick.note) ? { ownerNote: pick.note } : {}), ...(others.length ? { otherOptions: others } : {}),
        ...(body ? { body: shortBody(body, full) } : {}),
        ...(files.length ? { files: files.slice(0, PICK_FILES) } : {}),
        ...(files.length > PICK_FILES ? { moreFiles: `${files.length - PICK_FILES} more: ${full}` } : {}),
      },
    },
  };
}

/** The inbox read: clicks and Studio items. `missing` says why the Studio half is absent (an older Poof). */
export function ownerInbox(res: unknown): { clicks: Rec[]; studio: Rec[]; hasStatus: boolean; missing?: string } {
  const r = isObj(res) ? res : {};
  return {
    clicks: arr(r.items).filter(isObj),
    studio: arr(r.studio).filter(isObj),
    hasStatus: r.hasStatus !== false,
    ...(Array.isArray(r.studio) ? {} : { missing: `${POOF_IS_OLDER}. Only clicks were read: new-round requests, notes and saved feedback were not.` }),
  };
}

/** Said when the inbox holds nothing at all; a game without a status is told apart. */
export function emptyNote(gameId: string, hasStatus: boolean): string {
  return hasStatus
    ? 'Nothing is waiting from the owner.'
    : `${gameId} is registered and has no project status yet, so there is nothing from the owner. Write its first facts with poof_status_write { op: "setMeta" }.`;
}
