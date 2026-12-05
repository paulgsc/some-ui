# Study nudges

The phone reminds you to come back when a session is prepared and you have not
studied today. Only the phone: the owner, 2026-12-05, "Phone only, retire
presence and the web nudge" (#3691, #3690). A browser nudges nothing.

## What is here

```
apps/www/src/lib/study-nudge/index.ts            the decision (pure, tested)
apps/www/src/lib/study-nudge/schedule.ts         when the decision next says "nudge"
apps/www/src/lib/study-nudge/native.ts           the phone's local notifications
apps/www/src/lib/study-nudge/permission.ts       the settings switch's permission and test
apps/www/src/lib/study-nudge/nudge-record.ts     the cooldown and the permission, as kept
apps/www/src/lib/study-nudge/use-study-nudge.ts  schedules on leaving, takes back on return
apps/www/src/components/settings/study-nudge-section.tsx
apps/www/public/sw.js                            the retired web worker, which removes itself
apps/www/src/lib/study-nudge/presence.ts         the presence lease, retiring next (#3690)
```

`index.ts` decides _whether now is a good time_ and knows nothing about the
phone; `schedule.ts` steps it forward to find the next moment it would say
"nudge"; `native.ts` hands that moment to Android. `apps/mobile/README.md`,
"Study nudges", has the phone's side.

## The decision

`decideNudge` is a predicate over the current clock: given the sessions, the
hour, and when the last nudge went out, may we interrupt? It stays silent, in
this order of precedence, when reminders are off; the app is on screen; it is
quiet hours; a session is running; anything was started or completed today;
nothing is prepared; or a nudge went out less than `minHoursBetweenNudges`
ago. Otherwise it names one session — paused first (unfinished work with
momentum), then scheduled, then draft, ties broken by most recently updated.

## What was retired

Until #3691 a browser signed in to an account could opt in to reminders that
home sent by Web Push with the browser closed: the client posted signals on
each session transition, a push subscription with consent topics, and a
presence lease from the session screen, and `file_host` kept an engagement
level per subject that decayed until it crossed a threshold. Two policies then
decided the same nudge (#1060). The owner studies on the phone, whose nudge
never read any of it, so the browser half was retired. A browser that
registered the old worker gets `public/sw.js`, which drops its push
subscription, closes any nudge still showing, and unregisters itself
(`tests/study-nudge/retired-worker.spec.ts`, `pnpm --filter www test:sw`).
Home's half goes in paulgsc/server.

## Reaching `file_host`

The study origin is HTTPS (passkeys require a secure context) and `file_host` serves plain HTTP on 3000, so a direct
`http://nixos.local:3000` fetch is **mixed content** — blocked by the browser
before the request is made, and therefore not fixable by any server-side CORS
change. It presents as a rejected promise and a console warning, which reads
exactly like the server being down.

The remedy is a same-origin `/api/file-host/` path, proxied in three places that have to stay in step —

- `apps/www/src/lib/file-host-config` (`FILE_HOST_PROXY_PATH`)
- `apps/www/vite.config.ts` (`vite dev` and `vite preview`)
- `apps/www/nginx.https.conf` (the container)

`VITE_FILE_HOST_ENDPOINT` overrides it for a deployment that fronts
`file_host` somewhere else.

## Sessions moved, and what moved with them

In server mode the repositories talk to `/api/v1/sessions`. Two behaviours are
the server's now, because two implementations of them would drift: **id
generation** (`session-<uuid>`) and **`totalDurationOf(scenes)`** — a client
that sends a stale zero produces a notification offering a "~1 min" session.

Sessions already in a browser are uploaded once, on first run against the
server, and the local store is **marked rather than deleted**. Progress is
recorded per session, so an interrupted run resumes instead of duplicating.
A migrated session keeps everything the policy reads and gets a new id.

There is no conflict resolution. **Last write wins** — one browser at a time
is the assumption, written down rather than silently relied on.

## Secure context

On the LAN the app is served over HTTPS by Caddy on the host, with a publicly
trusted certificate: `https://www.home.maishatu.com` for the Docker build,
`https://dev.home.maishatu.com` for `vite dev` (paulgsc/dotfiles,
`nixos/subdomains`). `http://localhost` is a secure context too;
`http://nixos.local` and `http://192.168.x.x` are not.
