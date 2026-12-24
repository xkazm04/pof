'use client';

/**
 * One playable option, running: the page an agent wrote, framed with scripts and nothing else (the file route also
 * cuts it off from the network). Its own bar stays outside the frame, so stop, restart and fullscreen always answer.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import p from './Player.module.css';
import ui from './ui.module.css';

type Load = 'loading' | 'ready' | 'running' | { why: string };

export function PlayFrame({ src, label }: { src: string; label: string }) {
  const pane = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState({ n: 0, on: true });
  const [load, setLoad] = useState<Load>('loading');
  const again = () => { setLoad('loading'); setRun((r) => ({ n: r.n + 1, on: true })); };
  // A frame says "loaded" also for a refusal, so the page is asked for first.
  useEffect(() => {
    if (!run.on) return;
    let live = true;
    fetch(src, { method: 'HEAD' }).then((res) => {
      if (live) setLoad(res.ok ? 'ready' : { why: res.status === 404 ? 'Its page is not there any more.' : `Poof could not serve its page (error ${res.status}).` });
    }, () => { if (live) setLoad({ why: 'Poof did not answer.' }); });
    return () => { live = false; };
  }, [src, run]);
  const full = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void pane.current?.requestFullscreen();
  };
  const failed = typeof load === 'object';
  return (
    <div ref={pane} className={p.pane} data-role="hall-play-pane">
      <div className={p.bar}>
        <b>{label}</b>
        <span className={ui.spacer} />
        <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={again}><Icon name="play" size={14} /> {run.on ? 'Restart' : 'Play again'}</button>
        {run.on ? <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => setRun((r) => ({ ...r, on: false }))}><Icon name="pause" size={14} /> Stop</button> : null}
        {typeof document !== 'undefined' && document.fullscreenEnabled ? <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={full}><Icon name="expand" size={14} /> Fullscreen</button> : null}
      </div>
      <div className={p.screen}>
        {!run.on ? <p className={p.note}>Stopped.</p>
          : failed ? <p className={p.note} role="alert">This page did not load. {(load as { why: string }).why} Ask the agent to add the option again.</p>
            : (
              <>
                {load === 'ready' || load === 'running' ? (
                  <iframe key={run.n} className={p.frame} src={src} aria-label={`Playable option ${label}`} sandbox="allow-scripts" allow="gamepad" referrerPolicy="no-referrer" onLoad={() => setLoad('running')} />
                ) : null}
                {load !== 'running' ? <p className={p.note} role="status">Loading…</p> : null}
              </>
            )}
      </div>
    </div>
  );
}
