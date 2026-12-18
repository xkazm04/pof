/**
 * "Open with": hand the open decision to another assistant (Claude or ChatGPT). Pure: the hand-off prompt, the
 * settled decisions it must respect, and the URLs that open each app with the prompt prefilled.
 *
 * Deep links (researched 2026-12-18, see the WPj report):
 *  - Claude Desktop registers `claude://`; `claude://claude.ai/new?q=<text>` opens a new chat with the prompt field
 *    filled for review (not sent). Web twin: `https://claude.ai/new?q=<text>`.
 *  - The ChatGPT desktop app keeps the `codex://` scheme; `codex://new?prompt=<text>` opens a new chat with the
 *    composer filled (not sent). It registers no `chatgpt://`. Web twin: `https://chatgpt.com/?q=<text>`.
 *  - Length: Chromium refuses to hand an external-protocol URL longer than 2048 characters to Windows (ShellExecute
 *    itself truncates at 2083), and no web limit is documented, so every URL stays under `URL_LIMIT`. A longer prompt
 *    opens the app with a short one that says to paste the full prompt, which is on the clipboard.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Exploration, VariantVerdict } from '@/lib/decision-studio/types';
import { bodyBullets } from './optionLines';

/** The settled decisions another assistant must respect, in this order (the ones the status has answered). */
export const SETTLED_DIMENSIONS = ['play.genre', 'story.setting', 'tech.platforms', 'tech.engine', 'vision.scope', 'vision.goal'] as const;

/** Every URL we open stays under this (Chromium's external-protocol cap on Windows, with room to spare). */
export const URL_LIMIT = 2000;

export type HandoffTarget = 'claude' | 'chatgpt';

export const TARGETS: Record<HandoffTarget, { name: string; desktop: (q: string) => string; web: (q: string) => string }> = {
  claude: {
    name: 'Claude',
    desktop: (q) => `claude://claude.ai/new?q=${encodeURIComponent(q)}`,
    web: (q) => `https://claude.ai/new?q=${encodeURIComponent(q)}`,
  },
  chatgpt: {
    name: 'ChatGPT',
    desktop: (q) => `codex://new?prompt=${encodeURIComponent(q)}`,
    web: (q) => `https://chatgpt.com/?q=${encodeURIComponent(q)}`,
  },
};

export interface SettledDecision { label: string; answer: string }

/** The settled decisions from the status the page already loads: label + answer of each listed one that has an answer. */
export function settledDecisions(snap: StatusSnapshot | null): SettledDecision[] {
  const out: SettledDecision[] = [];
  for (const id of SETTLED_DIMENSIONS) {
    const d = snap?.dimensions?.[id];
    if (d?.answer) out.push({ label: d.label, answer: d.answer });
  }
  return out;
}

/** The owner's choices on screen that are not sent yet (the page's draft), folded over what the server holds. */
export interface PendingChoices {
  pick?: string;
  verdicts?: Record<string, VariantVerdict>;
  note?: string;
}

