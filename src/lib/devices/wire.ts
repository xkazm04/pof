/** What the device routes and the pages say to each other (client-safe: types and words only). */

/** What a device that was not let in reads, whatever it asked for. */
export const DEVICE_NOT_ALLOWED =
  'This Poof is private, and this device is not allowed yet. Press "Ask to use this device" on the Floor Plan, then allow it on the computer Poof runs on.';
/** The same for a program, which has no page to press a button on. */
export const TOOL_NEEDS_TOKEN = 'A tool on another machine needs POF_OPERATOR_TOKEN.';

/** `GET /api/devices/me`: what the server takes the calling page for. */
export interface DeviceMe {
  /** The page runs on the computer Poof runs on. */
  here: boolean;
  /** Its answers are accepted. */
  canAct: boolean;
}

/** `POST /api/devices/request`: the code both screens show, and when the question lapses. */
export interface DeviceAsked { code: string; expiresAt: number }

/** `POST /api/devices/claim`. `gone`: lapsed, used or never asked; nothing tells them apart. */
export interface DeviceClaim { state: 'waiting' | 'allowed' | 'refused' | 'gone' }

/** A device that waits for the owner. `name` is its own words and proves nothing. */
export interface DeviceRequest { id: string; code: string; name: string; expiresAt: number }

export interface ApprovedDevice { id: string; name: string; approvedAt: number; lastUsedAt: number }

/** `GET /api/devices` (the owner, at this computer). */
export interface DeviceList { requests: DeviceRequest[]; devices: ApprovedDevice[] }
