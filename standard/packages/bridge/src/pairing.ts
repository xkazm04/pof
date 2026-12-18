/**
 * The pairing code: six digits shown only in the player's terminal. Single-use, valid for five
 * minutes, and replaced after five wrong tries. Reading it requires being at the computer, which
 * is the human approval the ceremony needs; the code then buys one long device token.
 */
import { randomInt, timingSafeEqual } from 'node:crypto';

export type PairAttempt = 'ok' | 'bad-code' | 'expired' | 'too-many-tries';

export interface PairingCodeOptions {
  ttlMs?: number;
  maxTries?: number;
  now?: () => number;
  /** Source of a fresh code; tests pin it. */
  generate?: () => string;
  /** Called whenever a new code is minted (the CLI prints it). */
  onCode?: (code: string, expiresAt: number) => void;
}

export function randomCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export class PairingCodes {
  private code = '';
  private expiresAt = 0;
  private wrong = 0;
  private readonly ttlMs: number;
  private readonly maxTries: number;
  private readonly now: () => number;
  private readonly generate: () => string;
  private readonly onCode: (code: string, expiresAt: number) => void;

  constructor(opts: PairingCodeOptions = {}) {
    this.ttlMs = opts.ttlMs ?? 5 * 60_000;
    this.maxTries = opts.maxTries ?? 5;
    this.now = opts.now ?? Date.now;
    this.generate = opts.generate ?? randomCode;
    this.onCode = opts.onCode ?? (() => undefined);
    this.rotate();
  }

  /** The live code, minting a new one first if the old one expired. */
  current(): { code: string; expiresAt: number } {
    if (this.now() >= this.expiresAt) this.rotate();
    return { code: this.code, expiresAt: this.expiresAt };
  }

  rotate(): void {
    this.code = this.generate();
    this.expiresAt = this.now() + this.ttlMs;
    this.wrong = 0;
    this.onCode(this.code, this.expiresAt);
  }

  attempt(code: string): PairAttempt {
    if (this.now() >= this.expiresAt) {
      this.rotate();
      return 'expired';
    }
    const a = Buffer.from(code.padEnd(6, ' ').slice(0, 6));
    const b = Buffer.from(this.code);
    if (code.length === 6 && timingSafeEqual(a, b)) {
      this.rotate(); // single use
      return 'ok';
    }
    this.wrong += 1;
    if (this.wrong >= this.maxTries) {
      this.rotate();
      return 'too-many-tries';
    }
    return 'bad-code';
  }
}
