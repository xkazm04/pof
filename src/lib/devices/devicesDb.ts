/**
 * The approved devices: one table. Only the SHA-256 of a device's credential is stored, so a copy of the database lets
 * nobody in. A removed device keeps its row (who was let in, and when it was taken back).
 */
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { getDb } from '@/lib/db';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { ApprovedDevice } from './wire';

/** A list the owner can take in at a glance; the next device waits until one is removed. */
export const DEVICE_CAP = 10;

interface Row { id: string; name: string; secret_hash: string; approved_at: number; last_used_at: number }

function db() {
  const conn = getDb();
  conn.exec(`CREATE TABLE IF NOT EXISTS approved_devices (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, secret_hash TEXT NOT NULL,
    approved_at INTEGER NOT NULL, last_used_at INTEGER NOT NULL, removed_at INTEGER
  )`);
  return conn;
}

const hashOf = (secret: string): Buffer => createHash('sha256').update(secret).digest();

const live = (now: number): Row[] =>
  db().prepare('SELECT * FROM approved_devices WHERE removed_at IS NULL AND last_used_at > ? ORDER BY approved_at')
    .all(now - UI_TIMEOUTS.deviceIdleExpiry) as Row[];

const view = (r: Row): ApprovedDevice => ({ id: r.id, name: r.name, approvedAt: r.approved_at, lastUsedAt: r.last_used_at });

export const listDevices = (now = Date.now()): ApprovedDevice[] => live(now).map(view);

/** A new device and its credential, which exists in plain only in what this returns. */
export function addDevice(name: string, now = Date.now()): { device: ApprovedDevice; secret: string } {
  const secret = randomBytes(32).toString('base64url');
  const row: Row = { id: randomUUID(), name, secret_hash: hashOf(secret).toString('hex'), approved_at: now, last_used_at: now };
  db().prepare('INSERT INTO approved_devices (id, name, secret_hash, approved_at, last_used_at) VALUES (@id, @name, @secret_hash, @approved_at, @last_used_at)').run(row);
  return { device: view(row), secret };
}

/** The device this credential belongs to, or null. Every row is compared, each in constant time. Read on every request, so removing works at once. */
export function deviceBySecret(secret: string, now = Date.now()): ApprovedDevice | null {
  const presented = hashOf(secret);
  let found: Row | null = null;
  for (const row of live(now)) {
    const stored = Buffer.from(row.secret_hash, 'hex');
    if (stored.length === presented.length && timingSafeEqual(stored, presented)) found = row;
  }
  if (!found) return null;
  if (now - found.last_used_at >= UI_TIMEOUTS.deviceSeenEvery) {
    db().prepare('UPDATE approved_devices SET last_used_at = ? WHERE id = ?').run(now, found.id);
    found.last_used_at = now;
  }
  return view(found);
}

/** False when there is no such device to remove. */
export const removeDevice = (id: string, now = Date.now()): boolean =>
  db().prepare('UPDATE approved_devices SET removed_at = ? WHERE id = ? AND removed_at IS NULL').run(now, id).changes > 0;
