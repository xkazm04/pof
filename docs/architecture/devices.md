# Devices: who may answer from another machine

Poof listens on the network, and everything can be read from anywhere. Answering, and anything that writes or starts an
agent, works on the computer Poof runs on. Another device (a phone on the same network) asks once and is allowed once, at
that computer. The guards that use this are in [runtime-patterns.md](runtime-patterns.md).

## This computer

`peerOf` (`src/lib/devices/peer.ts`) reads the socket: a loopback address, or the address the computer was called at.
`src/instrumentation.ts` stamps every request with the answer, over whatever the caller sent. A request a proxy or tunnel
passed on (it carries forwarding headers) counts as another machine; so does a request with no stamp. `Host`, `Origin`,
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

`src/components/floor/shell/devices/`. A band under the Floor Plan's header, on every layer: on another device it says the
device can look, not answer, with "Ask to use this device" and then the code; on the computer Poof runs on it shows who
asks, with Refuse and Allow (nothing takes the focus, and Allow waits `arrivalGuard`). The header's "This Poof" button opens
a dialog of sections; Devices lists the approved ones with Remove. A new section is one entry in `SECTIONS`
(`ThisPoofDialog.tsx`). The other pages (Voice, Art) show the server's own refusal, which says where to ask.

## Honest limits

- Over plain http, somebody able to read the traffic of the network could copy the credential and use it until it is
  removed. Serving Poof over https is the remedy; Poof does not do that by itself.
- A program on this computer can forge a browser's headers, take a page token and answer as the owner. It could also read
  the database file.
- A tunnel, port forward or web server in front that adds no forwarding header makes a remote caller look like this
  computer, also when `POF_OPERATOR_TOKEN` is set. Have it send `X-Forwarded-For`.
- Anyone on the network can ask. Five waiting questions can hold the slots for three minutes; refusing frees one.
- The six-digit code is compared by the owner's eyes; Allow waits a moment before it accepts a press.

A tool on another machine uses `POF_OPERATOR_TOKEN`, not a device.
