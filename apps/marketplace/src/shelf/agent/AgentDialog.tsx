'use client';
/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// The agent onboarding dialog (prototype studio.js `agentPage`, `reading`, `share`): SKILL.md for Claude
// Code, AGENTS.md for OpenAI Codex, a prompt for any agent; download, copy, read. Mount it once per page;
// open it with openAgent() from ./openAgent. Self-contained: its own stylesheet, no page styles needed.
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { Icon } from '../icons';
import { closeEntry, openEntry } from '../runtime/layerHistory';
import { prefersReducedMotion, puff, slideIn } from '../runtime/motion';
import styles from './AgentDialog.module.css';
import { AGENTS, directionLabel, instructions, type AgentSource } from './instructions';
import { OPEN_AGENT_EVENT, type OpenAgentOptions } from './openAgent';

type FileIndex = 0 | 1 | 2;
const TOP_STATUS = 'Download a file or copy the prompt.';
const READER_STATUS = 'Preview · Nothing installs';
/** How long a downloaded file's object URL is kept before it is revoked (prototype: 3.5 s). */
const REVOKE_MS = 3500;

interface State {
  readonly source: AgentSource | undefined;
  readonly expanded: boolean;
  readonly reader: FileIndex;
  readonly topStatus: string;
  readonly readerStatus: string;
  readonly prepared: FileIndex | null;
}

const fresh = (o: OpenAgentOptions): State => ({
  source: o.source,
  expanded: !!o.expanded,
  reader: 0,
  topStatus: TOP_STATUS,
  readerStatus: READER_STATUS,
  prepared: null,
});

function download(name: string, content: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), REVOKE_MS);
}

async function copyText(content: string, host: HTMLElement, button: HTMLElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(content);
    return true;
  } catch {
    const temp = document.createElement('textarea');
    temp.value = content;
    temp.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    host.appendChild(temp);
    temp.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    temp.remove();
    button.focus({ preventScroll: true });
    return copied;
  }
}

