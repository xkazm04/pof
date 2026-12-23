import { unknownHostReason } from '@/lib/api-auth';
import { apiError } from '@/lib/api-utils';

/**
 * Refuse a request sent by a page from another website.
 *
 * For the routes that keep the app's own records (progress, canon, ledgers, test suites). A page
 * anywhere can POST text/plain to this machine with no CORS preflight, so without this check any
 * site the owner visits could write to them. The browser sets `Origin` and `Host`; a caller that is
 * no page (a CLI callback, the MCP server) sends no `Origin` and passes. The address must be a name of
 * this machine as well (`unknownHostReason`), or a page could point its own name here.
 *
 * This never asks for `POF_OPERATOR_TOKEN`: the app's own pages save through these routes and send
 * no token. A route that spends money, starts a process or drives the engine uses `requireOperator`
 * (`@/lib/api-auth`) instead.
 *
 *   const denied = refuseCrossSite(req);
 *   if (denied) return denied;
 */
export function refuseCrossSite(req: { headers: { get(name: string): string | null } }): ReturnType<typeof apiError> | null {
  const unknownHost = unknownHostReason(req);
  if (unknownHost) return apiError(unknownHost, 403);
  const origin = req.headers.get('origin');
  if (origin === null) return null;
  const host = req.headers.get('host');
  // "null" (a sandboxed or file page) does not parse, and is refused with the rest.
  if (host !== null && URL.canParse(origin) && new URL(origin).host === host) return null;
  return apiError('Forbidden: this request came from another website', 403);
}
