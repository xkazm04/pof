import type { Metadata } from 'next';
import { StatusDashboard } from '@/components/status/StatusDashboard';

export const metadata: Metadata = { title: 'Pipeline status · Poof' };

/** /status — the pipeline health map (swimlanes of step readiness across every catalog pipeline). */
export default function StatusPage() {
  return <StatusDashboard />;
}
