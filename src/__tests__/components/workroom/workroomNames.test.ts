/** The shared controls (Tooltip, Modal, TabBar) paint with the app's own colour names. A work room sets all of them, or a control
 *  mixes the room's ink with the app's dark ground: every tooltip on /voice and /art was dark on dark. */
import fs from 'node:fs';
import { expect, it } from 'vitest';

it('a work room gives every colour name of the app its own value', () => {
  const inline = /@theme inline \{([^}]*)\}/.exec(fs.readFileSync('src/app/globals.css', 'utf8'))![1];
  const names = [...inline.matchAll(/--color-[\w-]+: var\((--[\w-]+)\)/g)].map((m) => m[1]);
  expect(names).toContain('--surface-hover');
  const page = /\.page \{([^}]*)\}/.exec(fs.readFileSync('src/components/workroom/Workroom.module.css', 'utf8'))![1];
  expect(names.filter((n) => !new RegExp(`(?<![\\w-])${n}:`).test(page))).toEqual([]);
});
