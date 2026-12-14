'use client';

import { useMemo, useState } from 'react';
import { ChevronRight, Image as ImageIcon, Pen } from 'lucide-react';
import { apiFetch } from '@/lib/api-utils';
import {
  castDraftResultSchema, type CastDoc, type CastDraft, type CastDraftWrite, type CastImage, type CastPerson,
} from '@/lib/games/blueprint/cast';
import type { CastProps } from './shared';
import { projectIndex } from './castModel';
import { Back, CastContext, SheetLink, type Editor } from './CastParts';
import { Fold, Spread, useFold } from './CastFold';
import { Library, Viewer } from './CastArt';
import { EditorDialog } from './CastEditors';
import { ModelSheet, Prose } from './CastSheet';
import { Modal } from './widgets';
import './castExtras.css';

export function Cast(props: CastProps) {
  return <Collection key={props.game} {...props} />;
}

function Collection(props: CastProps) {
  const { address, game, data, tools, onSaved } = props;
  const index = useMemo(() => projectIndex(data, game), [game, data]);
  const fold = useFold(game);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [library, showLibrary] = useState(false);
  const [document, read] = useState<CastDoc | null>(null);
  const [viewer, showViewer] = useState<{ items: CastImage[]; start: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [message, announce] = useState('');
  const person = index.byId.get(address.character ?? '');
  const group = [...index.groups, ...index.acts].find(g =>
    g.id === address.group && (!address.character || (person && g.ids.includes(person.id))));
  const changed = index.people.filter(p => p.draft).length;

  function edit(next: Editor | null) {
    if (busy) return;
    fail('');
    setEditor(next);
  }
  async function save(source: CastPerson, draft: CastDraft | null) {
    if (busy) return false;
    setBusy(true);
    fail('');
    try {
      const request: CastDraftWrite = { game, id: source.id, revision: source.revision, draft };
      const raw = await apiFetch<unknown>('/api/games/blueprint/draft', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
      });
      const result = castDraftResultSchema.parse(raw);
      if (result.id !== request.id || result.game !== game || result.revision !== request.revision + 1) {
        throw new Error('Save response did not match this revision. Refresh to check the sheet.');
      }
      onSaved({ ...source, ...result });
      announce(source.name + (result.draft ? ' draft saved.' : ' source restored.'));
      return true;
    } catch (reason) {
      fail(reason instanceof Error ? reason.message : 'Could not save this sheet.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  const toolbar = <>
    <div className="launcher">
      {tools}
      <button className="btn" onClick={() => edit({ kind: 'drafts' })}>
        <Pen className="icon" size={17} />Drafts <b>{changed}</b>
      </button>
    </div>
    <button className="btn" onClick={() => showLibrary(true)}>
      <ImageIcon className="icon" size={18} />Art library <b>{index.gallery.length}</b>
    </button>
  </>;
  return <CastContext.Provider value={{
    ...props, index, error, busy, save, edit, read,
    open: to => { edit(null); props.open(to); },
    preview: (items, start) => showViewer({ items, start }),
  }}>
    <div className="cast-surface" data-game={game}>
      <span className="sr" role="status">{message}</span>
      {error && !editor && <div className="notice" role="alert">{error}</div>}
      {person || group ? <>
        <div className="subhead">
          <nav className="crumbs" aria-label="Breadcrumb"><Back />
            {group && <><ChevronRight size={14} className="icon" />
              {person ? <SheetLink className="link" to={{ group: group.id }}>{group.name}</SheetLink> : group.name}</>}
            {person && <><ChevronRight size={14} className="icon" />{person.name}</>}
          </nav>
          <div className="extras">{toolbar}</div>
        </div>
        {person ? <ModelSheet person={person} group={group} /> : group && <Spread group={group} />}
      </> : index.people.length ? <Fold state={fold} tools={toolbar} />
        : <div className="empty" role="status">No cast sheets on file for this game.</div>}
      {library && <Library close={() => showLibrary(false)} />}
      {editor && <EditorDialog editor={editor} close={() => edit(null)} />}
      {document && <Modal className="reader document" title={document.title} close={() => read(null)}>
        {document.title === 'Character seed' ? <pre>{document.text}</pre> : <Prose text={document.text} />}
      </Modal>}
      {viewer && <Viewer {...viewer} close={() => showViewer(null)} />}
    </div>
  </CastContext.Provider>;
}
