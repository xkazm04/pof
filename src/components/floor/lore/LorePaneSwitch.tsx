/** On a phone: which of the lore room's three panes shows. */
import type { Pane } from './onePane';
import s from './LoreBoard.module.css';

export interface LorePaneSwitchProps { pane: Pane; holes: number; selected: boolean; onShow: (pane: Pane) => void }

export function LorePaneSwitch({ pane, holes, selected, onShow }: LorePaneSwitchProps) {
  const items: readonly [Pane, string][] = [['holes', `Holes ${holes}`], ['board', 'Board'], ['entry', 'Chosen']];
  return (
    <nav className={s['lx-panes']} aria-label="What to show">
      {items.map(([id, label]) => (
        <button key={id} type="button" data-pane-to={id} aria-pressed={pane === id} disabled={id === 'entry' && !selected} onClick={() => onShow(id)}>{label}</button>
      ))}
    </nav>
  );
}
