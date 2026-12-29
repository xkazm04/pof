'use client';

/** A link to a place of the Floor Plan: followed in the app; a new tab stays the browser's. */
import type { AnchorHTMLAttributes, MouseEvent } from 'react';
import type { FloorAt } from '@/lib/floor/url';
import { hrefWithAt, navigate } from '../shell/route';

export function PlaceLink({ at, children, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { at: FloorAt }) {
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(at);
    onClick?.(e);
  };
  return <a {...rest} href={hrefWithAt(at)} onClick={go}>{children}</a>;
}
