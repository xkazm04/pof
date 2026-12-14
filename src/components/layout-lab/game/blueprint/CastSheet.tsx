import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ArrowUpRight, BookOpen, Check, ChevronRight, Image as ImageIcon, Link2, Maximize, Pen, Plus, Star, Volume2 } from 'lucide-react';
import Markdown from 'markdown-to-jsx';
import { Panel } from '@/components/layout-lab/ui/Panel';
import { StatusTag } from '@/components/ui/StatusTag';
import { canEditCastDoc, castDecisions, castRequests, type CastDraft, type CastGroup, type CastPerson } from '@/lib/games/blueprint/cast';
import { count, draftChanges, keyFirst, sheetFor, title, toggle } from './castModel';
import { DraftFlag, Facts, SheetLink, Stand, useCast } from './CastParts';
import { useArtColumns } from './CastArt';
import { keyAction } from './keys';
import { Mark } from './marks';
import { WindowList } from './widgets';

interface Character { person: CastPerson }

function Table({ children }: { children: ReactNode }) {
  return <div className="table-wrap" tabIndex={0}><table>{children}</table></div>;
}

export function Prose({ text }: { text: string }) {
  return <div className="prose" data-role="prose">
    <Markdown options={{ disableParsingRawHTML: true, forceBlock: true, wrapper: null,
      overrides: { h1: 'h4', h2: 'h4', h3: 'h4', h5: 'h4', h6: 'h4', table: Table,
        img: ({ alt }: { alt: string }) => <span>{alt}</span>,
        a: ({ children }: { children: ReactNode }) => <span>{children}</span> },
    }}>{text}</Markdown>
  </div>;
}

function Heading({ label, children, draft = false }: { label: string; children?: ReactNode; draft?: boolean }) {
  return <div className="section-title"><h3>{label} {draft && <DraftFlag />}</h3>{children}</div>;
}

function SeedProfile({ person }: Character) {
  const { read } = useCast();
  const seed = person.seed;
  if (!seed) return null;
  const source = person.docs.find(doc => doc.title === 'Character seed');
  const { attributes, abilities } = seed.data;
  const stats = attributes && typeof attributes === 'object' ? Object.entries(attributes) : [];
  return <section className="source-block">
    <Heading label="Character seed">{source && <button className="btn" onClick={() => read(source)}>
      <BookOpen size={16} className="icon" />Full record</button>}</Heading>
    <Facts pairs={[['Category', seed.categoryPath.join(' / ')], ['Tags', seed.tags.join(' · ')],
      ['Lifecycle', title(seed.lifecycle || 'Unknown')],
      ...(Array.isArray(abilities) ? [['Abilities', abilities.join(' · ')] as [string, string]] : [])]} />
    {!!stats.length && <dl className="seed-stats">{stats.map(([k, v]) =>
      <div key={k}><dt>{title(k.replace(/([a-z])([A-Z])/g, '$1 $2'))}</dt><dd>{String(v)}</dd></div>)}</dl>}
  </section>;
}

function Lore({ person }: Character) {
  const { edit, read } = useCast();
  const draft = person.draft;
  return <>
    <section className="bio">
      <Heading label="Character profile" draft={!!draft?.bio}>
        <button className="btn" onClick={() => edit({ kind: 'text', person, field: 'bio' })}>
          <Pen className="icon" size={16} />Edit lore</button>
      </Heading>
      <Prose text={draft?.bio ?? (person.lore || 'No biography on file.')} />
      <div className="between">
        <small>{person.seed ? 'Seed description' : 'Summary from project references'}</small>
        <button className="btn" onClick={() => edit({ kind: 'text', person, field: 'notes' })}>
          <Pen className="icon" size={16} />{draft?.notes ? 'Edit note' : 'Add note'}</button>
      </div>
      {draft?.notes && <div className="local-note"><DraftFlag /><Prose text={draft.notes} /></div>}
    </section>
    <SeedProfile person={person} />
    {person.docs.filter(doc => doc.title !== 'Character seed').map(doc => {
      const updated = draft?.docs?.[doc.title];
      const text = updated ?? doc.text;
      const long = text.length > 1500 || doc.title === 'Casting log';
      return <section className="source-block" key={doc.title}>
        <Heading label={doc.title} draft={!!updated}><div className="actions">
          {long && <button className="btn" onClick={() => read({ ...doc, text })}>
            <BookOpen className="icon" size={16} />Read</button>}
          {canEditCastDoc(doc) && <button className="btn" onClick={() => edit({ kind: 'text', person, field: doc })}>
            <Pen className="icon" size={16} />Edit</button>}
        </div></Heading>
        {long ? <small>{doc.title === 'Casting log' ? 'Generated from casting rounds.' : 'Full design document'}</small>
          : <Prose text={text} />}
      </section>;
    })}
  </>;
}

