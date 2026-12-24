'use client';

/** The reading column of a graph page: what the checks found, and the chosen state, screen, line or rule in full. */
import type { GraphCheck, GraphDoc, GraphEdge, GraphFact, GraphNode } from '@/lib/floor/model/l2/graph';
import { Tooltip } from '@/components/ui/Tooltip';
import { Icon } from '../../media/Icon';
import { count } from '../../hall/format';
import { Section, plain } from '../parts';
import { Sign, type Marks, type Pick } from './Diagram';
import s from './graph.module.css';
import d from '../L2Page.module.css';

const GLYPH = { good: '\u2713', warn: '!', note: 'i' } as const;
const TONE = { good: 'Good', warn: 'Problem', note: 'Note' } as const;

/** The choice to mark on the diagram and in the text what one check is about. */
export interface Marking { on: string | null; toggle: (key: string) => void }

function MarkButton({ c, marking }: { c: GraphCheck; marking?: Marking }) {
  return marking && c.marks?.length ? <button type="button" aria-pressed={marking.on === c.key} onClick={() => marking.toggle(c.key)}>{marking.on === c.key ? 'Stop marking them' : 'Mark which ones'}</button> : null;
}

/** What the signs mean, with how many there are, while a check's links are marked. */
export function MarkKey({ marks }: { marks: Marks }) {
  const kinds = new Map<string, { say: string; grave: boolean; n: number }>();
  for (const m of marks.values()) kinds.set(m.say, { ...m, n: (kinds.get(m.say)?.n ?? 0) + 1 });
  return <p className={s.key} role="status">{[...kinds.values()].sort((a, b) => Number(b.grave) - Number(a.grave)).map((m) => <span key={m.say}><Sign m={m} />{m.say}: {m.n}</span>)}</p>;
}

interface Telling {
  /** The check a thought would be about. */
  chosen?: string;
  /** Left out where no thought can be sent from. */
  onTell?: (key: string) => void;
}

function TellCheck({ c, onTell }: { c: GraphCheck } & Telling) {
  return onTell && c.tone === 'warn' ? <button type="button" aria-label={`Tell an agent about this check: ${c.title}`} onClick={() => onTell(c.key)}>Tell an agent about this check</button> : null;
}

/** Each press goes to the next box the check is about, so none of them is only in its words. */
function ShowBoxes({ c, at, onShow }: { c: GraphCheck; at?: string; onShow: (id: string) => void }) {
  const n = c.nodes.length;
  const now = at === undefined ? -1 : c.nodes.indexOf(at);
  const next = (now + 1) % n;
  const words = now < 0 || n === 1 ? 'Show on the diagram' : 'Show the next one';
  return <button type="button" onClick={() => onShow(c.nodes[next])}>{n > 1 ? `${words} (${next + 1} of ${n})` : words}</button>;
}

