# Devices: who may use Poof from another machine

Poof listens on the network, and opens only on the computer it runs on. Another device (a phone on the same network) asks
once and is allowed once, at that computer; from then on it reads and answers. Until then it gets the page to ask on, and
nothing of any game: no name, no picture, no list. The guards that use this are in [runtime-patterns.md](runtime-patterns.md).

## The door

`src/proxy.ts` stands before every API route and before `/voice` and `/art`, the pages the server fills with a game's
words. It passes this computer, a device that was let in, and a tool with the operator token (`mayRead`, `src/lib/api-auth.ts`).
Anything else gets a 403 that says how to ask, or from a page the Floor Plan, which holds nothing of a game itself. Open to
anyone are only the three calls a device asks with: `/api/devices/me`, `/request` and `/claim`. A new page that the server
fills must be named in the `matcher` there; `every-route.test.ts` reads every page and every route.

## This computer

`peerOf` (`src/lib/devices/peer.ts`) reads the socket: a loopback address, or the address the computer was called at.
`src/instrumentation.ts` stamps every request with the answer, over whatever the caller sent. A request a proxy or tunnel
passed on (it carries forwarding headers) counts as another machine; so does a request with no stamp. The port answers a
second or two before the stamp is in place, and nothing overwrites what such a request says of itself: so the stamp holds a
mark only this process knows, and a request without it is sent once more (`cameTooEarly`, a 307 to the same address). `Host`, `Origin`,
`Referer` and forwarded headers are never used to decide that a caller is here.

In development (`npm run dev`) Next serves its page parts to known names only: `next.config.ts` lists this computer's own
network addresses and names, and `POF_ALLOWED_HOSTS`. An address it got after the start counts after a restart.
The API host guard also reads `POF_ALLOWED_HOSTS`. Enter comma-separated hostnames. Unicode and Punycode spellings
match the same hostname, and each entry matches that hostname exactly.

## Letting a device in

| Step | Route | Who |
|---|---|---|
| The page asks what it may do | `GET /api/devices/me` | anyone |
| The device asks, with a nonce it made and a name in its own words | `POST /api/devices/request` | anyone, not another website |
| The owner sees the code both screens show | `GET /api/devices` | this computer, page token |
| Allow or Refuse, once | `POST /api/devices/requests/[id]` | this computer, page token |
| The device reads the answer; after Allow it gets its credential | `POST /api/devices/claim` | the holder of the nonce |
| The owner removes a device | `DELETE /api/devices/[id]` | this computer, page token |

An approved device is not the owner at the desk: it cannot allow, list or remove devices.

A question (`src/lib/devices/requests.ts`) is held in memory, lives three minutes (`deviceRequestLife`) and grants
nothing. At most five wait at once; further ones are refused until one is answered or lapses. A nonce that was used, lapsed
or never asked answers `gone`. The name is cut to one line of 60 characters and shown as unverified.

## The credential

256 random bits, minted when the device fetches the answer, sent once as the cookie `poof_device`: `HttpOnly`,
`SameSite=Strict`, `Path=/`, no `Domain`, `Secure` when the page is https. The table `approved_devices`
(`src/lib/devices/devicesDb.ts`) keeps only its SHA-256, the name, when it was allowed and last used, and when it was
removed. It is read on every request, so Remove works from the next request. A device unused for 90 days
(`deviceIdleExpiry`) asks again, and the browser drops the cookie after 400 days at the latest. At most ten devices.

A cookie is trusted on this app's own origin only (`sameOriginRequest`, `src/lib/devices/access.ts`): a page on another
port of the same address gets the cookie from the browser, but its writes name its `Origin` and it cannot read a reply.

## In the pages

`src/components/floor/shell/devices/`. A page opened at another address than `localhost` asks `/api/devices/me` first. A
device that was not let in gets `DeviceGate` in place of any page: "This Poof is private", "Ask to use this device", then
the code; it goes on by itself once it is allowed. A device that is removed gets it back when its window comes back.

On the computer Poof runs on, a band under the Floor Plan's header shows who asks, on every layer, with Refuse and Allow
(nothing takes the focus, and Allow waits `arrivalGuard`). At that computer under its network address the browser sends no
proof that this is the page: it reads everything, and the band says it can look and not answer, with the same way to ask.
The header's "This Poof" button opens a dialog of sections; Devices lists the approved ones with Remove. A new section is
one entry in `SECTIONS` (`ThisPoofDialog.tsx`).

## Honest limits

- `npm run dev` is Next's development server. Its own addresses (`/_next/...`, the MCP endpoint of Next among them) do not
  pass the door. They tell the folder Poof runs from, the addresses of the open pages and their errors. A production build
  (`npm run build`, then `npm start`) serves none of them.
- A page a removed device still has open keeps what it already shows, and its open event stream goes on until it is closed.
  That stream says that something changed and when, never what; every read that would follow is refused.
- Over plain http, somebody able to read the traffic of the network could copy the credential and use it until it is
  removed. Serving Poof over https is the remedy; Poof does not do that by itself.
- A program on this computer can forge a browser's headers, take a page token and answer as the owner. It could also read
  the database file.
- A tunnel, port forward or web server in front that adds no forwarding header makes a remote caller look like this
  computer, also when `POF_OPERATOR_TOKEN` is set. Have it send `X-Forwarded-For`.
- Anyone on the network can ask. Five waiting questions can hold the slots for three minutes; refusing frees one.
- The six-digit code is compared by the owner's eyes; Allow waits a moment before it accepts a press.

A tool on another machine uses `POF_OPERATOR_TOKEN`, not a device.
