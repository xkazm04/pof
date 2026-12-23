import { NextRequest } from 'next/server';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { refuseCrossSite } from '@/app/api/_lib/crossSite';
import {
  processSession,
  getAllFingerprints,
  getOccurrences,
  getActiveAlerts,
  getAllAlerts,
  dismissAlert,
  markResolved,
  getRegressionStats,
  getSessionAnalysisStates,
} from '@/lib/regression-tracker';
import { getSession, listSessions } from '@/lib/game-director-db';
import type { RegressionSessionOption } from '@/types/regression-tracker';

// GET ?action=fingerprints | alerts | active-alerts | occurrences&fpId=X | stats
export async function GET(req: NextRequest) {
  const action = req.nextUrl.searchParams.get('action');

  try {
    if (action === 'fingerprints') {
      return apiSuccess(getAllFingerprints());
    }
    if (action === 'alerts') {
      return apiSuccess(getAllAlerts());
    }
    if (action === 'active-alerts') {
      return apiSuccess(getActiveAlerts());
    }
    if (action === 'occurrences') {
      const fpId = req.nextUrl.searchParams.get('fpId');
      if (!fpId) return apiError('fpId required', 400);
      return apiSuccess(getOccurrences(fpId, 200));
    }
    if (action === 'stats') {
      return apiSuccess(getRegressionStats());
    }
    if (action === 'sessions') {
      // Completed sessions for the picker, each stating whether it was already
      // analyzed and which pass analyzing it now would run (session time decides).
      const states = getSessionAnalysisStates();
      const sessions: RegressionSessionOption[] = listSessions()
        .filter(s => s.status === 'complete')
        .map(s => ({
          ...s,
          analyzed: states.get(s.id)?.analyzed ?? false,
          analysisMode: states.get(s.id)?.analysisMode ?? 'backfill',
        }));
      return apiSuccess(sessions);
    }
    return apiError('Unknown action', 400);
  } catch (e) {
    return apiError(String(e));
  }
}

// POST body: { action: 'process-session', sessionId } | { action: 'dismiss', alertId } | { action: 'resolve', fingerprintId }
export async function POST(req: NextRequest) {
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  try {
    const body = await req.json().catch(() => undefined);
    // A body that is not a JSON object is the caller's error (400), not a server fault.
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return apiError('Request body must be a JSON object', 400);
    }
    const { action } = body;

    if (action === 'process-session') {
      const { sessionId } = body;
      if (typeof sessionId !== 'string' || !sessionId) return apiError('sessionId required', 400);
      const session = getSession(sessionId);
      if (!session) return apiError('Session not found', 404);
      if (session.status !== 'complete') return apiError('Session must be complete to process', 400);
      const report = processSession(session);
      return apiSuccess(report);
    }

    if (action === 'dismiss') {
      const { alertId } = body;
      if (typeof alertId !== 'string' || !alertId) return apiError('alertId required', 400);
      if (!dismissAlert(alertId)) return apiError(`Alert not found: ${alertId}`, 404);
      return apiSuccess({ dismissed: true });
    }

    if (action === 'resolve') {
      const { fingerprintId } = body;
      if (typeof fingerprintId !== 'string' || !fingerprintId) return apiError('fingerprintId required', 400);
      if (!markResolved(fingerprintId)) return apiError(`Fingerprint not found: ${fingerprintId}`, 404);
      return apiSuccess({ resolved: true });
    }

    return apiError('Unknown action', 400);
  } catch (e) {
    return apiError(String(e));
  }
}
