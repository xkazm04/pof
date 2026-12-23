/** The Hall footer (prototype `hall.js` `footer`): back to the plan, the shortcut strip, the session log. */
import { Icon } from './Icon';
import { count } from './format';
import css from './HallApp.module.css';
import ui from './ui.module.css';
import { Tooltip } from '@/components/ui/Tooltip';

export interface HallFooterProps {
  voice: boolean;
  recorded: number;
  onPlan: () => void;
  onKeys: () => void;
  onSession: () => void;
}

export function HallFooter({ voice, recorded, onPlan, onKeys, onSession }: HallFooterProps) {
  return (
    <footer className={css.foot} data-testid="hall-footer">
      <button type="button" className={`${ui.btn} ${css.return}`} onClick={onPlan}>
        <Icon name="back" /> Floor Plan <kbd>Esc</kbd>
      </button>
      <span className={css.keys} aria-label="Shortcuts">
        <span><kbd>J</kbd><kbd>K</kbd> Step</span>
        <span><kbd>1–9</kbd> {voice ? 'Listen' : 'Choose'}</span>
        {voice ? <span><kbd>P</kbd> Pick voice</span> : <span><kbd>N</kbd> Note</span>}
        <span><kbd>↵</kbd> Confirm</span>
      </span>
      <Tooltip content="Keyboard shortcuts (?)">
      <button type="button" className={ui.btn} onClick={onKeys}>
        <Icon name="keys" size={18} /> Shortcuts
      </button>
      </Tooltip>
      <span className={ui.spacer} />
      <button type="button" className={`${ui.btn} ${css.session}`} onClick={onSession}>
        <Icon name="layers" size={16} />
        <span>Session · {recorded ? `${count(recorded, 'write')} recorded` : 'Nothing sent'}</span>
        <Icon name="right" size={13} />
      </button>
    </footer>
  );
}
