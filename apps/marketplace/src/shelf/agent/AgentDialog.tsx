'use client';
/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// The agent hand-off dialog: one sentence to paste into any AI coding agent (it names the public repository and
// START.md, and carries the page's genre, framework or inspiration), the Claude Code plugin commands, and what the
// agent will do. On a phone that can share, the sentence can be sent to the visitor's computer. Mount it once per page; open it with openAgent() from ./openAgent. Self-contained: its own
// stylesheet, no page styles needed.
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { Icon } from '../icons';
import { closeEntry, openEntry } from '../runtime/layerHistory';
import { prefersReducedMotion, puff, slideIn } from '../runtime/motion';
import styles from './AgentDialog.module.css';
import { AGENT_STEPS, handoffLabel, PLUGIN_COMMANDS, startSentence, type HandoffContext } from './handoff';
import { OPEN_AGENT_EVENT, type OpenAgentOptions } from './openAgent';

type Copyable = 'sentence' | 'plugin';
const SENTENCE_ID = 'agent-sentence';
const PLUGIN_ID = 'agent-plugin';

interface State {
  readonly source: HandoffContext | undefined;
  readonly expanded: boolean;
  /** Which copy button last succeeded (its label reads "Copied"). */
  readonly copied: Copyable | null;
  /** The live line under the sentence or the commands. */
  readonly status: { readonly of: Copyable; readonly text: string } | null;
}

const fresh = (o: OpenAgentOptions): State => ({ source: o.source, expanded: !!o.expanded, copied: null, status: null });

/** A touch device that can share: no coding agent runs on it, so the sentence has to reach the visitor's computer. */
const canSend = (): boolean => typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;

/** The Clipboard API, falling back to a hidden textarea and execCommand where it is refused. */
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
  const stepsRef = useRef<HTMLOListElement>(null);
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
      stepsRef.current?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }),
    );
    return () => cancelAnimationFrame(id);
  }, [expanded]);

  const onBackdrop = (e: MouseEvent<HTMLDialogElement>) => {
    const d = dialog.current;
    if (!d || e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) requestClose();
  };

  const copy = async (what: Copyable, e: MouseEvent<HTMLButtonElement>) => {
    if (!state) return;
    if (e.detail) puff(e.clientX, e.clientY, 64, styles.puff);
    const button = e.currentTarget;
    const content = what === 'sentence' ? startSentence(state.source) : PLUGIN_COMMANDS.join('\n');
    const ok = await copyText(content, button.parentElement ?? document.body, button);
    const text = ok
      ? what === 'sentence'
        ? 'Copied. Paste it into your agent.'
        : 'Copied. Paste them into Claude Code, one at a time.'
      : what === 'sentence'
        ? 'Copying did not work here: select the sentence above and copy it.'
        : 'Copying did not work here: select the commands above and copy them.';
    setState((s) => (s ? { ...s, copied: ok ? what : null, status: { of: what, text } } : s));
  };

  const send = async () => {
    if (!state) return;
    let text = 'Shared. Open it on your computer and paste it into your agent.';
    try {
      await navigator.share({ title: 'Start a game with Poof', text: startSentence(state.source) });
    } catch (e) {
      // Closing the share sheet is the visitor's choice, not a failure.
      text = (e as { name?: string } | null)?.name === 'AbortError' ? '' : 'Sharing did not work here: copy the sentence instead.';
    }
    setState((s) => (s ? { ...s, status: { of: 'sentence', text } } : s));
  };

  const sendable = state !== null && canSend();
  const label = handoffLabel(state?.source);
  const status = (of: Copyable) => (
    <span role="status" className={styles.report}>
      {state?.status?.of === of ? state.status.text : ''}
    </span>
  );

  return (
    <dialog ref={dialog} className={styles.dialog} aria-label="Start with an agent" data-view="agent" onClick={onBackdrop}>
      {state && (
        <>
          <div className={styles.nav}>
            <button type="button" className={styles.goBack} onClick={requestClose}>
              <Icon name="left" />
              Back
            </button>
            <span>Your agent</span>
            <button type="button" title="Close window" aria-label="Close window" onClick={requestClose}>
              <Icon name="close" size={20} />
            </button>
          </div>
          <div className={styles.body}>
            <div className={styles.desk}>
              <div className={styles.helper}>
                <img src="/art/shelf/agent.webp" alt="Illustration of the studio assistant" />
                <span className={styles.stamp}>Illustration</span>
              </div>
              <div className={styles.copy}>
                <h2>Start with an agent</h2>
                <p>
                  Paste this into your AI coding agent (such as Claude Code or OpenAI Codex). It sets up Poof and opens your game, ready to play, in about a
                  minute.
                </p>
                {label && (
                  <div className={styles.direction}>
                    <Icon name="star" />
                    {label}
                  </div>
                )}
                <div className={styles.handoff}>
                  <p id={SENTENCE_ID} className={styles.sentence} data-handoff="sentence">
                    {startSentence(state.source)}
                  </p>
                  {sendable && <p>Your agent runs on your computer, so send the sentence there.</p>}
                  <div className={styles.copyRow}>
                    {sendable && (
                      <button type="button" className={styles.primary} data-copy="share" onClick={() => void send()}>
                        <Icon name="external" />
                        Send it to my computer
                      </button>
                    )}
                    <button
                      type="button"
                      className={sendable ? styles.secondary : styles.primary}
                      aria-label={state.copied === 'sentence' ? 'Copied the sentence' : 'Copy the sentence'}
                      aria-describedby={SENTENCE_ID}
                      data-copy="sentence"
                      onClick={(e) => void copy('sentence', e)}
                    >
                      <Icon name={state.copied === 'sentence' ? 'check' : 'copy'} />
                      {state.copied === 'sentence' ? 'Copied' : 'Copy'}
                    </button>
                    {status('sentence')}
                  </div>
                </div>
                <div className={styles.plugin}>
                  <h3>Using Claude Code? Add Poof as a plugin</h3>
                  <pre id={PLUGIN_ID} className={styles.commands} tabIndex={0}>
                    {PLUGIN_COMMANDS.join('\n')}
                  </pre>
                  <div className={styles.copyRow}>
                    <button
                      type="button"
                      className={styles.secondary}
                      aria-label={state.copied === 'plugin' ? 'Copied the plugin commands' : 'Copy the plugin commands'}
                      aria-describedby={PLUGIN_ID}
                      data-copy="plugin"
                      onClick={(e) => void copy('plugin', e)}
                    >
                      <Icon name={state.copied === 'plugin' ? 'check' : 'copy'} />
                      {state.copied === 'plugin' ? 'Copied' : 'Copy commands'}
                    </button>
                    {status('plugin')}
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.textLink}
                  aria-expanded={state.expanded}
                  aria-controls="agent-steps"
                  onClick={() => setState((s) => (s ? { ...s, expanded: !s.expanded } : s))}
                >
                  What your agent will do <Icon name="down" />
                </button>
                <ol id="agent-steps" ref={stepsRef} className={styles.steps} hidden={!state.expanded}>
                  {AGENT_STEPS.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </>
      )}
    </dialog>
  );
}

export default AgentDialog;
