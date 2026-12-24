/**
 * The shell commands the owner's next click leads to, in full and in order, before the click: an agent wrote them and
 * they run on this computer. What follows them (the merge, or the session's commit) is said under them.
 */
import { visibleText } from './visibleText';
import type { ThoughtRuns } from './thoughtModel';
import t from './Thought.module.css';
import ui from './ui.module.css';

function lead(r: ThoughtRuns): string {
  const session = r.worker === 'session';
  const where = session ? "in the game's folder" : "in the thought's own copy of the game";
  const when = r.fit ? 'after you approve the last part' : r.move === 'approve' ? 'after you approve'
    : r.tell ? 'after you tell it again' : 'after you press Resume';
  const saved = r.fit ? 'Approving saves this recipe in the game. ' : '';
  if (!r.commands) return `${saved}The commands of this thought can not be read, so none are listed.`;
  if (!r.commands.length) return `${saved}The recipe names no commands: nothing is run ${when}.`;
  const what = r.commands.length === 1 ? 'this command' : 'these commands, in this order,';
  return `${saved}${session ? 'Your session runs' : 'Poof runs'} ${what} on this computer, ${where}, ${when}.`;
}

function then(r: ThoughtRuns): string {
  if (r.worker === 'session') return 'Poof merges nothing: your session commits the work itself.';
  const into = r.branch ? `the branch ${r.branch}` : "the game's main branch";
  if (!r.commands?.length) return `The work is then merged into ${into}.`;
  return `When ${r.commands.length === 1 ? 'it passes' : 'all of them pass'}, the work is merged into ${into}.`;
}

export function ApplyCommands({ runs }: { runs: ThoughtRuns }) {
  return (
    <section data-role="hall-commands" aria-label="Commands your answer runs">
      <div className={ui.label}>Commands</div>
      <p>{lead(runs)}</p>
      {runs.commands?.length ? (
        <ol className={t.commands}>{runs.commands.map((c, i) => <li key={i}><code>{visibleText(c)}</code></li>)}</ol>
      ) : null}
      <p>{then(runs)}</p>
    </section>
  );
}
