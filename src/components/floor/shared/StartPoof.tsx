'use client';

/**
 * How to start Poof, shown where Poof did not answer: the command for the person who runs it, and the sentence for the
 * person who asks an agent. The port is this page's own. No folder is named: the page does not know it.
 */
import { useSyncExternalStore } from 'react';
import { CopyButton } from './CopyButton';
import s from './StartPoof.module.css';

/** Whether an error says that no answer came at all, so starting Poof may be what is needed. */
export const notAnswering = (error: string): boolean =>
  /did not answer|did not reply|does not answer|failed to fetch|network|load failed|offline|could not be reached|live line/i.test(error);

const never = () => () => {};
const pagePort = (): string => window.location.port || (window.location.protocol === 'https:' ? '443' : '80');

export const startCommand = (port: string): string => `npm run dev -- -p ${port}`;
export const startSentence = (port: string): string =>
  `Start Poof. In the Poof folder on this computer run "${startCommand(port)}" and leave it running.`;

export function StartPoof() {
  const port = useSyncExternalStore(never, pagePort, () => '');
  if (!port) return null;
  return (
    <div className={s.how} data-role="start-poof">
      <p>If Poof is not running, start it. On the computer it runs on, in Poof&rsquo;s own folder, run:</p>
      <code>{startCommand(port)}</code>
      <CopyButton text={startCommand(port)} label="Copy the command" />
      <p>Or ask your agent: {'\u201C'}Start Poof{'\u201D'}.</p>
      <CopyButton text={startSentence(port)} label="Copy the sentence" />
      <p>When it runs, press Try again.</p>
    </div>
  );
}
