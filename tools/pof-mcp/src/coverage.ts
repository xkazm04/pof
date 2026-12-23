/**
 * Coverage maps, kept honest by schema.test.ts and routes.test.ts.
 *
 * A tool may lack a static `example` only with a reason in EXAMPLE_SKIP (it writes, spends, or needs an id a
 * fresh database does not have). Never skip to dodge a real failure.
 */

/** tool name -> why it has no static contract example. */
export const EXAMPLE_SKIP: Record<string, string> = {
  pof_story_findings: 'needs a graphId already in the story store — the store is empty on a fresh DB, so a static example would fail there; covered by story-tools.test.ts and the live smoke against an imported graph',
  pof_story_walk: 'starts a background walk job that spends server CPU (operator-guarded route) — covered by story-tools.test.ts with a mocked client, never by the contract walker',
  pof_story_import: 'write tool — imports into the story store; covered by story-tools.test.ts with a mocked client, never run live by the contract walker',
  poof_status_get: 'needs a game with a project status — a fresh DB has none (the route answers 404 until the first write), so a static example would fail; covered by status.test.ts with a stubbed client and the WP2 live smoke',
  poof_status_write: 'write tool — records into a game\'s status and its append-only history; covered by status.test.ts with a mocked client, never run live by the contract walker',
  poof_inbox_ack: 'write tool — settles an owner click (once only, 409 after); covered by status.test.ts with a mocked client',
  poof_game_register: 'write tool — inserts a registered-games row for a folder on disk; covered by status.test.ts with a mocked client',
  // Decision Studio (decide group)
  pof_decide_open: 'write tool — opens a Decision Studio exploration (one per decision; a second is 409); covered by decide-tools.test.ts with a mocked client',
  pof_decide_add_round: 'write tool — adds a round and copies files into the Studio file area; covered by decide-tools.test.ts with a mocked client',
  pof_decide_request_done: 'write tool — settles an owner request (once only, 409 after); covered by decide-tools.test.ts with a mocked client',
  pof_council_run: 'write tool that spends one model call per seat — covered by the app runner tests with fake seats and the WPa manual smoke',
  pof_council_get: 'needs a concrete runId — a fresh DB has no council run',
  pof_council_cancel_seat: 'needs a concrete live runId + seat — a fresh DB has no council run; covered by the app runner tests with fake seats',
};

/**
 * tool name -> why it reaches NO app route.
 *
 * The guards drive every tool and judge the routes it calls (routes.test.ts: they exist; annotations.test.ts: a
 * read-only tool never POSTs), so a tool that calls none is a blind spot. One that answers from this process alone
 * says so here, or the next routeless tool slips in unseen.
 */
export const LOCAL_ONLY: Record<string, string> = {
  pof_tool_groups:
    'answers from the server process only (the group table + POF_MCP_TOOL_GROUPS)',
  poof_status_guide:
    'returns the onboarding guide text held in this server (status.ts STATUS_GUIDE)',
};
