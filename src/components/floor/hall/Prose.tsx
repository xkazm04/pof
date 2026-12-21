/**
 * Text the read model carries, through the Floor Plan's ONE safe Markdown renderer (`../md`, escape first): the
 * Hall keeps this thin adapter so its call sites pass plain strings and the prototype's string-HTML `MD.render`
 * is not ported.
 */
import { Markdown } from '../md/Markdown';
import ui from './ui.module.css';

export function Prose({ text, className }: { text: string | undefined; className?: string }) {
  if (!text) return null;
  return <Markdown text={text} className={`${ui.prose} ${className ?? ''}`} />;
}