export function AgentDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const entry = useRef<number | null>(null);
  const returnFocus = useRef<Element | null>(null);
  const [state, setState] = useState<State | null>(null);

  const shut = useCallback(() => {
    entry.current = null;
    setState(null);
    dialog.current?.close();
    const back = returnFocus.current;
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
  }, []);

  const requestClose = useCallback(() => {
    if (entry.current !== null) closeEntry(entry.current);
    else shut();
  }, [shut]);

  // openAgent() anywhere on the page
  useEffect(() => {
    const onOpen = (e: Event) => {
      const options = (e as CustomEvent<OpenAgentOptions>).detail ?? {};
      if (entry.current === null) {
        returnFocus.current = document.activeElement;
        entry.current = openEntry(shut);
      }
      setState(fresh(options));
    };
    window.addEventListener(OPEN_AGENT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_AGENT_EVENT, onOpen);
  }, [shut]);

  // Show the window once its content is in the DOM; focus Back, slide the body in.
  const isOpen = state !== null;
  useEffect(() => {
    const d = dialog.current;
    if (!d || !isOpen) return;
    if (!d.open) d.showModal();
    d.scrollTop = 0;
    d.querySelector<HTMLElement>(`.${styles.goBack}`)?.focus({ preventScroll: true });
    slideIn(d.querySelector(`.${styles.body}`), false);
  }, [isOpen]);

  // Chrome may close a dialog on a second Escape without asking; keep the history entry in step.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      requestClose();
    };
    const onClose = () => {
      if (entry.current !== null) requestClose();
    };
    d.addEventListener('cancel', onCancel);
    d.addEventListener('close', onClose);
    return () => {
      d.removeEventListener('cancel', onCancel);
      d.removeEventListener('close', onClose);
    };
  }, [requestClose]);

  const expanded = state?.expanded ?? false;
  useEffect(() => {
    if (!expanded) return;
    const id = requestAnimationFrame(() =>
      readerRef.current?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }),
    );
    return () => cancelAnimationFrame(id);
  }, [expanded]);

  const onBackdrop = (e: MouseEvent<HTMLDialogElement>) => {
    const d = dialog.current;
    if (!d || e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) requestClose();
  };

  const press = (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail) puff(e.clientX, e.clientY, 64, styles.puff);
  };

  const share = async (i: FileIndex, button: HTMLElement, where: 'top' | 'reader') => {
    if (!state) return;
    const content = instructions(i, state.source);
    let text: string;
    let expand = false;
    if (i !== 2) {
      download(AGENTS[i].file, content);
      text = i
        ? 'Put AGENTS.md in your game’s project folder, the folder Codex works in.'
        : 'Put SKILL.md in a folder named poof, inside your skills folder (.claude/skills/ in your project).';
    } else {
      const copied = await copyText(content, button.parentElement ?? document.body, button);
      text = copied ? 'Prompt copied. Paste it into your agent.' : 'Select and copy the prompt below.';
      expand = !copied;
    }
    setState((s) => {
      if (!s) return s;
      const next = { ...s, reader: i, expanded: s.expanded || expand };
      if (where === 'reader') return { ...next, readerStatus: text };
      // A press in the top group re-reads the reader for the chosen file (its status starts over).
      return { ...next, topStatus: text, prepared: i, readerStatus: READER_STATUS };
    });
  };

  const label = directionLabel(state?.source);

  return (
    <dialog ref={dialog} className={styles.dialog} aria-label="Agent preview" data-view="agent" onClick={onBackdrop}>
      {state && (
        <>
          <div className={styles.nav}>
            <button type="button" className={styles.goBack} onClick={requestClose}>
              <Icon name="left" />
              Back
            </button>
            <span>Agent preview</span>
            <button type="button" title="Close window" aria-label="Close window" onClick={requestClose}>
              <Icon name="close" size={20} />
            </button>
          </div>
          <div className={styles.body}>
            <div className={styles.desk}>
              <div className={styles.helper}>
                <img src="/art/shelf/agent.webp" alt="Studio assistant key art" />
                <span className={styles.stamp}>Illustration</span>
              </div>
              <div className={styles.copy}>
                <h2>Start with an agent</h2>
                <p>
                  An agent is your AI coding agent (such as Claude Code or OpenAI Codex), the assistant that builds the game on your computer. Poof isn’t published
                  yet: save the instructions for later. Nothing installs in this preview.
                </p>
                {label && (
                  <div className={styles.direction}>
                    <Icon name="star" />
                    {label}
                  </div>
                )}
                <div className={styles.transfers}>
                  {AGENTS.map((a, i) => (
                    <button
                      key={a.file}
                      type="button"
                      className={`${styles.agentButton}${state.prepared === i ? ` ${styles.prepared}` : ''}`}
                      aria-label={`${a.name} · ${a.action}${i === 2 ? '' : ` ${a.file}`}`}
                      onClick={(e) => {
                        press(e);
                        void share(i as FileIndex, e.currentTarget, 'top');
                      }}
                    >
                      <strong>{a.name}</strong>
                      <span>{i === 2 ? a.action : `${a.action} · ${a.file}`}</span>
                      <Icon name={a.icon} size={22} />
                    </button>
                  ))}
                  <div className={styles.report}>
                    <span role="status">{state.topStatus}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.textLink}
                  aria-expanded={state.expanded}
                  onClick={() => setState((s) => (s ? { ...s, expanded: !s.expanded, readerStatus: READER_STATUS } : s))}
                >
                  Read instructions <Icon name="down" />
                </button>
              </div>
            </div>
            <div className={styles.reader} ref={readerRef} hidden={!state.expanded}>
              {state.expanded && (
                <>
                  <div className={styles.reading}>
                    {AGENTS.map((a, i) => (
                      <button
                        key={a.file}
                        type="button"
                        aria-pressed={state.reader === i}
                        onClick={() => setState((s) => (s ? { ...s, reader: i as FileIndex, readerStatus: READER_STATUS } : s))}
                      >
                        {a.name}
                      </button>
                    ))}
                  </div>
                  <pre className={styles.pre} tabIndex={0}>
                    {instructions(state.reader, state.source)}
                  </pre>
                  <div className={`${styles.transfers} ${styles.readerAction}`}>
                    <button
                      type="button"
                      className={styles.primary}
                      onClick={(e) => {
                        press(e);
                        void share(state.reader, e.currentTarget, 'reader');
                      }}
                    >
                      <Icon name={AGENTS[state.reader].icon} />
                      {state.reader === 2 ? 'Copy prompt' : `Download ${AGENTS[state.reader].file}`}
                    </button>
                    <div className={styles.report}>
                      <span role="status">{state.readerStatus}</span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </dialog>
  );
}

export default AgentDialog;
