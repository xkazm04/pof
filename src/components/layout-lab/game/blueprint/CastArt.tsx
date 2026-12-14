import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, Maximize, Minus, Plus, Star } from 'lucide-react';
import type { CastImage } from '@/lib/games/blueprint/cast';
import { Find, useCast } from './CastParts';
import { keyAction } from './keys';
import { Modal, WindowList } from './widgets';

interface Camera {
  x: number;
  y: number;
  scale: number;
}
const fitted: Camera = { x: 0, y: 0, scale: 1 };

function ZoomButton({ label, children, run, disabled = false }: {
  label: string; children: ReactNode; run: () => void; disabled?: boolean;
}) {
  return <button aria-label={label} className="ic" disabled={disabled} onClick={run}>{children}</button>;
}

export function Viewer({ items, start, close }: { items: CastImage[]; start: number; close: () => void }) {
  const [i, setIndex] = useState(start);
  const [camera, setCamera] = useState(fitted);
  const view = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const pan = useRef<{ x: number; y: number } | null>(null);
  const selected = items[i];

  // Coordinates use the unscaled image as their unit so pan survives a resize.
  function constrain(next: Camera) {
    const canvas = view.current, img = image.current;
    if (!canvas || !img?.offsetWidth || !img.offsetHeight) return next;
    function bound(delta: number, ratio: number) {
      const limit = Math.max(0, (next.scale - ratio) / 2);
      return Math.max(-limit, Math.min(delta, limit));
    }
    const x = bound(next.x, canvas.clientWidth / img.offsetWidth);
    const y = bound(next.y, canvas.clientHeight / img.offsetHeight);
    return x === next.x && y === next.y ? next : { ...next, x, y };
  }

  const zoom = useCallback((delta: number, x = 0, y = 0) => {
    setCamera(c => {
      if (!delta) return fitted;
      const scale = Math.min(6, Math.max(1, c.scale * 1.25 ** delta));
      return constrain({ scale, x: x + (c.x - x) * scale / c.scale, y: y + (c.y - y) * scale / c.scale });
    });
  }, []);

  function step(dir: number) {
    setIndex(value => (value + dir + items.length) % items.length);
    setCamera(fitted);
    pan.current = null;
  }

  useLayoutEffect(() => {
    const canvas = view.current, img = image.current;
    if (!canvas || !img) return;
    canvas.focus();
    const observer = new ResizeObserver(() => setCamera(constrain));
    observer.observe(canvas);
    observer.observe(img);
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || !event.deltaY || !canvas || !img?.offsetWidth || !img.offsetHeight) return;
      event.preventDefault();
      const bounds = canvas.getBoundingClientRect();
      zoom(-Math.sign(event.deltaY), (event.clientX - bounds.left - bounds.width / 2) / img.offsetWidth,
        (event.clientY - bounds.top - bounds.height / 2) / img.offsetHeight);
    }
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => { observer.disconnect(); canvas.removeEventListener('wheel', wheel); };
  }, [zoom]);

  function keyboard(event: KeyboardEvent<HTMLDialogElement>) {
    const action = keyAction('viewer', event);
    if (!action) return;
    const img = image.current;
    event.preventDefault();
    switch (action) {
      case 'previous': case 'next': step(action === 'next' ? 1 : -1); break;
      case 'enlarge': case 'shrink': case 'fit': zoom(action === 'fit' ? 0 : action === 'enlarge' ? 1 : -1); break;
      default: {
        const dx = action === 'left' ? 54 : action === 'right' ? -54 : 0;
        const dy = action === 'up' ? 54 : action === 'down' ? -54 : 0;
        if (img?.offsetWidth && img.offsetHeight) setCamera(c =>
          constrain({ ...c, x: c.x + dx / img.offsetWidth, y: c.y + dy / img.offsetHeight }));
      }
    }
  }

  if (!selected) return null;
  const { scale, x, y } = camera;
  const transform = 'translate(' + 100 * x + '%, ' + 100 * y + '%) scale(' + scale + ')';
  const controls = <div className="zoom">
    <ZoomButton label="Zoom out" disabled={scale <= 1} run={() => zoom(-1)}><Minus size={20} /></ZoomButton>
    <span aria-live="polite">{Math.round(scale * 100)}%</span>
    <ZoomButton label="Zoom in" disabled={scale >= 6} run={() => zoom(1)}><Plus size={20} /></ZoomButton>
    <ZoomButton label="Fit to view" run={() => zoom(0)}><Maximize size={20} /></ZoomButton>
  </div>;
  return <Modal title={selected.title} className="lightbox" extra={controls} close={close} onKeyDown={keyboard}>
    <div className={'viewer' + (scale > 1 ? ' zoomed' : '')} tabIndex={0} role="region" ref={view}
      aria-label="Image canvas. Arrows pan. Plus and minus zoom. Zero fits. Page Up and Page Down change images."
      onDoubleClick={() => zoom(scale > 1 ? 0 : 3)}
      onPointerDown={e => {
        if (e.button || scale <= 1) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pan.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerMove={e => {
        const img = image.current;
        if (!pan.current || !img?.offsetWidth || !img.offsetHeight) return;
        const dx = (e.clientX - pan.current.x) / img.offsetWidth, dy = (e.clientY - pan.current.y) / img.offsetHeight;
        setCamera(c => constrain({ ...c, x: c.x + dx, y: c.y + dy }));
        pan.current = { x: e.clientX, y: e.clientY };
      }}
      onLostPointerCapture={() => { pan.current = null; }}>
      <picture><img ref={image} alt={selected.caption} src={selected.file} draggable={false} style={{ transform }} /></picture>
    </div>
    <div className="viewerfoot">
      <ZoomButton label="Previous image" run={() => step(-1)} disabled={items.length === 1}><ChevronLeft /></ZoomButton>
      <div className="caption" aria-live="polite">
        <b>{i + 1} / {items.length} · {selected.caption || selected.title}</b>
        <small>{selected.source} · {selected.px.join(' × ')}</small>
      </div>
      <ZoomButton label="Next image" run={() => step(1)} disabled={items.length === 1}><ChevronRight /></ZoomButton>
    </div>
  </Modal>;
}

type Selection = { files: string[]; pick: (file: string) => void; star: (file: string) => void };

export function useArtColumns(minimum: number, maximum = Infinity) {
  const holder = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(Math.min(3, maximum));
  useLayoutEffect(() => {
    const node = holder.current;
    if (!node) return;
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width;
      if (width) setCols(Math.max(1, Math.min(maximum, Math.floor(width / minimum))));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [minimum, maximum]);
  return { holder, cols };
}

export function Gallery({ items, query, selection }: { items: CastImage[]; query: string; selection?: Selection }) {
  const { index, preview } = useCast();
  const compact = !!selection;
  const { holder, cols } = useArtColumns(compact ? 160 : 268);
  const options = items.filter(im => {
    const owner = im.personId ? index.byId.get(im.personId) : null;
    return [index.owner(im), owner?.alias, im.file, im.source, im.title, im.caption].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  const tile = (item: CastImage) => {
    const owner = index.owner(item), name = owner + ' · ' + item.title;
    const content = <><picture><img loading="lazy" src={item.thumbnail} alt="" /></picture>
      <b>{owner}</b><small>{item.title}</small></>;
    if (!selection) return <button className="lib-tile panel" onClick={() => preview(items, items.indexOf(item))}>
      {content}</button>;
    const active = selection.files.includes(item.file);
    return <div className={active ? 'pick chosen' : 'pick'}>
      <button type="button" aria-label={'Include ' + name} aria-pressed={active} onClick={() => selection.pick(item.file)}>
        {content}{active && <Check className="icon" size={18} />}</button>
      {active && <button className="ic" type="button" aria-pressed={selection.files[0] === item.file}
        aria-label={'Use ' + name + ' as key art'} onClick={() => selection.star(item.file)}>
        <Star size={18} /></button>}
    </div>;
  };
  return <div ref={holder} className={compact ? 'picker gallery-window' : 'lib gallery-window'}>
    {options.length ? <WindowList key={query} items={options} columns={cols} rowHeight={compact ? 188 : 272}
      height={compact ? 330 : 575} render={tile} /> : <div className="empty" role="status">No matching references.</div>}
  </div>;
}

export function Library({ close }: { close: () => void }) {
  const { index, read } = useCast();
  const [query, change] = useState('');
  const [documents, setDocuments] = useState(false);
  const docs = index.docs.filter(doc => doc.title.toLowerCase().includes(query.trim().toLowerCase()));
  function tab(doc: boolean) { setDocuments(doc); change(''); }
  return <Modal title="Project library" className="reader library" close={close}>
    <div className="lib-head"><div className="modes">
      <button className="btn" aria-current={!documents || undefined} onClick={() => tab(false)}>Art · {index.gallery.length}</button>
      {!!index.docs.length && <button className="btn" aria-current={documents || undefined}
        onClick={() => tab(true)}>Documents · {index.docs.length}</button>}
    </div><Find label="Find in library" query={query} change={change} /></div>
    {documents ? <div className="lib">{docs.length ? docs.map(doc => <button key={doc.title} className="row"
      onClick={() => read(doc)}>{doc.title}<ChevronRight size={16} className="icon" /></button>)
      : <div className="empty" role="status">No matching references.</div>}</div>
      : <Gallery items={index.gallery} query={query} />}
  </Modal>;
}
