export type GateState = 'refuse' | 'repair' | 'warn' | 'unmeasured';

export interface GateFinding {
  gate: string;
  state: GateState;
  subject: string;
  detail: string;
}

export interface GateLog {
  add(f: GateFinding): void;
  all(): GateFinding[];
  refused(): boolean;
}

export function createGateLog(): GateLog {
  const findings: GateFinding[] = [];
  return {
    add(f) {
      findings.push({ ...f });
    },
    all() {
      return findings.map((f) => ({ ...f }));
    },
    refused() {
      return findings.some((f) => f.state === 'refuse');
    },
  };
}
