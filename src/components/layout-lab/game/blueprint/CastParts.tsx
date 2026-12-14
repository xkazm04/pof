import { createContext, useContext, type AnchorHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Maximize, Search } from 'lucide-react';
import { Panel } from '@/components/layout-lab/ui/Panel';
import type { CastDoc, CastDraft, CastGroup, CastImage, CastPerson } from '@/lib/games/blueprint/cast';
import type { CastProps } from './shared';
import { facets, role, sheetFor, two, type Address, type projectIndex } from './castModel';

export type Editor =
  | { kind: 'text'; person: CastPerson; field: 'bio' | 'notes' | CastDoc }
  | { kind: 'review'; person: CastPerson; image: CastImage }
  | { kind: 'set'; person: CastPerson }
  | { kind: 'drafts' };

interface CastSession extends CastProps {
  index: ReturnType<typeof projectIndex>;
  preview: (items: CastImage[], at: number) => void;
  read: (doc: CastDoc) => void;
  edit: (editor: Editor) => void;
  save: (person: CastPerson, draft: CastDraft | null) => Promise<boolean>;
  error: string;
  busy: boolean;
}

export const CastContext = createContext<CastSession | null>(null);
export function useCast() {
  const value = useContext(CastContext);
  if (!value) throw new Error('Missing cast session');
  return value;
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { to: Address };
export function SheetLink({ to, ...props }: LinkProps) {
  const { open, href } = useCast();
  return <a {...props} href={href(to)} onClick={event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button) return;
    event.preventDefault();
    open(to);
  }} />;
}

export function Find({ label, query, change, onKeyDown }: {
  label: string; query: string; change: (text: string) => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
}) {
  return <label className="find"><Search className="icon" size={17} />
    <input type="search" autoComplete="off" placeholder={label} aria-label={label} value={query}
      onKeyDown={onKeyDown} onChange={event => change(event.currentTarget.value)} />
  </label>;
}

export function Placeholder({ seed }: { seed: boolean }) {
  return <svg className="placeholder" viewBox="0 0 64 64" aria-label="Illustrative placeholder, no portrait"
    role="img" stroke="currentColor" fill="none" strokeWidth="1.8">
    <path d={seed ? 'M20 31V21c0-16 24-16 24 0v10l-8 12h-8z' : 'M16 12h32v24l-6 7H22l-6-7z M12 21v10m40-10v10M32 6v6'}
      strokeDasharray="4 2" />
    <path d="M8 61l2-8 14-6 8 6 8-6 14 6 2 8" strokeDasharray="4 2" />
    {!seed && <path d="M22 24h7m6 0h7M27 35h10" strokeWidth="3" />}
  </svg>;
}

export function Portrait({ image }: { image: CastImage }) {
  let style: CSSProperties | undefined;
  if (image.crop) {
    const [x, y, side] = image.crop;
    const [width, height] = image.px;
    style = { position: 'absolute', maxWidth: 'none', maxHeight: 'none', height: 'auto',
      width: 10000 / side + '%', left: 50 - 100 * x / side + '%',
      top: 50 - 100 * y * height / (side * width) + '%' };
  }
  return <span className="portrait"><picture>
    <img alt="" draggable={false} src={image.thumbnail} style={style} />
  </picture></span>;
}

export function Face({ person }: { person: CastPerson }) {
  const { index } = useCast();
  const first = index.art(person)[0];
  return first ? <Portrait image={first.file === person.portrait?.file ? person.portrait : first} />
    : <Placeholder seed={!!person.seed} />;
}

export function Pips({ person }: { person: CastPerson }) {
  const label = facets.map(f => f.name + (f.onFile(person) ? ' on file' : ' unavailable')).join(', ');
  return <span className="pips" role="img" aria-label={label}>
    {facets.map(f => <i key={f.name} className={f.onFile(person) ? 'solid' : ''} />)}
  </span>;
}

