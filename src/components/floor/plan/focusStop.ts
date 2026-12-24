/** The plan's keyboard stops in the DOM: a room, a group or a figure of the Hall, each as `<kind>:<id>`. */
export const NAV = '[data-id],[data-fig],[data-group]';

export const splitId = (id: string): [string, string] => { const i = id.indexOf(':'); return [id.slice(0, i), id.slice(i + 1)]; };
export const idOf = (el: HTMLElement) => (el.dataset.id ? `room:${el.dataset.id}` : el.dataset.group ? `grp:${el.dataset.group}` : `fig:${el.dataset.fig}`);

export function focusIn(stage: HTMLElement | null, id: string) {
  const [kind, key] = splitId(id), attr = kind === 'room' ? 'data-id' : kind === 'grp' ? 'data-group' : 'data-fig';
  stage?.querySelector<HTMLElement>(`[${attr}="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
