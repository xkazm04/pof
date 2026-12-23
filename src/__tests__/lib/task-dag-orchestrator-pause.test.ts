/** Pausing a workflow means nothing new starts, a retry that was already counting down included. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TaskDAGOrchestrator } from '@/lib/task-dag-orchestrator';
import type { WorkflowDefinition } from '@/types/task-dag';

const workflow = {
  id: 'w', name: 'w', description: '', moduleIds: [], createdAt: '', updatedAt: '',
  nodes: [{ id: 'a', label: 'A', dependsOn: [], retryPolicy: { maxRetries: 1, delayMs: 100, backoffMultiplier: 1 } }],
} as unknown as WorkflowDefinition;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('TaskDAGOrchestrator pause', () => {
  it('holds a due retry while paused and starts it once on resume', () => {
    const dag = new TaskDAGOrchestrator(workflow, 'e1');
    const ready = vi.fn();
    dag.on((e) => { if (e.type === 'node:ready') ready(e.nodeId); });
    dag.start();
    dag.markNodeRunning('a', 'tab');
    dag.markNodeCompleted('a', false);
    ready.mockClear();
    dag.pause();
    vi.advanceTimersByTime(500);
    expect(ready).not.toHaveBeenCalled();
    dag.resume();
    expect(ready).toHaveBeenCalledTimes(1);
    dag.markNodeRunning('a', 'tab');
    dag.markNodeCompleted('a', true);
    expect(dag.getExecution().status).toBe('completed');
  });
});
