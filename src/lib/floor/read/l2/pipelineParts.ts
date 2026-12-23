/** Server-only: what the opening views of the pipeline records share. */
import type { Block } from '@/lib/floor/model/l2/pipelineBlocks';
import type { L2Link } from '@/lib/floor/model/l2Base';
import { label } from './pipelineBlocks';

export interface Overview { blocks: Block[]; figures?: { label: string; value: string | number }[]; intro?: string; caveat?: string; links?: L2Link[] }

export const at = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const some = <T,>(b: T | undefined | false | ''): T[] => (b ? [b] : []);

/** `A_Vael_PrologueTheFall_WalkEntry` -> "Walk entry": the last word group of an asset name. */
export const shortName = (id: string): string => label(id.replace(/^[A-Z]{1,3}_/, '').split('_').pop() ?? id);