function Voice({ person }: Character) {
  const { voice, voiceCount, rounds, lines } = person;
  return <>
    {voice ? <section className="bio">
      <Heading label={voice.name}><StatusTag level="ok" word="Cast" className="tag" /></Heading>
      <Prose text={voice.designPrompt} />
    </section> : <div className="empty" role="status">{voiceCount ? 'Candidates on file. No voice selected.' : 'No voice on file.'}</div>}
    {!!rounds.length && <div className="collection-note">{count(voiceCount, 'candidate')} · {count(rounds.length, 'round')}</div>}
    {rounds.map(r => <details className="source-block" key={r.roundNo}>
      <summary>Round {r.roundNo} · {count(r.voices.length, 'take')}</summary>
      <Prose text={r.brief || 'No brief recorded.'} />
      {r.ownerNote && <Prose text={r.ownerNote} />}
      {r.sampleText && <><h4>Sample script</h4><Prose text={r.sampleText} /></>}
      {r.voices.map(take => <section key={take.id} className="review">
        <div className="between"><b>{take.name}</b>{take.verdict === 'cast'
          ? <StatusTag level="ok" word="Cast" className="tag" />
          : <span className="tag"><Mark state={take.verdict ?? take.status}/>{title(take.verdict ?? take.status)}</span>}</div>
        <Prose text={take.designPrompt} />
        {take.ownerNote && <div className="local-note"><b>Owner note</b><Prose text={take.ownerNote} /></div>}
      </section>)}
    </details>)}
    {!!lines.length && <section className="source-block">
      <Heading label={'Quest dialogue · ' + count(lines.length, 'line')} />
      {lines.map(l => <div key={l.questId + '/' + l.lineId} className="review">
        <small>{[l.beatTitle, ...l.purpose].filter(Boolean).join(' · ')}</small><Prose text={l.text} />
      </div>)}
    </section>}
  </>;
}

function Connections({ person }: Character) {
  const { index, evidence } = useCast();
  const groups = index.acts.filter(g => g.id !== 'outside' && g.ids.includes(person.id));
  const { production, seed } = person;
  const quest = production?.catalog === 'contracts';
  const record = (catalog: string, id: string, label: string) => <button className="row productionCard"
    key={catalog + '/' + id} onClick={() => evidence(catalog, id)}>
    <div><strong>{label}</strong><small>{title(catalog)} · {id}</small></div><ChevronRight size={16} className="icon" />
  </button>;
  return <>
    <section className="source-block">
      <Heading label="Production" />
      {quest && <p>{person.name} appears in this quest. Its checks apply to the quest package.</p>}
      {production ? record(production.catalog, production.id, quest ? 'Quest package' : person.name)
        : <div className="empty" role="status">No matching production entity.</div>}
    </section>
    {person.game === 'gtai' && <section className="source-block">
      <Heading label="Proposed act placements" />
      {groups.length ? <p>These placements come from project references. They remain proposals.</p>
        : <div className="empty" role="status">No act placement proposed for this character.</div>}
      {groups.map(g => <section className="review" key={g.id}>
        <h4><SheetLink className="link" to={{ group: g.id }}>{g.name}<ArrowUpRight size={16} className="icon" /></SheetLink></h4>
        {person.links.filter(l => l.act === g.id).map((l, i) =>
          <p key={i}><b>{l.source}</b> · {l.title}<br />{l.detail}</p>)}
      </section>)}
    </section>}
    {!!seed?.links.length && <section className="source-block">
      <Heading label="Linked entities" />
      {seed.links.map(l => record(l.catalogId, l.entityId, title(l.role)))}
    </section>}
  </>;
}

