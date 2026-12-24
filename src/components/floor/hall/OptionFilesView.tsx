'use client';

/** Everything an option holds, each kind in the viewer that knows it, and what can not be shown with its reason. */
import { useState } from 'react';
import type { OptionFile, Unshown } from '@/lib/decision-studio/optionFiles';
import AudioPlayer from '../media/AudioPlayer';
import VideoPlayer from '../media/VideoPlayer';
import ModelViewer from '../media/model';
import p from './Player.module.css';
import ui from './ui.module.css';

const shortName = (name: string) => name.split('/').pop() ?? name;
const TEXT_SHOWN = 200_000;

function Pictures({ files }: { files: OptionFile[] }) {
  const [big, setBig] = useState<string>();
  return (
    <div className={p.pictures} data-role="hall-option-pictures">
      {files.map((f) => (
        <figure key={f.path} data-big={big === f.path || undefined}>
          <button type="button" className={`${ui.btn} ${p.picture}`} aria-pressed={big === f.path} aria-label={`Enlarge ${shortName(f.name)}`} onClick={() => setBig(big === f.path ? undefined : f.path)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- Studio media served as a file; an SVG stays a picture here */}
            <img src={f.url} alt={shortName(f.name)} loading="lazy" />
          </button>
          <figcaption>{f.name}</figcaption>
        </figure>
      ))}
    </div>
  );
}

function TextFile({ file }: { file: OptionFile }) {
  const [text, setText] = useState<string>();
  const read = () => {
    if (text !== undefined) return;
    fetch(file.url).then(async (r) => setText(r.ok ? (await r.text()).slice(0, TEXT_SHOWN) : 'The file could not be read.'), () => setText('The file could not be read.'));
  };
  return (
    <details className={p.textfile} onToggle={(e) => { if (e.currentTarget.open) read(); }}>
      <summary>{file.name}</summary>
      <pre>{text ?? 'Reading…'}</pre>
    </details>
  );
}

function Model({ file, gameId }: { file: OptionFile; gameId: string }) {
  const [open, setOpen] = useState(false);
  const urlOf = (path: string) => `/api/games/${encodeURIComponent(gameId)}/studio/file/${path.split('/').map(encodeURIComponent).join('/')}`;
  return open ? <div className={p.model}><ModelViewer path={file.path} urlOf={urlOf} name={shortName(file.name)} /></div>
    : <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => setOpen(true)}>Open 3D model {file.name}</button>;
}

export function OptionFilesView({ gameId, files, unshown }: { gameId: string; files: OptionFile[]; unshown: Unshown[] }) {
  const of = (kind: OptionFile['kind']) => files.filter((f) => f.kind === kind);
  const pictures = of('picture');
  return (
    <>
      {pictures.length ? <Pictures files={pictures} /> : null}
      {of('video').map((f) => <div key={f.path} className={p.video}><VideoPlayer src={f.url} label={f.name} /></div>)}
      {of('sound').map((f) => <AudioPlayer key={f.path} src={f.url} label={f.name} />)}
      {of('model').map((f) => <Model key={f.path} file={f} gameId={gameId} />)}
      {of('text').map((f) => <TextFile key={f.path} file={f} />)}
      {unshown.length ? (
        <div className={ui.rounded} data-role="hall-option-unshown">
          <strong>Not shown</strong>
          <ul>{unshown.map((u) => <li key={u.name}><b>{u.name}</b>: {u.why}</li>)}</ul>
        </div>
      ) : null}
    </>
  );
}
