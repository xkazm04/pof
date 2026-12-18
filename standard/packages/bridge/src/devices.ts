/**
 * Paired devices. A token is 32 random bytes shown to the device once; the store keeps only its
 * sha256. The file is re-read on every check, so `revoke` from another terminal reaches the very
 * next request. The serving process writes the file only when it pairs a device, never to record
 * use, so it cannot resurrect a device revoked between its read and its write.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export interface DeviceRecord {
  id: string;
  name: string;
  tokenSha256: string;
  createdAt: string;
  expiresAt: string;
}

export interface DevicesFile {
  version: 1;
  devices: DeviceRecord[];
}

export interface BridgeConfigFile {
  version: 1;
  /** Omitted: every game may call. Present: only these game ids. */
  allow?: string[];
}

/** Where the bridge keeps its state: `$POOF_BRIDGE_HOME` or `~/.poof/bridge`. */
export function bridgeHome(env: NodeJS.ProcessEnv = process.env): string {
  return env.POOF_BRIDGE_HOME ?? join(homedir(), '.poof', 'bridge');
}

export interface JsonBackend<T> {
  read(): T | undefined;
  write(value: T): void;
}

/** A JSON file written atomically (temp file + rename), readable only by its owner where the OS honours modes. */
export function jsonFile<T>(path: string): JsonBackend<T> {
  return {
    read() {
      if (!existsSync(path)) return undefined;
      return JSON.parse(readFileSync(path, 'utf8')) as T;
    },
    write(value) {
      mkdirSync(dirname(path), { recursive: true });
      const tmp = `${path}.${process.pid}.tmp`;
      writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
      renameSync(tmp, path);
    },
  };
}

export function memoryBackend<T>(initial?: T): JsonBackend<T> {
  let v = initial;
  return {
    read: () => (v === undefined ? undefined : (JSON.parse(JSON.stringify(v)) as T)),
    write: (x) => {
      v = JSON.parse(JSON.stringify(x)) as T;
    },
  };
}

export function sha256Hex(s: string): string {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}

function slugify(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return s || 'device';
}

export interface DeviceStoreOptions {
  now?: () => number;
  /** Token lifetime; default 30 days. A device past it must pair again. */
  ttlMs?: number;
  /** At most this many devices; pairing one more drops the oldest. Default 20. */
  maxDevices?: number;
}

export class DeviceStore {
  private readonly now: () => number;
  private readonly ttlMs: number;
  private readonly maxDevices: number;
  private readonly backend: JsonBackend<DevicesFile>;

  constructor(backend: JsonBackend<DevicesFile>, opts: DeviceStoreOptions = {}) {
    this.backend = backend;
    this.now = opts.now ?? Date.now;
    this.ttlMs = opts.ttlMs ?? 30 * 24 * 3_600_000;
    this.maxDevices = opts.maxDevices ?? 20;
  }

  list(): DeviceRecord[] {
    return this.backend.read()?.devices ?? [];
  }

  /** Mint a token for `name`. Returns the plaintext once, plus any device dropped by the cap. */
  add(name: string): { record: DeviceRecord; token: string; dropped: DeviceRecord[] } {
    const token = `pofb_${randomBytes(32).toString('base64url')}`;
    const devices = this.list();
    const base = slugify(name);
    let id = base;
    for (let n = 2; devices.some((d) => d.id === id); n += 1) id = `${base}-${n}`;
    const record: DeviceRecord = {
      id,
      name,
      tokenSha256: sha256Hex(token),
      createdAt: new Date(this.now()).toISOString(),
      expiresAt: new Date(this.now() + this.ttlMs).toISOString(),
    };
    devices.push(record);
    const dropped = devices.length > this.maxDevices ? devices.splice(0, devices.length - this.maxDevices) : [];
    this.backend.write({ version: 1, devices });
    return { record, token, dropped };
  }

  /** The live device holding `token`, or undefined (unknown, revoked or expired). Constant-time per record. */
  findByToken(token: string): DeviceRecord | undefined {
    const presented = Buffer.from(sha256Hex(token), 'hex');
    const now = this.now();
    let found: DeviceRecord | undefined;
    for (const d of this.list()) {
      const stored = Buffer.from(d.tokenSha256, 'hex');
      if (stored.length === presented.length && timingSafeEqual(stored, presented)) found = d;
    }
    if (found && Date.parse(found.expiresAt) <= now) return undefined;
    return found;
  }

  /** Remove every device whose id or name equals `idOrName`; returns what was removed. */
  revoke(idOrName: string): DeviceRecord[] {
    const devices = this.list();
    const gone = devices.filter((d) => d.id === idOrName || d.name === idOrName);
    if (gone.length > 0) this.backend.write({ version: 1, devices: devices.filter((d) => !gone.includes(d)) });
    return gone;
  }
}
