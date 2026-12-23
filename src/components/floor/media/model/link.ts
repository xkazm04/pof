/** Two models looked at from the same side: what one camera does, the other follows. */

/** Where a camera stands around its model: the angles, how far in units of the framed radius, and how far it was moved aside. */
export interface Stand { theta: number; phi: number; reach: number; shift: [number, number, number] }

export class ViewLink {
  private readonly all = new Set<(s: Stand) => void>();
  last?: Stand;
  join(follow: (s: Stand) => void): () => void {
    this.all.add(follow);
    if (this.last) follow(this.last);
    return () => { this.all.delete(follow); };
  }
  move(from: (s: Stand) => void, s: Stand): void {
    this.last = s;
    for (const f of this.all) if (f !== from) f(s);
  }
}
