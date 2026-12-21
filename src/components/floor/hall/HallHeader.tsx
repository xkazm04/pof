/** The Hall header (prototype `hall.js` `tabs`): symbol, title, pending count, the sections, the working agents. */
import { Icon, type IconName } from './Icon';
import type { TabInfo, HallTab } from './queue';
import css from './HallApp.module.css';
import ui from './ui.module.css';

export interface HallHeaderProps {
  hallArt: string;
  agentArt: string;
  /** "N pending decisions", or the game's no-source sentence. */
  pendingText: string;
  tabs: TabInfo[];
  active: HallTab | null;
  working: number;
  onTab: (t: HallTab) => void;
  onAgents: () => void;
}

export function HallHeader({ hallArt, agentArt, pendingText, tabs, active, working, onTab, onAgents }: HallHeaderProps) {
  return (
    <header className={css.head}>
      <div className={css.brand}>
        {/* eslint-disable-next-line @next/next/no-img-element -- theme art served as a plain file (no re-encode) */}
        <img src={hallArt} alt="" />
        <div>
          <h1 className={css.title} tabIndex={-1} id="hall-title">The Hall</h1>
          <div className={css.brandSub}>{pendingText}</div>
        </div>
      </div>
      <nav aria-label="Hall sections" className={css.tabs} data-role="hall-section-bar">
        {tabs.map((t) => (
          <button key={t.id} type="button" className={css.tab} aria-pressed={active === t.id} onClick={() => onTab(t.id)}>
            <Icon name={t.icon as IconName} size={20} />
            <span>{t.label}</span>
            <b>{t.count}</b>
          </button>
        ))}
      </nav>
      <div className={css.team}>
        <button type="button" className={`${ui.btn} ${css.teamBtn}`} onClick={onAgents} title="Agent activity and demo" aria-label={`${working} agents working: agent activity`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- theme art served as a plain file */}
          <img src={agentArt} alt="" />
          <span>{working} working</span>
          <Icon name="more" size={14} />
        </button>
      </div>
    </header>
  );
}
