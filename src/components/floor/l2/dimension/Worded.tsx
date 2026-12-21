/** Somebody's sentence with every word kept: paths, commands and data names in it are set as code and break at their
 *  separators, so a long path wraps inside its column. */
import { Fragment } from 'react';
import { codeParts } from '@/lib/floor/model/l2/codeText';
import { plain } from '../parts';
import s from './dimension.module.css';

export function Worded({ children }: { children: string }) {
  return codeParts(plain(children)).map((p, i) => (p.code
    ? <code key={i} className={s.code}>{p.text.split(/(?<=[\\/])/).map((x, k) => <Fragment key={k}>{k > 0 && <wbr />}{x}</Fragment>)}</code>
    : <Fragment key={i}>{p.text}</Fragment>));
}