export interface HandoffInput {
  gameId: string;
  gameTitle: string;
  pitch?: string;
  dimension: string;
  label: string;
  question: string;
  /** The decision's answer or drafted answer, when the status has one. */
  current?: string;
  exploration?: Exploration;
  pending?: PendingChoices;
  settled: SettledDecision[];
  /** Absolute link to this decision page. */
  pageUrl: string;
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The newest round's options (with their verdicts), or none. */
function newestOptions(ex: Exploration | undefined) {
  if (!ex?.rounds.length) return { n: 0, variants: [] as Exploration['rounds'][number]['variants'] };
  const r = ex.rounds.reduce((a, b) => (b.n > a.n ? b : a));
  return { n: r.n, variants: r.variants };
}

/**
 * The prompt another assistant needs to take over this decision session: the game, the decision, every option, the
 * owner's verdicts / pick / note so far, the settled decisions to respect, what to do, and how to bring the result back.
 */
export function buildHandoffPrompt(i: HandoffInput): string {
  const ex = i.exploration;
  const { n, variants } = newestOptions(ex);
  const pickId = i.pending?.pick ?? ex?.pickedVariantId;
  const note = oneLine(i.pending?.note ?? '') || ex?.ownerNote;
  const L: string[] = [];
  L.push(`I am deciding a design question for my game and want to continue the discussion with you. You are taking over a Poof Decision Studio session.`);
  L.push('', `## Game`, `${i.gameTitle} (id: ${i.gameId})${i.pitch ? ` - ${oneLine(i.pitch)}` : ''}`);
  L.push('', `## The decision`, `${i.label} (id: ${i.dimension}${ex ? `, exploration ${ex.id}` : ''})`, `Question: ${oneLine(i.question)}`);
  if (i.current) L.push(`Current answer in the status: ${oneLine(i.current)}`);

  if (variants.length) {
    L.push('', `## Options (round ${n})`);
    for (const v of variants) {
      const verdict = i.pending?.verdicts?.[v.id] ?? v.verdict;
      const tags = [v.id === pickId ? 'PICKED' : '', verdict !== 'none' ? verdict.toUpperCase() : '', v.recommended ? 'recommended' : ''].filter(Boolean);
      L.push(`${v.label}. ${oneLine(v.summary)}${tags.length ? ` [${tags.join(', ')}]` : ''}`);
      for (const b of bodyBullets(v.body)) L.push(`   - ${b.cue ? `${b.cue}${b.label ? ':' : ''} ` : ''}${oneLine(b.text)}`);
      if (v.note) L.push(`   Owner's note: ${oneLine(v.note)}`);
    }
  } else {
    L.push('', '## Options', 'No options yet.');
  }

  L.push('', `## What I have said so far`);
  const picked = variants.find((v) => v.id === pickId);
  L.push(picked ? `Pick: ${picked.label} (${oneLine(picked.summary)})` : 'Pick: none yet');
  L.push(note ? `My note: ${note}` : 'My note: none');

  if (i.settled.length) {
    L.push('', '## Settled decisions (respect these)');
    for (const s of i.settled) L.push(`- ${s.label}: ${oneLine(s.answer)}`);
  }

  L.push('', '## What to do');
  L.push('1. Discuss the decision with me: ask what you need, compare the options against the settled decisions, recommend one.');
  L.push('2. When we agree, record it. If you have Poof\'s MCP tools (pof_decide_* / poof_status_*): read poof_status_guide, then pof_decide_answers for this game, and record the result there (a new round with pof_decide_add_round, or the answer through poof_status_write).');
  L.push('3. Without those tools, end with exactly one block I can paste back into the note field of the decision page:');
  L.push('   ANSWER: <one line: the option letter or my own answer>', '   WHY: <one or two lines>', '   NEXT: <optional: what the next round should try>');
  L.push('', `Decision page: ${i.pageUrl}`);
  return L.join('\n');
}

/** Optional: the same hand-off as a Claude Code command (Poof's MCP tools connected). */
export function buildSkillCommand(i: HandoffInput): string {
  return [
    `Take over my Poof Decision Studio session for game "${i.gameId}", decision ${i.dimension} ("${oneLine(i.question)}").`,
    `Read poof_status_guide, then pof_decide_answers { gameId: "${i.gameId}" } and pof_decide_list { gameId: "${i.gameId}", dimension: "${i.dimension}" }.`,
    'Discuss the options with me, then record the result with the pof_decide_* / poof_status_* tools.',
    `Decision page: ${i.pageUrl}`,
  ].join('\n');
}

/** The short prompt used when the full one does not fit a URL: it says to paste the full prompt from the clipboard. */
export function shortPrompt(i: Pick<HandoffInput, 'gameTitle' | 'label'>): string {
  return `I am handing you a design decision from Poof (${i.gameTitle}: ${i.label}). The full brief is on my clipboard; I will paste it below this line.\n\n`;
}

export interface OpenPlan {
  /** The desktop app deep link (always present: both targets have one that accepts a prompt). */
  desktop: string;
  /** The web fallback that prefills a new chat. */
  web: string;
  /** True when the URLs carry the short prompt and the full one must be pasted from the clipboard. */
  shortened: boolean;
}

/** The URLs that open `target` with the prompt prefilled, each under `limit`; a longer prompt falls back to `short`. */
export function openPlan(target: HandoffTarget, prompt: string, short: string, limit = URL_LIMIT): OpenPlan {
  const t = TARGETS[target];
  const fits = (q: string) => t.desktop(q).length <= limit && t.web(q).length <= limit;
  if (fits(prompt)) return { desktop: t.desktop(prompt), web: t.web(prompt), shortened: false };
  const s = fits(short) ? short : short.slice(0, 200);
  return { desktop: t.desktop(s), web: t.web(s), shortened: true };
}
