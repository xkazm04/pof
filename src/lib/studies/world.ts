/** What a study is given: the design as plain data, client-safe. Every study is a pure function of it. */
import type { NetEdge, NetNode } from '@/lib/game-net/net';

/** A node of the game net (`docs/architecture/game-net.md`) with the address of its page. */
export interface StudyNode extends NetNode { href?: string }
/** A record of the game's own collections. `node` is its id in the net. Its links are edges of the net. */
export interface StudyRecord {
  id: string; node: string; collection: string; name: string;
  category?: string; tags: string[]; summary?: string;
  data: Record<string, unknown>;
  /** The production steps by their id. */
  parts: Record<string, { state: string; note?: string }>;
  createdAt: string; updatedAt: string; by: string; href?: string;
  unreadable?: true;
}
export interface StudyCollection { id: string; label: string; one?: string; about?: string }
/** One line of the game's history, the newest first. `about` is the decision it speaks of (`decision:<id>`). */
export interface StudyLine { at: string; who: string; kind: string; what: string; about?: string; from?: string; to?: string }
export interface StudyWorld {
  game: string; title: string;
  /** Now, given, so that a study says the same twice. */
  now: string;
  nodes: StudyNode[]; edges: NetEdge[]; lost: { from: string; to: string; why: string }[];
  collections: StudyCollection[]; records: StudyRecord[]; history: StudyLine[];
}

/** What a study answers when what was asked for makes no sense: it reaches the person as it is written (400). */
export class StudyAsk extends Error {}
/** A study: the world and what the address asks for, to what its page draws and an agent reads. */
export type Study = (world: StudyWorld, query: URLSearchParams) => unknown;

/** What a study's page is given. `ask` sets or takes away (null) what it asks for; `data` stays the last answer until the next is there. */
export interface StudyPageProps { gameId: string; data: unknown; query: URLSearchParams; busy: boolean; ask: (next: Record<string, string | null>) => void }
/** Stands where a study is not written yet. */
export const NOT_WRITTEN = { notWritten: true } as const;