export function Checks({ checks, onShow, marking, at, chosen, onTell }: { checks: readonly GraphCheck[]; onShow?: (id: string) => void; marking?: Marking; at?: string } & Telling) {
  const bad = checks.filter((c) => c.tone === 'warn').length;
  return (
    <Section title="At a glance" count={bad ? `${bad} ${bad === 1 ? 'problem' : 'problems'}` : undefined} dataRole="graph-checks">
      <ul className={s.checks}>
        {[...checks].sort((a, b) => 'warn good note'.indexOf(a.tone) - 'warn good note'.indexOf(b.tone)).map((c) => (
          <li key={c.key} data-tone={c.tone} aria-current={chosen === c.key || undefined}>
            <i aria-label={TONE[c.tone]} role="img">{GLYPH[c.tone]}</i>
            <b>{c.title}{chosen === c.key ? <em> (chosen)</em> : null}</b>
            <p>{c.text}</p>
            {onShow && c.tone === 'warn' && c.nodes.length ? <ShowBoxes c={c} at={at} onShow={onShow} /> : null}
            <MarkButton c={c} marking={marking} />
            <TellCheck c={c} onTell={onTell} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The checks on one line, for when the diagram takes the whole width. */
export function CheckStrip({ checks, marking, chosen, onTell }: { checks: readonly GraphCheck[]; marking?: Marking } & Telling) {
  return (
    <ul className={s.strip} aria-label="At a glance">
      {checks.map((c) => <li key={c.key} data-tone={c.tone} aria-current={chosen === c.key || undefined}><i aria-label={TONE[c.tone]} role="img">{GLYPH[c.tone]}</i><div>{c.title}{chosen === c.key ? <em> (chosen)</em> : null}{c.tone === 'warn' ? <span>. {c.text}</span> : null}<MarkButton c={c} marking={marking} /><TellCheck c={c} onTell={onTell} /></div></li>)}
    </ul>
  );
}

/** "Target actor (object). Set by ..." as a name with its line; other facts as they are. */
function Fact({ text }: { text: string }) {
  const m = /^([^.:]{2,70}\))\.\s+(.+)$/.exec(text) ?? /^([A-Z][^.:]{2,40}):\s+(.+)$/.exec(text);
  return m ? <li><b>{m[1]}</b><span>{plain(m[2])}</span></li> : <li>{plain(text)}</li>;
}

export function Facts({ facts }: { facts: readonly GraphFact[] }) {
  return facts.length ? (
    <div className={s.facts}>
      {facts.map((f) => <div key={f.label}><h3>{f.label}</h3><ul>{f.items.map((x, i) => <Fact key={i} text={x} />)}</ul></div>)}
    </div>
  ) : null;
}

const nameOf = (doc: GraphDoc, id: string): string => {
  const n = doc.nodes.find((x) => x.id === id);
  return n ? (n.speaker ? `\u201C${n.title}\u201D` : n.title) : id;
};

/** An influence is not a way through: said wherever a link is listed. */
const sway = (e: GraphEdge): string => (e.kind === 'influence' ? '(changes the odds, not a path)' : '');

function Ways({ doc, edges, to, onPick }: { doc: GraphDoc; edges: readonly GraphEdge[]; to: boolean; onPick: (p: Pick) => void }) {
  return (
    <div className={s.ways}>
      {edges.map((e) => (
        <div key={e.id} className={s.wayRow}>
          <button type="button" className={s.way} onClick={() => onPick({ node: to ? e.to : e.from })}>
            <b>{nameOf(doc, to ? e.to : e.from)}</b>
            {e.label || e.kind === 'influence' ? <span>{[e.label, sway(e)].filter(Boolean).join(' ')}</span> : null}
            <Icon name={to ? 'open' : 'back'} size={15} />
          </button>
          {(e.condition && e.condition !== e.label) || e.facts?.length ? <Tooltip content={`Read this ${doc.words.edge} in full`}><button type="button" className={s.rulePage} aria-label={`Read this ${doc.words.edge} in full: ${e.label ?? nameOf(doc, to ? e.to : e.from)}`} onClick={() => onPick({ edge: e.id })}><Icon name="file" size={15} /></button></Tooltip> : null}
        </div>
      ))}
    </div>
  );
}

function Head({ kind, title, onClose }: { kind: string; title: string; onClose: () => void }) {
  return (
    <div className={s.lead}>
      <div style={{ flex: 1 }}><p>{kind}</p><h2>{title}</h2></div>
      <button type="button" className={d.action} onClick={onClose}><Icon name="close" size={14} /> Close</button>
    </div>
  );
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function NodeReading({ doc, node, onPick }: { doc: GraphDoc; node: GraphNode; onPick: (p: Pick) => void }) {
  const out = doc.edges.filter((e) => e.from === node.id);
  const into = doc.edges.filter((e) => e.to === node.id);
  const role = node.role === 'entry' ? ', the start' : node.role === 'end' ? ', an end' : '';
  return (
    <>
      <Head kind={`${node.speaker ? `${node.speaker} \u00b7 ` : ''}${cap(doc.words.node)}${role}${node.group ? ` \u00b7 ${node.group}` : ''}`} title={nameOf(doc, node.id)} onClose={() => onPick(null)} />
      {node.body ? <p>{plain(node.body)}</p> : null}
      {node.loops?.length ? <p>Without leaving: {node.loops.join(', ')}.</p> : null}
      <Section title="Leads to" count={out.length}>{out.length ? <Ways doc={doc} edges={out} to onPick={onPick} /> : <p>{node.role === 'end' ? 'Nothing: it ends here.' : 'Nothing is written.'}</p>}</Section>
      <Section title="Comes from" count={into.length}>{into.length ? <Ways doc={doc} edges={into} to={false} onPick={onPick} /> : <p>{node.role === 'entry' ? 'Nothing: it starts here.' : 'Nothing is written.'}</p>}</Section>
      {node.facts?.length ? <Facts facts={node.facts} /> : null}
    </>
  );
}

export function EdgeReading({ doc, edge, onPick }: { doc: GraphDoc; edge: GraphEdge; onPick: (p: Pick) => void }) {
  return (
    <>
      <Head kind={edge.kind === 'choice' ? 'The player\u2019s choice' : edge.kind === 'back' ? 'A way back' : cap(doc.words.edge)} title={edge.label ?? 'No rule written'} onClose={() => onPick(null)} />
      <div className={s.ways}>
        <p className={s.kindLine}>From</p>
        <button type="button" className={s.way} onClick={() => onPick({ node: edge.from })}><b>{nameOf(doc, edge.from)}</b><Icon name="back" size={15} /></button>
        <p className={s.kindLine}>To</p>
        <button type="button" className={s.way} onClick={() => onPick({ node: edge.to })}><b>{nameOf(doc, edge.to)}</b><Icon name="open" size={15} /></button>
      </div>
      {edge.condition && edge.condition !== edge.label ? <div className={s.facts}><div><h3>The rule in full</h3><p className={s.raw}>{edge.condition}</p></div></div> : null}
      {edge.facts?.length ? <Facts facts={edge.facts} /> : null}
    </>
  );
}

/** The whole graph as a list, in the order the source gives: the same information without the drawing. */
export function AsText({ doc, marks }: { doc: GraphDoc; marks?: Marks }) {
  return (
    <div className={s.asText} data-testid="graph-text" tabIndex={0} role="region" aria-label={`The same as text: ${count(doc.nodes.length, doc.words.node, doc.words.nodes)}`}>
      <ol>
        {doc.nodes.map((n) => {
          const out = doc.edges.filter((e) => e.from === n.id);
          return (
            <li key={n.id}>
              <div>
                <b>{nameOf(doc, n.id)}</b>
                <small>{[n.speaker, n.role === 'entry' ? 'Start' : n.role === 'end' ? 'End' : '', n.group].filter(Boolean).join(' \u00b7 ')}</small>
              </div>
              <ul>
                {n.body ? <li>{plain(n.body)}</li> : null}
                {out.map((e) => { const m = marks?.get(e.id); return <li key={e.id} data-mark={m ? (m.grave ? 'grave' : 'light') : undefined}>{'\u2192'} {nameOf(doc, e.to)}{e.label ? `: ${e.label}` : ''}{sway(e) ? ` ${sway(e)}` : ''}{m ? <strong><Sign m={m} />{m.say}</strong> : null}</li>; })}
                {out.length ? null : <li>{n.role === 'end' ? 'Ends here.' : 'No way out is written.'}</li>}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