function Visual({ person }: Character) {
  const { index, preview, edit, save, busy } = useCast();
  const { draft, look } = person;
  const images = index.art(person);
  const { holder, cols } = useArtColumns(268, 2);
  const files = images.map(im => im.file);
  const held = index.gallery.filter(im => draft?.reviews?.[im.file] && !files.includes(im.file));
  const studies = castRequests.filter(t => draft?.requests?.includes(t) || !images.some(im => im.title.startsWith(t)));
  const change = (patch: CastDraft) => save(person, draftChanges(person, patch));
  function tile(image: typeof images[number], i: number) {
    const review = draft?.reviews?.[image.file];
    return <figure className="image-tile panel" key={image.file}>
      <button className="display-art" aria-label={'Enlarge ' + image.title} onClick={() => preview(images, i)}>
        <picture><img loading="lazy" src={image.thumbnail} alt={image.caption} /></picture><Maximize className="icon" size={18} />
      </button>
      <figcaption><strong>{image.personId !== person.id && index.owner(image) + ' · '}{image.title}</strong>
        <small>{image.px.join(' × ')}</small></figcaption>
      <div className="between">
        <button className="btn" aria-pressed={!i} aria-label={'Set ' + image.title + ' as key art'} disabled={busy}
          onClick={() => { if (i) void change({ files: keyFirst(files, image.file) }); }}>
          <Star className="icon" size={16} />{i ? 'Set key' : 'Key art'}</button>
        <button className="btn" onClick={() => edit({ kind: 'review', person, image })}>
          <Pen className="icon" size={16} />Review</button>
      </div>
      {review && <div className="local-note"><DraftFlag /> <b>{review.value}</b><p>{review.note}</p></div>}
    </figure>;
  }
  return <>
    <section className="visual-head">
      <Heading label={'Visual set · ' + images.length} draft={!!draft?.files || !!draft?.note}>
        <button className="btn primary" onClick={() => edit({ kind: 'set', person })}>
          <Pen className="icon" size={16} />Edit set</button>
      </Heading>
      <div className="look-status">{look ? <>
        <StatusTag level={look.status === 'approved' ? 'ok' : 'warn'} className="tag" word={title(look.status) + ' look'} />
        <span>{[look.approvedAt, look.note].filter(Boolean).join(' · ')}</span>
      </> : 'No look verdict on file.'}</div>
      {draft?.files && look && <small>Approval applies only to the source look.</small>}
      {draft?.note && <div className="local-note"><strong>Art direction</strong><Prose text={draft.note} /></div>}
    </section>
    <div ref={holder} className={images.length > 4 ? 'visual-window' : 'image-grid'}>
      {images.length > 4 ? <WindowList items={images} height={540} rowHeight={430} columns={cols} render={tile} />
        : images.length ? images.map(tile)
          : <div className="empty" role="status">No images in this set. Choose a project reference with Edit set.</div>}
    </div>
    {!!held.length && <section className="source-block">
      <Heading label="Reviews outside the set" />
      {held.map(image => <button key={image.file} className="row" onClick={() => edit({ kind: 'review', person, image })}>
        {image.title} · {draft?.reviews?.[image.file]?.value}<Pen size={16} className="icon" /></button>)}
    </section>}
    <section className="source-block">
      <Heading label="Look review" />
      <p>Save a proposal. The recorded look stays unchanged.</p>
      <div className="review-options">{castDecisions.map(decision =>
        <button className="btn" key={decision} disabled={busy} aria-pressed={draft?.decision === decision}
          onClick={() => change({ decision: draft?.decision === decision ? undefined : decision })}>{decision}</button>)}</div>
    </section>
    {!!studies.length && <section className="source-block">
      <Heading label="Request a new study" />
      <div className="review-options">{studies.map(t => {
        const requested = !!draft?.requests?.includes(t);
        const Icon = requested ? Check : Plus;
        return <button className="btn" key={t} aria-pressed={requested} disabled={busy}
          onClick={() => change({ requests: toggle(draft?.requests ?? [], t) })}>
          <Icon className="icon" size={16} />{t}</button>;
      })}</div>
    </section>}
    {!!person.references.length && <section className="source-block"><Heading label="Casting references" />
      {person.references.map((r, i) => <p key={i}>{r.label} · {r.image ?
        <a className="link" href={r.image} target="_blank" rel="noopener noreferrer">Open casting image
          <ArrowUpRight size={16} className="icon" /></a> : <small>Image unavailable</small>}</p>)}
    </section>}
  </>;
}

const tabs = [
  { id: 'lore', label: 'Lore', icon: BookOpen, body: Lore },
  { id: 'visual', label: 'Visual set', icon: ImageIcon, body: Visual },
  { id: 'voice', label: 'Voice', icon: Volume2, body: Voice },
  { id: 'connections', label: 'Connections', icon: Link2, body: Connections },
] as const;

export function ModelSheet({ person, group }: Character & { group: CastGroup | undefined }) {
  const { address, open, index } = useCast();
  const selected = Math.max(0, tabs.findIndex(t => address.sheet === t.id));
  const tab = tabs[selected] ?? tabs[0];
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const tabsNode = nav.current;
    if (!tabsNode || !tabsNode.contains(document.activeElement)) return;
    tabsNode.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true });
    if (tabsNode.offsetWidth < 610) tabsNode.scrollIntoView({ block: 'nearest' });
  }, [tab, person.id]);
  return <div className="model">
    <Stand person={person} full group={group} />
    <Panel className="sheet-reader panel" data-role="document" style={{ background: 'var(--lab-paper)' }}>
      <nav className="tabs" aria-label="Character sections" data-role="tabs" ref={nav}
        onKeyDown={event => {
          const key = keyAction('tabs', event);
          if (!key) return;
          const i = key === 'first' ? 0 : key === 'last' ? tabs.length - 1
            : (selected + tabs.length + (key === 'next' ? 1 : -1)) % tabs.length;
          event.preventDefault();
          open(sheetFor(person, tabs[i]?.id, group));
        }}>
        {tabs.map(({ id, icon: Icon, label }) => <SheetLink key={id} to={sheetFor(person, id, group)}
          data-tab={id} data-role={id === 'lore' ? 'sheet-tab' : undefined} aria-current={tab.id === id ? 'page' : undefined}>
          <Icon className="icon" size={18} />{label}{id === 'visual' && <b>{index.art(person).length}</b>}
        </SheetLink>)}
      </nav>
      <div key={person.id + '/' + tab.id} className="reading-room" data-role="reading" role="region" tabIndex={0}
        aria-label={person.name + ' · ' + tab.label}><tab.body person={person} /></div>
    </Panel>
  </div>;
}
