import { NextRequest, NextResponse } from 'next/server';
import { readFileSync, statSync } from 'node:fs';
import { join, normalize, relative, isAbsolute } from 'node:path';
import { AUDIO_DIR } from '@/lib/audio-dir';
import { apiError, withRoute } from '@/lib/api-utils';

export const GET = withRoute(async (request: NextRequest) => {
  const relPath = new URL(request.url).searchParams.get('relPath');
  if (!relPath) return apiError('Missing relPath', 400);

  // Prevent path traversal. The previous `abs.startsWith(normalize(AUDIO_DIR))` was a prefix
  // match with no trailing separator, so a sibling dir whose name merely *starts with* the
  // basename (e.g. `audio-secrets`) passed, and `..` segments could climb out entirely.
  // Make containment structural: reject `..` up front, then require the resolved path to be
  // strictly inside AUDIO_DIR via `path.relative` (non-empty, not `..`-prefixed, not absolute).
  if (relPath.includes('..')) return apiError('Invalid path', 400);
  const root = normalize(AUDIO_DIR);
  const abs = normalize(join(root, relPath));
  const rel = relative(root, abs);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return apiError('Invalid path', 400);
  // A folder (a set id on its own) is not a clip: reading it threw past the envelope.
  if (!statSync(abs, { throwIfNoEntry: false })?.isFile()) return apiError('Not found', 404);

  const bytes = readFileSync(abs);
  const ext = abs.toLowerCase().endsWith('.wav') ? 'audio/wav' : 'audio/mpeg';
  return new NextResponse(new Uint8Array(bytes), { status: 200, headers: { 'Content-Type': ext, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' } });
}, 'Unable to read the clip');
