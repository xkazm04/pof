/**
 * Before any API route: the address must be a name of this machine (`@/lib/devices/hostName`). Writes ask again in
 * their own guards; this is what covers the reads, so a web page cannot read Poof through a DNS name it points here.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { unknownHostReason } from '@/lib/devices/hostName';

export function proxy(request: NextRequest): NextResponse {
  const refused = unknownHostReason(request);
  return refused ? NextResponse.json({ success: false, error: refused }, { status: 403 }) : NextResponse.next();
}

export const config = { matcher: '/api/:path*' };
