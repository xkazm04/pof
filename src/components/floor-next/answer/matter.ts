/**
 * One matter that waits for the owner, as a question with the evidence it already has and what an answer opens. Every
 * word comes from the record; the kinds differ only in what there is to look at, hear or read.
 */
import type { Entry, Take } from '@/components/floor/hall/docket';
import { roomsOf } from '../reading';
import type { Game } from '../useGame';

export interface Option { id: string; title: string; text?: string; pic?: string; recommended?: boolean }
export interface Fail { what: string; score?: number }
export interface Matter {
  question: string; answer?: string; lead?: string; options: Option[]; fails: Fail[]; more: number; takes: Take[]; against?: { what: string; text: string }; yes: string; no: string; rooms: string[]; opens: Entry[]; needs: Entry[];
}

const clean = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const failingOf = (e: Entry): Fail[] => {
  const raw = (e.op as { failing?: unknown } | undefined)?.failing;
  return Array.isArray(raw) ? raw.map((f: { step?: string; entity?: string; score?: number }) => ({ what: [clean((f.entity ?? '').replace(/-/g, ' ')), f.step].filter(Boolean).join(', '), score: f.score })) : [];
};

export function matterOf(g: Game, e: Entry): Matter {
  const d = e.decision, linked = e.linkedId ? g.docket?.byId.get(e.linkedId) : undefined;
  const of = (ids: readonly string[] | undefined): Entry[] => (ids ?? []).flatMap((id) => {
    const x = g.docket?.byId.get(id) ?? g.docket?.byId.get(`${g.id}:${id}`);
    return x ? [x] : [];
  });
  const base = { options: [], fails: [], more: 0, takes: [], rooms: g.docket ? roomsOf(g.docket, e) : [], opens: of((d ?? linked?.decision)?.unblocks), needs: of(d?.blockedBy) };
  if (d) {
    const last = e.rounds.at(-1);
    const shown = (last?.variants ?? []).filter((v) => v.cover).slice(0, 4).map((v): Option => ({ id: v.id, title: v.label, text: v.summary === v.label ? undefined : v.summary, pic: v.cover?.path, recommended: v.recommended }));
    const words = d.options.slice(0, 4).map((o, i): Option => ({ id: `${d.id}-${i}`, title: String(o.label), text: o.summary, recommended: o.recommended }));
    const options = shown.length ? shown : words;
    return { ...base, question: d.question, answer: d.proposal, options, lead: d.proposal ? undefined : 'Nobody has drafted an answer yet.', yes: options.length ? 'Pick' : d.proposal ? 'Yes, that is it' : 'Ask an agent to draft it', no: d.proposal ? 'No, draft it again' : 'Leave it open' };
  }
  if (e.voice) {
    const takes = [...(e.voiceRounds.at(-1)?.takes ?? []), ...e.temp].filter((t) => t.audio).slice(0, 5);
    return { ...base, question: `What does ${e.name} sound like?`, answer: e.voiceRounds.at(-1)?.sampleText ?? e.temp[0]?.line?.text, takes, lead: takes.length ? undefined : 'No voice has been recorded to listen to yet.', yes: takes.length ? 'Cast this voice' : 'Ask for three voices', no: takes.length ? 'None of these' : 'It needs no voice' };
  }
  if (e.choices.length) return { ...base, question: `${e.name}.`, answer: e.op?.title, options: e.choices.map((c) => ({ id: c.id, title: c.title, text: c.then && clean(c.then), pic: c.study?.cover?.path })), yes: 'Pick', no: 'Neither' };
  const fails = failingOf(e).sort((a, b) => (a.score ?? 100) - (b.score ?? 100));
  if (e.stale) return { ...base, question: `Is ${e.name} still this far off?`, answer: e.op?.title.replace(/^[^:]+:\s*/, '').replace(/^(\d)/, '$1').replace(/ the gate$/, ''), lead: `Judged ${String((e.op as { ageDays?: number } | undefined)?.ageDays ?? '?')} days ago.`, fails: fails.slice(0, 6), more: Math.max(0, fails.length - 6), yes: 'Judge it again', no: 'Keep the old review' };
  return { ...base, question: `${e.name}: a check failed. Should an agent fix it?`, answer: e.op?.title.replace(/^[a-z]+ [0-9a-f]{7,}:\s*/, ''), against: linked?.decision?.proposal ? { what: `${linked.name}, as it stands`, text: linked.decision.proposal } : undefined, yes: 'Yes, send it to an agent', no: 'No, accept it as it is' };
}