export function Legend() {
  return <div className="stamp-key" data-role="legend">
    <i className="solid" /> On file <i /> Absent <span>{facets.map(f => f.name).join(' · ')}</span>
  </div>;
}

export function Pager<T extends { name: string }>({ items, selected, to, label }: {
  items: T[]; selected: T; to: (item: T) => Address; label: string;
}) {
  const n = items.length, i = items.indexOf(selected);
  if (n < 2 || i < 0) return null;
  const prev = items[(i + n - 1) % n], next = items[(i + 1) % n];
  return prev && next && <nav className="pager" aria-label={label}>
    <SheetLink className="link" to={to(prev)}><ChevronLeft className="icon" size={16} />{prev.name}</SheetLink>
    <SheetLink className="link" to={to(next)}>{next.name}<ChevronRight className="icon" size={16} /></SheetLink>
  </nav>;
}

export function Facts({ pairs }: { pairs: [string, ReactNode][] }) {
  return <dl className="facts">{pairs.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export function Back() {
  return <SheetLink to={{}} className="return"><ArrowLeft className="icon" size={18} />Cast sheets</SheetLink>;
}

const abbreviations: Record<string, string> = {
  prologue: 'Pro', 'clock-out': 'C-O', act1: 'I', act2: 'II', act3: 'III',
  act4: 'IV', finale: 'Fin', outside: 'Not placed',
};

export function Stand({ person, full = false, group }: {
  person: CastPerson; full?: boolean; group?: CastGroup | undefined;
}) {
  const { index, address, preview } = useCast();
  const images = index.art(person), image = images[0];
  const acts = index.acts.filter(g => g.ids.includes(person.id));
  const position = index.people.indexOf(person) + 1;
  return <Panel className="stand panel" data-role="preview" style={{ background: 'var(--lab-paper)' }}
    role="region" aria-label={full ? 'Model sheet' : 'Character preview'}>
    {full && <h1 className="sr">{person.name}</h1>}
    <div className="stand-top"><span>{person.extra && person.game === 'gtai' ? 'Supplemental'
      : full ? 'Model sheet' : 'Cast preview'}</span><b>{two(position)} / {two(index.people.length)}</b></div>
    {image ? <button className="stand-art" onClick={() => preview(images, 0)}
      aria-label={'Enlarge ' + person.name + ' concept art'}>
      <picture><img src={image.file} alt={image.caption} /></picture>
      <span><Maximize className="icon" size={18} /></span>
    </button> : <div className="stand-art no-art"><Placeholder seed={!!person.seed} />
      <span>Illustrative · Empty visual set</span></div>}
    <div className="stand-name">
      <div className="eyebrow">{role(person)}{person.draft && <DraftFlag />}</div>
      <h2 data-role="name">{person.name}</h2><p>{[person.alias, person.role].filter(Boolean).join(' · ')}</p>
    </div>
    <div className="facet-list">{facets.map(f => <SheetLink className="facet" key={f.name}
      to={sheetFor(person, f.section, group)}><i className={f.onFile(person) ? 'solid' : ''} />
      <b>{f.name}</b><span>{f.value(person)}</span><ChevronRight className="icon" size={14} />
    </SheetLink>)}</div>
    {!!acts.length && <nav className="act-strip" aria-label="Proposed act placements">
      <span>Acts</span>{acts.map(g => <SheetLink key={g.id} to={{ group: g.id }} aria-label={g.name}>
        {abbreviations[g.id] ?? g.name}</SheetLink>)}
    </nav>}
    {full ? <Pager items={group ? index.members(group) : index.people} selected={person}
      to={p => sheetFor(p, address.sheet, group)} label="Adjacent cast sheets" />
      : <SheetLink className="btn primary open-sheet" to={sheetFor(person)}>
        Open sheet <ArrowRight className="icon" size={18} /></SheetLink>}
  </Panel>;
}

export function DraftFlag() { return <span className="draft-flag">Draft</span>; }
