/**
 * Pure: what keeps the player from a quest, worked out once. A need of a later act, a loop, a need that names nothing;
 * and who is stuck by it. `cause`: this quest itself is wrong. `after`: a quest before it is. With alternatives
 * (`after`), a quest is stuck only when no way in is left.
 */
import type { StoryProblem, StoryQuest } from '@/lib/floor/model/story';
import { quoted } from './words';

export interface Node {
  id: string; title: string;
  /** Its act's place on the board; `null` when not recorded. */
  act: number | null;
  needs: readonly string[]; after: readonly string[];
  /** Needs that name nothing: the name to say, or `null` when only code could name it. */
  lost: readonly { ref: string; name: string | null }[];
}

export interface Judged { problems: StoryProblem[]; stuck: Map<string, NonNullable<StoryQuest['stuck']>> }

/** `after`: act `a` is played after act `b`. False where nobody recorded their order: that is no fault of the story. */
export function judge(nodes: readonly Node[], after: (a: number, b: number) => boolean = (a, b) => a > b): Judged {
  const by = new Map(nodes.map((n) => [n.id, n])), problems: StoryProblem[] = [], causes = new Map<string, string>();
  const report = (p: StoryProblem, on: readonly string[], say: (id: string) => string) => {
    problems.push(p);
    for (const id of on) if (!causes.has(id)) causes.set(id, say(id));
  };
  const later = (n: Node, id: string) => { const a = by.get(id)?.act; return n.act !== null && a !== null && a !== undefined && after(a, n.act); };
  for (const n of nodes) {
    for (const l of n.lost) {
      const what = l.name === null ? 'something that no quest does' : `${quoted(l.name)}, which is no quest of the game`;
      report({ id: `lost-need:${n.id}:${l.ref}`, kind: 'lost-need', say: `${quoted(n.title)} waits for ${what}.`, quests: [n.id] }, [n.id], () => `It waits for ${what}.`);
    }
    for (const id of n.needs.filter((x) => later(n, x))) {
      const t = quoted(by.get(id)!.title);
      report({ id: `needs-later:${n.id}:${id}`, kind: 'needs-later', say: `${quoted(n.title)} needs ${t}, which comes in a later act.`, quests: [n.id, id] }, [n.id], () => `It needs ${t}, which comes in a later act.`);
    }
    if (!n.needs.some((x) => later(n, x)) && n.after.length && n.after.every((x) => later(n, x))) {
      report({ id: `needs-later:${n.id}`, kind: 'needs-later', say: `Every way into ${quoted(n.title)} comes in a later act.`, quests: [n.id, ...n.after] }, [n.id], () => 'Every way into it comes in a later act.');
    }
  }
  for (const loop of loops(nodes, by)) {
    const [first] = loop, titles = loop.map((id) => quoted(by.get(id)!.title));
    const named = titles.length > 4 ? `${titles.slice(0, 4).join(', ')} and ${titles.length - 4} more` : titles.join(', ');
    const say = loop.length === 1 ? `${titles[0]} needs itself.` : `${named} wait for each other, so none of them can start.`;
    report({ id: `loop:${first}`, kind: 'loop', say, quests: loop }, loop, () => (loop.length === 1 ? 'It needs itself.' : 'It is part of a circle of quests that wait for each other.'));
  }
  const open = reachable(nodes, causes);
  const stuck: Judged['stuck'] = new Map();
  for (const n of nodes) {
    const own = causes.get(n.id);
    if (own) stuck.set(n.id, { kind: 'cause', say: own });
    else if (!open.has(n.id)) {
      const before = [...n.needs, ...n.after].find((id) => by.has(id) && !open.has(id));
      stuck.set(n.id, { kind: 'after', say: before ? `${quoted(by.get(before)!.title)} before it can not be reached.` : 'A quest before it can not be reached.' });
    }
  }
  return { problems, stuck };
}

/** The quests a player can get to: all they need is reachable, and one of their alternatives is. */
function reachable(nodes: readonly Node[], shut: ReadonlyMap<string, unknown>, assume: (id: string) => boolean = () => false): Set<string> {
  const open = new Set<string>(), waits = new Map<string, Node[]>(), known = new Set(nodes.map((n) => n.id));
  const has = (id: string) => assume(id) || open.has(id);
  const todo: Node[] = [];
  const ok = (n: Node) => !open.has(n.id) && !shut.has(n.id) && n.needs.every(has) && (!n.after.length || n.after.some(has));
  for (const n of nodes) for (const x of [...n.needs, ...n.after]) if (known.has(x)) waits.set(x, [...(waits.get(x) ?? []), n]);
  for (const n of nodes) if (ok(n)) { open.add(n.id); todo.push(n); }
  for (let n = todo.pop(); n; n = todo.pop()) for (const m of waits.get(n.id) ?? []) if (ok(m)) { open.add(m.id); todo.push(m); }
  return open;
}

/** The circles of waiting that no way from outside opens, one per circle, members in board order. */
function loops(nodes: readonly Node[], by: ReadonlyMap<string, Node>): string[][] {
  const out: string[][] = [], order = new Map(nodes.map((n, i) => [n.id, i]));
  for (const ids of circles(nodes, by)) {
    const members = ids.map((id) => by.get(id)!), inside = new Set(ids);
    const open = reachable(members, new Map(), (id) => !inside.has(id) && by.has(id));
    if (open.size < members.length) out.push([...ids].sort((a, b) => order.get(a)! - order.get(b)!));
  }
  return out.sort((a, b) => order.get(a[0])! - order.get(b[0])!);
}

/** Tarjan without recursion: the strongly connected groups that hold a circle. */
function circles(nodes: readonly Node[], by: ReadonlyMap<string, Node>): string[][] {
  const next = (id: string) => [...by.get(id)!.needs, ...by.get(id)!.after].filter((x) => by.has(x));
  const index = new Map<string, number>(), low = new Map<string, number>(), stack: string[] = [], on = new Set<string>(), out: string[][] = [];
  const enter = (id: string) => { index.set(id, index.size); low.set(id, index.get(id)!); stack.push(id); on.add(id); return { id, out: next(id), i: 0 }; };
  for (const { id: start } of nodes) {
    if (index.has(start)) continue;
    const work = [enter(start)];
    while (work.length) {
      const top = work[work.length - 1];
      if (top.i < top.out.length) {
        const to = top.out[top.i++];
        if (!index.has(to)) work.push(enter(to));
        else if (on.has(to)) low.set(top.id, Math.min(low.get(top.id)!, index.get(to)!));
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent) low.set(parent.id, Math.min(low.get(parent.id)!, low.get(top.id)!));
      if (low.get(top.id) !== index.get(top.id)) continue;
      const group = stack.splice(stack.lastIndexOf(top.id));
      for (const x of group) on.delete(x);
      if (group.length > 1 || top.out.includes(top.id)) out.push(group);
    }
  }
  return out;
}
