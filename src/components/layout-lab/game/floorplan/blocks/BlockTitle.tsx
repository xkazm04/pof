'use client';

/** A block's caption in the hall: its title in sentence case over a hairline, with an optional muted aside ("4 art targets · 1 in game"). */
export function BlockTitle({ title, aside }: { title?: string; aside?: string }) {
  if (!title && !aside) return null;
  return (
    <div className="fp-block-title">
      {title && <h5>{title}</h5>}
      {aside && <span className="fp-block-aside">{aside}</span>}
    </div>
  );
}
