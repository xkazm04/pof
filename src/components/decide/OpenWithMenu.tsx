'use client';

/**
 * The decision header's "⋯" menu: continue this decision in another assistant. "Open with Claude" / "Open with
 * ChatGPT" copy the full hand-off prompt to the clipboard and open the desktop app with it prefilled (`claude://`,
 * `codex://`; see `handoff.ts`), and a toast offers the web chat instead when the app did not open. "Copy prompt",
 * "Copy as a Claude Code command" and "Copy link to this decision" only copy. A plain menu button: arrows move, Escape
 * or an outside click closes, focus returns to the button.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Copy, Link as LinkIcon, MoreHorizontal, SquareTerminal } from 'lucide-react';
import { UI_TIMEOUTS } from '@/lib/constants';
import { buildHandoffPrompt, buildSkillCommand, openPlan, shortPrompt, TARGETS, type HandoffInput, type HandoffTarget } from './handoff';

interface OpenWithMenuProps {
  /** Everything but the page link, which is read from the window on click. */
  handoff: Omit<HandoffInput, 'pageUrl'>;
  /** Opens a deep link; injected by tests (jsdom cannot navigate). */
  openUrl?: (url: string) => void;
  /** Writes the clipboard; injected by tests. */
  copy?: (text: string) => Promise<boolean>;
}

interface Toast { text: string; web?: { name: string; url: string } }

async function clipboardWrite(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const itemsOf = (root: HTMLElement | null): HTMLElement[] => [...(root?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

const pageUrl = (gameId: string, dimension: string) =>
  `${window.location.origin}/decide?g=${encodeURIComponent(gameId)}&d=${encodeURIComponent(dimension)}`;

export function OpenWithMenu({ handoff, openUrl = (u) => window.location.assign(u), copy = clipboardWrite }: OpenWithMenuProps) {
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const items = () => itemsOf(rootRef.current);
  const close = (refocus = true) => { setOpen(false); if (refocus) buttonRef.current?.focus(); };

  // Outside click closes; the first item takes focus on open.
  useEffect(() => {
    if (!open) return;
    itemsOf(rootRef.current)[0]?.focus();
    const onDown = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), UI_TIMEOUTS.injectErrorBanner);
    return () => window.clearTimeout(t);
  }, [toast]);

  const input = (): HandoffInput => ({ ...handoff, pageUrl: pageUrl(handoff.gameId, handoff.dimension) });

  const openWith = async (target: HandoffTarget) => {
    close();
    const i = input();
    const prompt = buildHandoffPrompt(i);
    const plan = openPlan(target, prompt, shortPrompt(i));
    const copied = await copy(prompt);
    openUrl(plan.desktop);
    const name = TARGETS[target].name;
    setToast({
      text: copied
        ? plan.shortened
          ? `Prompt copied - it is long, so paste it into ${name} when the app opens.`
          : 'Prompt copied - paste it if the app opened empty.'
        : `Could not copy the prompt; use "Copy prompt" and paste it into ${name}.`,
      web: { name, url: plan.web },
    });
  };

  const copyOnly = async (what: 'prompt' | 'command' | 'link') => {
    close();
    const i = input();
    const text = what === 'prompt' ? buildHandoffPrompt(i) : what === 'command' ? buildSkillCommand(i) : i.pageUrl;
    const ok = await copy(text);
    const label = what === 'prompt' ? 'Prompt' : what === 'command' ? 'Claude Code command' : 'Link';
    setToast({ text: ok ? `${label} copied.` : `Could not copy the ${label.toLowerCase()} (clipboard refused).` });
  };

  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); list[(at + 1) % list.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); list[(at - 1 + list.length) % list.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); list[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); list[list.length - 1]?.focus(); }
    else if (e.key === 'Tab') close(false);
  };

  return (
    <div className="dc-openwith" ref={rootRef}>
      <button ref={buttonRef} type="button" className="dc-kebab focus-ring" aria-label="More: continue this decision elsewhere"
        aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} title="Open with Claude or ChatGPT"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true); } }}>
        <MoreHorizontal size={18} aria-hidden />
      </button>
      {open && (
        <div id={menuId} className="dc-menu" role="menu" aria-label="Continue this decision" onKeyDown={onMenuKey}>
          <p className="dc-menu-head" aria-hidden>Continue in</p>
          {(['claude', 'chatgpt'] as const).map((t) => (
            <button key={t} type="button" role="menuitem" tabIndex={-1} className="dc-menu-item" data-target={t} onClick={() => void openWith(t)}>
              <span className="dc-brandmark" data-brand={t} aria-hidden>{t === 'claude' ? 'C' : 'G'}</span>
              <span className="dc-menu-text">
                <span className="dc-menu-label">Open with {TARGETS[t].name}</span>
                <span className="dc-menu-sub">Desktop app · prompt copied</span>
              </span>
            </button>
          ))}
          <hr className="dc-menu-sep" />
          <button type="button" role="menuitem" tabIndex={-1} className="dc-menu-item" data-action="copy-prompt" onClick={() => void copyOnly('prompt')}>
            <Copy size={15} aria-hidden className="dc-menu-icon" /><span className="dc-menu-label">Copy prompt</span>
          </button>
          <button type="button" role="menuitem" tabIndex={-1} className="dc-menu-item" data-action="copy-command" onClick={() => void copyOnly('command')}>
            <SquareTerminal size={15} aria-hidden className="dc-menu-icon" /><span className="dc-menu-label">Copy as a Claude Code command</span>
          </button>
          <button type="button" role="menuitem" tabIndex={-1} className="dc-menu-item" data-action="copy-link" onClick={() => void copyOnly('link')}>
            <LinkIcon size={15} aria-hidden className="dc-menu-icon" /><span className="dc-menu-label">Copy link to this decision</span>
          </button>
        </div>
      )}
      {toast && (
        <p className="dc-openwith-toast" role="status" data-testid="openwith-toast">
          {toast.text}
          {toast.web && (
            <> <a className="dc-link" href={toast.web.url} target="_blank" rel="noopener noreferrer">App did not open? Use {toast.web.name} on the web</a></>
          )}
        </p>
      )}
    </div>
  );
}
