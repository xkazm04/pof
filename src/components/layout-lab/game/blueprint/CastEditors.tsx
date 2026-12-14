import { useState, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { Field, Textarea } from '@/components/layout-lab/ui/Field';
import { castReviewValues, type CastDraft, type CastImage, type CastPerson } from '@/lib/games/blueprint/cast';
import { draftChanges, keyFirst, sheetFor, toggle } from './castModel';
import { Face, Find, SheetLink, useCast, type Editor } from './CastParts';
import { Gallery } from './CastArt';
import { keyAction } from './keys';
import { Modal, WindowList } from './widgets';

interface Close { close: () => void }

function SaveStatus() {
  const { busy, error } = useCast();
  return <span role="status">{busy ? 'Saving…' : error || 'Draft only. The project source and approvals stay unchanged.'}</span>;
}

function Form({ children, person, patch, reset, close, title, action = 'Save draft', variant = '', valid = true }: Close & {
  children: ReactNode; person: CastPerson; patch: CastDraft; reset: () => void;
  title: string; action?: string; variant?: string; valid?: boolean;
}) {
  const { save, busy } = useCast();
  return <Modal title={title} close={close} className={'editor ' + variant}>
    <form onSubmit={async e => {
      e.preventDefault();
      if (valid && await save(person, draftChanges(person, patch))) close();
    }}>
      <b>{person.name}</b>
      {children}
      <small><SaveStatus /></small>
      <div className="actions">
        <button type="button" className="link" onClick={reset} disabled={busy}>
          <RotateCcw className="icon" size={16} /> Restore source</button>
        <button type="button" className="btn" onClick={close} disabled={busy}>Cancel</button>
        <button type="submit" className="btn primary" disabled={busy || !valid}>{action}</button>
      </div>
    </form>
  </Modal>;
}

function TextEditor({ person, field, close }: Close & Extract<Editor, { kind: 'text' }>) {
  const doc = typeof field === 'object' ? field : null;
  const bio = field === 'bio';
  const original = doc?.text ?? (bio ? person.lore : '');
  const current = doc ? person.draft?.docs?.[doc.title] : bio ? person.draft?.bio : person.draft?.notes;
  const [value, setValue] = useState(current ?? original);
  const title = doc?.title ?? (bio ? 'Edit lore' : 'Lore note');
  const label = doc ? 'Source excerpt · Markdown' : bio ? 'Character biography' : 'Notes for the next revision';
  const patch = doc ? { docs: { ...person.draft?.docs, [doc.title]: value.trim() } }
    : { [bio ? 'bio' : 'notes']: value.trim() };
  return <Form title={title} person={person} close={close} patch={patch} reset={() => setValue(original)}
    valid={!original || !!value.trim()}>
    <Field label={label} htmlFor="sheet-text">
      <Textarea id="sheet-text" rows={12} maxLength={40000} autoFocus spellCheck value={value}
        required={!!original} onChange={event => setValue(event.currentTarget.value)} />
    </Field>
  </Form>;
}

function ArtEditor({ person, close }: Close & { person: CastPerson }) {
  const { index } = useCast();
  const current = index.art(person);
  const images = [...current, ...index.gallery.filter(im => !current.some(c => c.file === im.file))
    .sort((a, b) => Number(b.personId === person.id) - Number(a.personId === person.id))];
  const [files, setFiles] = useState(() => current.map(im => im.file));
  const [query, change] = useState('');
  const [note, setNote] = useState(person.draft?.note ?? '');
  function reset() { setFiles(person.images.map(im => im.file)); change(''); setNote(''); }
  return <Form title="Edit visual set" person={person} close={close} patch={{ files, note: note.trim() }}
    variant="art-editor" action="Save set" reset={reset}>
    <p>Select project references. Star one to use it as key art. Approval stays with the original look.</p>
    <div className="between">
      <b role="status">{files.length} selected</b>
      <Find label="Find reference" query={query} change={change} onKeyDown={event => {
        const action = keyAction('search', event);
        if (action !== 'open' && action !== 'next') return;
        event.preventDefault();
        event.currentTarget.form?.querySelector<HTMLButtonElement>('.pick button')?.focus();
      }} />
    </div>
    <Gallery query={query} items={images} selection={{ files,
      pick: file => setFiles(toggle(files, file)), star: file => setFiles(keyFirst(files, file)),
    }} />
    <Field label="Art direction" htmlFor="sheet-direction">
      <Textarea id="sheet-direction" rows={3} maxLength={40000} placeholder="Notes for the artist" value={note}
        onChange={event => setNote(event.currentTarget.value)} />
    </Field>
  </Form>;
}

function ReviewEditor({ person, image, close }: Close & { person: CastPerson; image: CastImage }) {
  const previous = person.draft?.reviews?.[image.file];
  const [value, setValue] = useState(previous?.value ?? castReviewValues[0]);
  const [note, setNote] = useState(previous?.note ?? '');
  const patch = { reviews: { ...person.draft?.reviews, [image.file]: { value, note: note.trim() } } };
  return <Form title="Review image" person={person} patch={patch} close={close} variant="review-image"
    reset={() => { setValue(castReviewValues[0]); setNote(''); }}>
    <picture><img src={image.file} alt={image.caption} /></picture>
    <Field label="Proposed action" htmlFor="sheet-action">
      <select id="sheet-action" value={value} onChange={e => setValue(castReviewValues[e.currentTarget.selectedIndex] ?? castReviewValues[0])}>
        {castReviewValues.map(v => <option key={v}>{v}</option>)}
      </select>
    </Field>
    <Field label="Note for the artist" htmlFor="sheet-note">
      <Textarea id="sheet-note" rows={4} maxLength={40000} value={note} onChange={e => setNote(e.currentTarget.value)} />
    </Field>
  </Form>;
}

const labels: Record<string, string> = {
  bio: 'Biography', notes: 'Lore note', docs: 'Source excerpt', files: 'Visual set', note: 'Art direction',
  reviews: 'Image review', decision: 'Look proposal', requests: 'Art requests',
};

function Drafts({ close }: Close) {
  const { index, save, busy } = useCast();
  const [previous, remember] = useState<CastPerson | null>(null);
  const drafts = index.people.filter(p => p.draft);
  const restored = previous && index.byId.get(previous.id);
  function row(p: CastPerson) {
    const draft = p.draft;
    if (!draft) return null;
    return <div className="draft-row">
      <SheetLink className="row" to={sheetFor(p, draft.bio || draft.notes || draft.docs ? 'lore' : 'visual')}>
        <Face person={p} /><div><strong>{p.name}</strong>
          <small>{Object.keys(draft).map(k => labels[k]).join(' · ')}</small></div>
      </SheetLink>
      <button className="btn" disabled={busy} onClick={async () => {
        if (await save(p, null)) remember(p);
      }}>Restore</button>
    </div>;
  }
  return <Modal title="Sheet drafts" className="drafts" close={close}>
    <SaveStatus />
    {previous && restored && restored.revision === previous.revision + 1 && <button className="btn" disabled={busy}
      onClick={async () => { if (await save(restored, previous.draft)) remember(null); }}>
      Undo restore · {previous.name}</button>}
    {drafts.length ? <WindowList items={drafts} height={456} rowHeight={94} render={row} />
      : <div className="empty" role="status">No changes to review.</div>}
  </Modal>;
}

export function EditorDialog({ editor, close }: Close & { editor: Editor }) {
  switch (editor.kind) {
    case 'text': return <TextEditor {...editor} close={close} />;
    case 'set': return <ArtEditor {...editor} close={close} />;
    case 'review': return <ReviewEditor {...editor} close={close} />;
    case 'drafts': return <Drafts close={close} />;
  }
}
