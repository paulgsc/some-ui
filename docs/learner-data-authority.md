# Learner-data authority

**Home is the owner's own store and the source of truth; the phone shows it.**
`file_host` on the owner's home network is as private as the phone (the canon's
Remark 7.7, `docs/canon/adaptive-learning-canon.typ`; #2174), so nothing here
limits what may be sent to it or read back. Each kind of record is declared
once, in `apps/www/src/lib/home-link/kinds.ts`, which `pnpm check:home-kinds`
holds to the routes home serves. A new kind needs no entry in this document.

What this document holds is the rest: who can reach home and with which key,
what goes past home, that nothing leaves the phone before home has it, and
what a browser with nobody signed in does.

`apps/www/src/lib/authority` decides the last for the web: a state union and
one pure `step` (`state.ts`), a runtime that owns the handles (`runtime.ts`),
and a React hook that only reads a snapshot (`use-authority.ts`). The reasoning
for that shape is `docs/monorepo-boundaries.md`, "Inside a React package: the
component is not the coordinator" (R1). What the Pages build and a learner who
is not the owner may have kept of them is the canon's Remarks 7.3 and 7.6.

## The owner's deployment

The owner is the only person who signs in. For them:

- **Sending to home is the default and asks nothing.** A paired phone writes
  locally first and drains to home on its own (LA15); pairing is the only
  choice. A Studio idea is one bundle, and goes home only by its Send, whole
  (the owner, #2453, 2026-11-01); until then its takes wait on the phone
  (LA13), and deleting one before Send is for good (`docs/discard-sites.md`).
- **Nothing leaves the phone before home has it** (LA23).
- **A third party is anything beyond the owner's devices and home:** Drive,
  the Jobs mailbox on Cloudflare, Gmail, the model that reads them. Only what a
  routine needs goes there, by the carrier that keeps the least for the
  shortest time. Letting more go there is the owner's decision each time.
- **Nothing is let go because a third party has a copy** (LG1,
  `lib/home-link/voice-let-go.ts`).
- **Exercise content is a cache; what the owner makes of it is the record**
  (the owner, 2026-12-15, #3983, C2415, which moves C232). The owner, close
  paraphrase: "We study on a fixed topology, and a particular word set has
  no unique value in itself; we're happy to generate new ones. The value is
  in the data I generate: the exercise itself, the voice recordings, the
  reflections, the telemetry, any side-effect data of doing it." And: "the
  exercise content isn't a record worth keeping. It's a by-product, a cache,
  with a cap." So content the app is given to practise on (a word set, a
  scene, a round) is kept first in, first out at its kind's cap
  (`ContentKind` and `CONTENT_CACHES` in `@some-ui/core-utils`), and leaves
  the phone only once home holds it, so home keeps the content every
  session, recording, reflection, count, pace and telemetry row names, and
  the words a leaving word set named stay on the phone, each id still its
  own, so no pace passes to another word (C2416). Word sets are the first kind; each other wing's
  content joins once its record is checked the same way.
- **Drive stays only where nothing else reaches:** refreshing a digest, word
  set or drama away from home, Build Journal audio, and makjang's loop
  through a learner's own drive, which serves other learners. A Studio take
  can wait on the phone until Drive has it too, when the owner chooses so
  (HF11, #2401); home learns what Drive holds from the Jobs mailbox and never
  reaches Drive.

How this came to be, story by story (HF0 to HF11, then #4278), is in #2174 and
in this file's git history. The consent log, the per-kind switches and the
share sheets that stood between the phone and home are gone.

JOBMAIL (#3789; the owner, 2026-12-08: the jobs routine reads my email for me,
so that I see each job's status on the phone and never read a rejection)
adds a third party a routine reads: **Gmail**, through the mail pass's Gmail connector (`packages/job-desk/MAIL.md`, a routine of its own, three times a day),
and only while that file's switch reads `on`.

- **What it reads:** the owner's inbox, in that routine's session and its
  model: Promotions-category mail; mail since an application's day that
  names the company of a pick the owner took and sent, or of an
  application a confirmation recorded, in the last 120 days; from the last
  60 days, mail whose words read like a
  confirmation of an application ("your application", "applied to",
  "thank you for applying"), whatever company it names, which finds
  replies and rejections too, though only a confirmation is recorded
  (C1941); and, from the last 7 days (or back to the newest reply or
  confirmation it last kept, at most 60), mail whose words read like a reply about an
  application (an interview, a screen, an offer, "your application"),
  whatever company it names (C1945). Those last two reach mail the pass
  didn't read before: the owner asked that it reconcile every job,
  whether or not home holds it (2026-12-09, #3789).
- **What it takes out of the inbox:** Promotions-category mail, never a starred message,
  and never one that names the company of a job the owner applied to (any
  pick they took, and any application a confirmation recorded), nor one
  that reads as a confirmation of an application or a reply about one,
  whatever its company or age; none at all
  on a day it couldn't read every application. And a reply that rejects an
  application and names its role, only once the mailbox took its outcome.
  And a board's confirmation of an application, once the mailbox has kept
  that application, or when step 2 already holds it (C2231), and a hiring
  system's role-less one beside exactly one application at that company
  that names a role and that step 2 holds or step 3 kept that run, never
  one beside a role-less application, which stays (C2434). And, once the mailbox took its outcome, a job
  board's notice that a company wrote there, matched to an application,
  from a board with its own note (Indeed and LinkedIn today), and
  a reply that only says an application was viewed (C2435): a notice's
  words are on the board, and a viewed asks nothing. And a reply the owner
  said "not this one" to on the phone (C2044), or that waits on them no more:
  done, past every day known of it, called off, replaced, or its application
  ended, and nothing of it booked ahead (C3167, C3168); one from before each request was kept on
  its own only once the pass has read it again and found it asks nothing else
  (JM2). And news that an application goes on, once that is kept, and an email
  that says only that a step was done, read whole in that run, once its
  settlement is kept (C3168). And a board's email suggesting jobs, once the
  morning run is done with each, or 30 days after it came (#4721). A job email stays
  only when the owner must read it to act (C2433).
  Never one that another file kept of it still holds: an ask or a booking that isn't
  over (TM3, `packages/job-desk/src/over.ts`), or an outcome taken back (TM1, `packages/job-desk/src/trash.ts`).
  Single messages, never a thread. Job mail goes to a hidden Gmail label,
  `Jobs kept`, in the owner's own mailbox, where a later run can still find it
  (C3217), and from there to Gmail's trash 180 days after it was sent, once
  **Empty the kept label** in `MAIL-EVERY.md` is on (C3219); Promotions-category mail about no job goes to Gmail's trash, which
  keeps it 30 days, and a board's or a hiring system's stays in the inbox. Nothing else leaves the inbox, and it never replies or
  sends, nor gives any other label.
- **What leaves the mail:** one file per message it is sure of, in the
  mailbox's `outcome` folder (`MailEventSchema`,
  `packages/job-desk/src/mail.ts`): for a reply about an application, the
  application's fingerprint, the outcome, the day and instant it was sent,
  and a fixed note per outcome, which for a job board's notice that a
  company wrote there names the board (C2235); for a board's confirmation of an
  application, the posting's company, title and place as it names them,
  their fingerprint, the board, when it was sent and a fixed note; for a
  reply that waits on the owner but answers no application the pass can name, the
  company, what it asks, when it was sent and a fixed note, naming the
  board for a board's notice. The company,
  title and place are the posting's facts, as a digest already carries
  them to the mailbox. It goes through the Jobs mailbox on
  Cloudflare to home, which adds it to the application's record. No
  subject, sender, person's name, quoted text or link leaves, in that file
  or the pass's summary, which counts what it did and names
  nothing.

JOBMAIL-STEP (#3789; the owner, 2026-12-09: when a reply asks a next step,
the routine that finds it sets up cards on the step, the job and the company,
on the phone, never in email) adds a web search engine as a third party, and
new data on the Jobs mailbox (Cloudflare) on its way home: a next step's kind,
the day it gives, how long it takes, and the link to the employer's page,
which can carry a token of the owner's (C1988). The mail pass's deck step (`packages/job-desk/MAIL.md`
step 8, only while its own switch reads `on`) reads, in its session and model,
the message it already read, the mailbox's `outcome`, `index` (home's Jobs index),
`decisions` and `brief` folders and the résumé, as the jobs run already does. Its web searches carry
only a company's name and a role's title, both public. Its deck goes through
the Jobs mailbox to home, which keeps it, and carries the step's facts and one
link: the employer's page where the step is done, from the message, or, for
a job board's notice that a company wrote there, the board's own messages
page at its plain address (C2232); and, where the email asks for something
else too, Gmail's own front page (JM2). What the
owner did about the step (scheduled and on what day, done, or not and why)
stays in the Jobs record on home, and reaches the routine only in the
decisions file and in home's Jobs index (C2933), without the why or the
owner's words (C3087: files shared before it hold both).

The every-message check (#4548; the owner, 2026-12-29, answering "defaults" to
its five questions, C3079 to C3083) adds no third party. Since its start day
(`packages/job-desk/MAIL-EVERY.md`) the routine goes through every message the
connector lists in the inbox, not only those its searches find: it opens each
but those whose sender and subject plainly say they are about no job. One
message may give several files. What leaves the mail beside the above: for
each request, one exact excerpt of at most 300 characters, its attachments'
names, never the files, and what it says of itself (the day and time to answer
by, the times offered, how long, how and where they meet, how many attempts,
the rule on AI help, their page and who a reply goes to); an appointment's
time, how and where they meet and the link that joins it; that an employer
wrote that an application goes on, and the day (#4638); once its texts say so, the job
an email names, and codes of its thread, meeting, scheduling link, posting and sender's
domain, and whether that domain reads like the company's
name (C3178); while
**Suggested jobs** reads `on`, each job a board suggests by email, which the owner never applied
to: its company, title, place and pay as the email gives them, the board, the
email's day and time and Gmail's id of it (#4721, C3188); and, in the mailbox's
`run` folder, Gmail's own ids of the messages read, each with a coarse class
that never tells a rejection from a view or a receipt (C1896). No link to an
email is kept (C3114). A code says that two emails share something; who already suspects
one exact link or domain can confirm it by its code (C3179).

JOBMAIL-ACT (#3789; the owner, 2026-12-10: "I don't want to be at the email
until like I need to be") adds no third party. From the deck's /3 on (MAIL.md's
step-act switch), a step done by answering the email carries a ready reply in
the deck: the address the reply came from, its subject, and a short body the
pass writes (C2042), through the Jobs mailbox (Cloudflare) to home; the phone
opens it in the owner's own mail app, and nothing sends without them. The
pass's settlement of a step left past its day (`some-ui.job-step/1`, C2045)
carries only how it settled and what showed it, from closed sets. And the pass
now trashes the message of a reply the owner said "not this one" to (C2044),
once it has read that one message again and found it asks nothing else (JM2).

## The two questions

|                    | Asks                                       | Answers                                                                                                         |
| ------------------ | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| **Authority**      | Which store holds this learner's sessions? | `local` (this device), `account` (`file_host`), `pending` (a returning account user's session is being checked) |
| **Session belief** | Does this browser hold a server session?   | `unknown`, `signed-in`, `signed-out`                                                                            |

A person can hold a session and still learn on the device. An expired session
ends _account_ capability, not _local_ learning, and rewrites nothing.

Which authority a build starts in depends on what it can reach (`Backend`):

| Backend      | Builds                                                                | Starts as                                         |
| ------------ | --------------------------------------------------------------------- | ------------------------------------------------- |
| `none`       | the GitHub Pages demo, which also declares `connect-src 'self'` (LA5) | always `local`                                    |
| `remote`     | `vite dev`, `vite preview`, the Docker `lan` image                    | `local`; the account only by the person's own act |
| `in-process` | the Android app, whose backend is its own database                    | always the account                                |

## What goes past home

|                                                      | Goes to                                                 | How                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Written reflections, their text alone                | the Jobs mailbox (Cloudflare), then the routine's model | home hands each on once it holds it (owner, D2 on #2174); one only spoken goes as its words do, below; never the one-tap answers (LA24)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Asks for the next scene, their stamp and markdown    | the same                                                | the same; the scene notes an ask names stay on home, and the routine reads home's words for them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| The Jobs decisions and scouts files                  | the same                                                | the phone files each with home, which hands it on                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| A message the owner pastes from a job board          | the same                                                | in the decisions file, as an employer wrote it, for the daily run to draft a reply to; the draft comes back in the digest, whose copy also goes to the owner's Drive. Nothing sends it to the board, and no log or summary carries what it says. The phone offers no way to paste one yet (#4715)                                                                                                                                                                                                                                                                                                                                                                             |
| Rust Rounds' asks of the routine                     | the same                                                | the ask, and the pasted error a `try` ask names; a `reading` ask names the reflection said on that week, whose words go as below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Notes on the weekly feeds' episodes                  | the same                                                | the note, for the feeds home hands on; the others stay on home                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| A Studio take moved to ready for pickup              | the same                                                | which take, its labels and its words, never the audio                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Which of the routine's lessons were opened           | the same                                                | their names                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Home's bookkeeping for the routines                  | the same                                                | the index of what they made and what came of it: job picks, the last 150 days' applications and what came of each (owner, C2932), the ids and days of reflections, sessions and voice notes, and each finished Rust Rounds and interview week's record, every error pasted in a Rust Rounds week included, with the id of the voice note said on it, and each closed Quickfire set's: every pick on every card, when it was made, and the ids of the reasons said                                                                                                                                                                                                             |
| How each paired phone is running                     | the same                                                | in an index of its own: the version home runs, the build each phone runs, under a number and never its name, and how many recordings of each kind home holds, wait or were refused (owner, C2998)                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| The LeetType session log                             | the same                                                | for home's owner alone, each finished session, built from what home holds. **A spoken answer's ticks stay out of that log** for this reason: they go home on their own, as a study note, and putting them in it is the owner's call                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| What home heard in a voice note                      | the same                                                | the words, never the audio, of notes said for a reflection, Jobs, the next scene, Studio, Rust Rounds, the interview week or Quickfire, or begun with Speak in Practice, Studio, Jobs or Cast, and of those begun in Self, in Clock, on the start page or in Settings only one I said is about the app (C3205); for one home found silent or couldn't hear, a file that says so and holds no words, and nothing for one begun with Speak. Never a game bite, a soundbite from the old Bites page, a grammar-lens take, a LeetType answer, a hunch, a day said to Clock or why I said no to an employer (C3095), nor a note set aside before it went, unless it is a Jobs note |
| What the owner shares                                | wherever they pick                                      | Android's share sheet (`lib/share-files`), on a tap; a copy, which lets nothing go                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| What the owner copies                                | the clipboard, on a tap                                 | the scene's prompt; Rust Rounds' "Copy for a tutor", its log with each voice note's words; Quickfire's "Copy for a chatbot", its card with the reason's words; other Copy buttons                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Each Snips capture's list                            | the Jobs mailbox                                        | sample data, nothing of the owner's                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Jobs notices                                         | Google (Firebase Messaging)                             | home sends fixed words; the phone's token goes to Google and home                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Text read aloud                                      | whoever makes the browser's voice                       | only where that voice runs online                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| The asks, GitHub's public issues (the desktop web's) | nothing goes                                            | read without credentials each time Asks opens; what the owner types there stays in the tab, blanked of anything shaped like a key, until they copy it (C1096)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

The words of a note said with Speak leave the mailbox as soon as home has its copy
and every routine they are for has read them (owner, C3223), and come back only if a
routine asks home for them again. Of everything else, and of one of those nobody read,
once home has its own copy, the mailbox deletes what the owner said or wrote
(the words of voice notes, written reflections, asks and
pickups) after 30 days (owner, C2934), and the other files home archives, notes on
episodes among them, after 90 unless home's setting says otherwise (C2955;
`apps/mailbox/README.md`). Home's bookkeeping stays until its next version
replaces it. What the routine read of the owner's applications in their mail,
the Snips lists and the deploy notes stay, with no end set today.

The whole of what home hands on is `paulgsc/server` `docs/identity.md`,
invariant 19, folder by folder, and invariant 28 for the finished weeks'
records. A
new kind going home says nothing about going further: whether home may hand it
on is asked of the owner.

## What a browser sends

|                                     | Learning on the device          | On the account                                                               |
| ----------------------------------- | ------------------------------- | ---------------------------------------------------------------------------- |
| Sessions, settings, profile         | `localStorage`, never sent      | sessions go to `file_host`                                                   |
| Session probe (`GET /auth/session`) | never made                      | at boot, only because the account was chosen                                 |
| Passkey ceremonies                  | only when the person starts one | the same                                                                     |
| Lesson, round and vocab reads       | made, **without credentials**   | made, without credentials                                                    |
| This browser's sessions             | stay here                       | copied only by "Copy to my account", per account, after a confirmation (LA2) |
| Reflections                         | on the device, never sent       | the same: only the phone sends them                                          |
| Shelf                               | never                           | the account's, on the person's own taps                                      |
| Signals, presence, push             | never                           | never: retired with the web nudge (#3691, #3690)                             |
| Speech                              | the browser's own voice         | the browser's own voice                                                      |

A returning account user whose server cannot be reached at boot (a timeout, a
5xx, a refused connection) stays on the account, and its calls fail where they
can be seen: only a 401 says the session is gone, so an outage can never move
their work to the device or leave it there. The next call asks again.

An account whose session ends (an expiry, another device signing out
everywhere) stays in place: the page keeps working on the device, a line says
the session ended, and nothing is wiped, uploaded or redirected. Only a page
that is the account's alone, with nothing to show without it, sends the person to
sign in.

Corpus reads still reach the host and are visible to it and to the network: a
request for a lesson is a request. What they do not carry is a cookie: a lesson
reads the same signed in or out. This is a statement about application payloads. It is not network
anonymity, and it says nothing about static-asset requests, the reverse proxy's
logs or any service the learner themselves invokes (binding the music overlay
to a WebSocket). The browser's own voice is the browser's: where its maker
runs a voice online, the text it reads goes to that maker.

## Invariants

Declared in the form `CLAUDE.md` asks for. Each is true of the code where it is
declared (checked by reading every call site and by the tests named).

### LA1: learner state reaches the operator's backend only through the account transport

It is here so that no request leaves the app unseen, whoever it is for: the
globals it restricts are also the way to every third party.

- _Claim:_ in `apps/www/src`, every request that carries learner state to
  `file_host` is made with a transport from `createFileHostTransport("account")`,
  which answers `null` unless the authority is the account, and which refuses to
  send once the authority has become a different one (`StaleAuthorityError`). The
  other purpose is `"ceremony"`, for the passkey ceremonies and the session
  probe, which carry no learner state. No request to `file_host` carries
  behaviour (signals, the presence lease, a push subscription) through either
  purpose (#3691; LA6, retired). The network globals (`fetch`,
  `XMLHttpRequest`, `WebSocket`, `EventSource`, `navigator.sendBeacon`) are
  restricted by lint in `apps/www/src` except in the files that are the choke
  point: `lib/file-host-config/client.ts` and `lib/device-backend/interceptor/index.ts`,
  and, for the phone's sockets to home, `lib/home-link/live-socket.ts` (LA21),
  which reaches the paired home, never the account's backend, and carries no
  session, signal, presence, shelf item or push subscription.
- _Falsified by:_ a hunk that adds a `fetch`, `XMLHttpRequest`, `WebSocket`,
  `EventSource` or `sendBeacon` to a path under `apps/www/src` that carries
  sessions, signals, presence, a shelf item or a push subscription and does not
  go through `createFileHostTransport("account")`; one that sends signals, a
  presence lease or a push subscription to `file_host` through any purpose
  (#3691; the phone's in-process backend is not `file_host`); one
  that passes `"ceremony"` for such a request; one that makes
  `createFileHostTransport`'s `purpose` optional, or deletes its authority check
  or the per-send `isCurrent` check; one that adds an `oxlint-disable` (or the
  `eslint-disable` Oxlint also honours) for `no-restricted-globals` or `no-restricted-properties` under `apps/www/src`, or
  a file to the exemption list in `apps/www/oxlint.config.ts`; or one that adds
  to `isCorpusRead` in `tests/local-mode/no-egress.spec.ts` a route that carries
  a learner's state.
- _Scope:_ `apps/www/src`. Not covered: a package under `packages/` that makes
  its own requests (`ws`, `fetch-kit` corpus reads, and `resume`'s
  `renderResume`, which sends the owner's own contact details to the LAN
  résumé service), which carry no learner state by their own contracts.
  Nor is the desktop web's Asks page (`lib/asks`), which reads the open
  `ask` issues of both repositories from GitHub's public list through
  `fetch-kit`, without credentials, and sends nothing of the owner's.
- _Why not enforced:_ the globals are, by lint
  (`apps/www/oxlint.config.ts`), and the lint's exemption list and the absence of
  a disable are pinned by `lib/serving-privacy/__tests__/egress-choke-points.test.ts`.
  What no rule can check is that a request through the transport states its
  purpose truthfully: the type system enforces that a purpose is stated, not that
  it is true, and a lint rule cannot tell a learner-state request from a corpus
  read. The built app is the evidence for that: `tests/local-mode/no-egress.spec.ts`
  loads every local route against a stand-in `file_host` and fails on any request
  that is not a credential-free read of a lesson or round.

### LA2: signing in or enrolling never writes local data to the account

- _Claim:_ nothing in a ceremony's success path (`createAccount`, `signIn`,
  `markSignedIn`, `enterAccount`) reads this browser's local sessions or sends
  them anywhere; the sessions backend (`lib/tenant/sessions-backend.ts`) never
  creates or updates an account record from a local one; and the one transfer
  (`lib/tenant/sessions-transfer`) is started from one place, the confirmation
  button in `components/settings/data-home-section.tsx`, through
  `useCopyDeviceSessions` and `copyDeviceSessionsAndRefresh`. That button says
  what will be sent and to which account, takes a second press, and copies each
  session to the account in use at most once: the receipt records the ids the
  server answered with, and the account is asked whether it still holds them (one
  the account holds with another finish is left as it is, and the session copied
  beside it: SCF1, `lib/tenant/sessions-copy`). A create
  whose answer was lost is recorded before it is sent and, on the next press,
  looked for in the account (a session with the same name, layout, activities
  and scenes that no receipt entry claims and no attempt named) and adopted
  rather than repeated.
  On the Android app the copy to its paired home is `copySessionsTo`
  (`lib/tenant/sessions-copy`, which the phone build may carry), called
  only from `lib/home-link/sessions`, by the drain (LA15), with the same
  plan and receipt, no lock (the phone's link runs one thing at a time)
  and no authority (the pairing is the account). The phone's
  copy also names each create's id, kept with its attempt until home answers
  (the session's own, or a fresh one where that is taken, C2875):
  a home that creates once per id (paulgsc/server#432) is asked for that id
  first, and sent the same create again if it lacks it.
  The browser's transfer names none, and a home that predates that mints its
  own, so the one case these cannot tell apart is
  an identical session the account already held and nothing claims: it is adopted
  in place of a new copy, never added to. Across tabs, plan and run happen under
  one lock (`lib/tenant/transfer-lock`): Web Locks where the browser has them
  (https and localhost), where it is atomic; on plain `http://`, which has none,
  a renewed storage lease, which shrinks a race between two presses to the same
  instant without closing it. A second tab is told it is busy. The receipt is read
  from storage for every write, so a lock that did fail could not overwrite
  another tab's entries.
- _Falsified by:_ a hunk that makes a ceremony function, `markSignedIn`, or the
  sessions backend import `sessions-transfer` or `sessions-copy`, or call
  `createHttpSessionsRepository`'s `create`/`update` with data from
  `createSessionsRepository`; one that calls `copySessionsTo`,
  `copyDeviceSessions`,
  `copyDeviceSessionsAndRefresh`, `useCopyDeviceSessions`, `planTransfer` or
  `runTransfer` from anywhere but the files that own that step (the plan and
  the run are `lib/tenant/sessions-copy`'s, called by the browser's transfer
  and the phone's copy alone); one that drops `planTransfer`'s look for an
  attempt's named id before its content match, lets the content match take an
  id an attempt named, or stops `copySessionsTo` passing `runTransfer` its
  `mint`, so the phone's copy falls back to content alone; one that lets
  the button act on its first press; one that removes the `withTransferLock` call
  in `copyDeviceSessions`, or moves `planTransfer` or `runTransfer` out of the
  function it runs, so that either happens outside the lock; one that makes the
  lock grant on a lease it has not read back, or stop renewing a lease while a
  transfer runs (`lib/tenant/transfer-lock`); one that has `runTransfer` write
  a receipt it read before the first send instead of reading it again for every
  write (the `write` helper); one that removes or bypasses what keeps a copy
  single: `planTransfer`'s check of each recorded copy (`remote.get`) or its
  adoption of an unconfirmed attempt, or `runTransfer`'s receipt writes around
  a create (`attempting` before it, `remember` after it, `forgetAttempt` on a
  refusal); or one that makes `copySessionsTo` stop calling `planTransfer`
  and then `runTransfer` once each, hand them a storage other than the
  receipt's (`browserLocalStorage` by default), or create or update a session
  outside them.
- _Scope:_ `apps/www/src`.
- _Why not enforced:_ the callers are pinned by
  `lib/serving-privacy/__tests__/egress-choke-points.test.ts` (each name is
  called from exactly one file), and today's behaviour by
  `lib/tenant/__tests__/sessions-backend.test.ts` ("signing in uploads nothing")
  and `lib/tenant/sessions-transfer/index.test.ts`. A lint rule cannot say a
  button asked first: `components/settings/__tests__/data-home-section.test.tsx`
  pins that it does.

### LA3: a result that outlives its authority is dropped

- _Claim:_ every sessions-store call reads the authority when it starts and, if
  the authority is a different one when it finishes, rejects with
  `StaleAuthorityError` instead of returning, so a view never shows data from the
  store it has moved away from.
- _Falsified by:_ a hunk that adds a method to the object `createSessionsBackend`
  returns without going through `through`, or that removes the `isCurrent` check
  from `through`.
- _Scope:_ `apps/www/src/lib/tenant/sessions-backend.ts`.
- _Why not enforced:_ a test covers the in-flight write
  (`"a result that outlives its authority"`); a lint rule cannot say a method
  "goes through" a helper. The epoch is advanced by `step`, which is pure and
  tested (`lib/authority/__tests__/state.test.ts`).

### LA4: a corpus read carries no credentials

A published lesson is the same for everyone, so it reads the same signed in or
out, on the owner's screen and a viewer's.

- _Claim:_ a `createDataSource` for lessons or vocab passes
  `PUBLIC_READ` in its `fetchOptions`, so `credentials` is `"omit"`.
- _Falsified by:_ a hunk that adds a `createDataSource` in `apps/www/src/lib/*-content`
  or `hangul-vocab` without `fetchOptions: PUBLIC_READ` (or spreading it), or that
  changes `PUBLIC_READ.credentials`.
- _Scope:_ `apps/www/src/lib/{topik-content,hangul-vocab}`.
- _Why not enforced:_ `lib/serving-privacy/__tests__/egress-choke-points.test.ts`
  parses `apps/www/src` and fails on a `createDataSource` call without
  `PUBLIC_READ`, and on a data source outside the named directories being
  unlisted. What it cannot see is a
  corpus read made another way (a package's own `fetch`), which is LA1's scope note.

### LA5: the Pages build cannot reach another origin

- _Claim:_ every HTML document in a build made with `SOME_UI_PROFILE=pages` carries
  `<meta http-equiv="Content-Security-Policy" content="connect-src 'self'">` as the
  first element of `<head>`, so a `fetch`, `WebSocket`, `EventSource` or beacon to
  any other origin is blocked by the browser. The lan, Docker and Android builds
  do not carry it, and are not claimed to.
- _Falsified by:_ a hunk in `apps/www/vite.config.ts` that widens
  `PAGES_CONNECT_POLICY` beyond `'self'`, removes `pagesConnectPolicy()` from the
  plugin list, changes its `injectTo` from `head-prepend`, or changes the profile
  name it keys on; one that makes `publicSite` write a page from anything but a
  template Vite's HTML plugin emitted, or put a page's own words ahead of the
  template's `<head>`; or one that adds another `<meta http-equiv>` policy ahead
  of it to a template the Pages build carries (`SITE_TEMPLATES` in
  `apps/www/src/landing/output.ts`: `apps/www/landing/*.html`) or to a page
  `apps/www/src/landing` renders.
- _Scope:_ `apps/www/vite.config.ts`, the Pages build's templates, and
  `apps/www/src/landing`.
- _Why not enforced:_ a type or a lint rule cannot see a build's output. The
  claim is checked against the output by `tests/local-mode/no-egress.spec.ts`,
  which finds the tag, shows the policy blocks a real request, and loads the
  site's pages (the landing, the résumé, the authorship record and the 404
  page) with no violation; `pr.yml` runs it on any change to `apps/www/src` or
  the files above (wiring, not reviewable here). The lan and Docker builds are
  left out because they reach `file_host` on another port of the same host and
  a music-overlay socket, neither of which a `connect-src` can name without
  also blocking the learner's own choices.

### LA6 (retired): behaviour reaches the account only with the person's opt-in

- _Retired:_ #3691 (the owner, 2026-12-05: "Phone only, retire presence and
  the web nudge"). A browser sends no signals, presence lease or push
  subscription any more, so there is no behaviour for the opt-in to gate, and
  Settings no longer offers it. The `reporting` flag and transport purpose went
  with it. `tests/local-mode/no-egress.spec.ts` still checks an account
  is sent none of that behaviour.

### LA7 (retired): a reflection reaches no server, but a spoken one's audio its person keeps on home

- _Retired:_ HF3 (#2178; the owner's decisions D1 and D2 on #2174: home is the
  owner's own store, and reflection text reaches the routine by the mailbox
  as its minimum). A written reflection now goes home through the drain and
  is kept there for good, so "reaches no server" no longer describes the code,
  and the share sheet that was its one way out (`shareReflections`, the
  arrival question, the reflections Drive folder) is gone. LA23 and LA24
  carry what still holds.

### LA8 (retired): the phone reaches its home server through one module, and lets go only on a tap

- _Retired:_ #4278 (the owner, 2026-12-23: home is "our database, it's our
  service"). It listed every request the phone may make of home, who may make
  it and at which moment, so each new kind of record had to be argued into it.
  Asking home needs no permission: `kinds.ts` declares the kinds. What it held
  that is real has its own place: the pairing's key and the one way out of the
  phone (LA22), what may leave the phone (LA23), when a run is asked for
  (LA15), and deleting on home (LA19). How often a screen's read repeats is
  that module's own, with its tests. A comment that cites LA8 for one request
  through the link describes that request; it limits nothing.

### LA9 (retired): aph is sent home only while its person is using it

- _Retired:_ HF8 (#2182, owner's decision D3). The consent log, the opt-in
  and the stop it gated, aph's way back (`bringBack`, `leaveHome`), the
  telling of choices to home (`told.ts`, `PUT /sharing/:scope`) and the
  `409 sharing_stopped` retelling are gone: a paired phone keeps aph on home
  from its first run, with no choice to make. The moments a run is asked
  for, which were this invariant's reading of intent, are LA15's.

### LA10 (retired): the Jobs record is sent home only while its person is using the wing

- _Retired:_ HF8 (#2182). The Jobs record drains on a paired phone from any
  screen (LA15); its old switch (`home.kept`) is no longer read or kept.
  What the exchange sends, reads and files, and that a refused event stays
  on the phone, is still `lib/jobs/__tests__/home.test.ts`'s; the notice
  token's filing (RUN5) is still read only by `fileNotice` in the run
  `exchangeJobs` makes.

### LA11 (retired): Practice is sent home on its own only while its person keeps sending it

- _Retired:_ HF8 (#2182). The standing send and Settings' tapped "Send to
  home" became one drain (`lib/home-link/drain.ts`, LA15), which a paired
  phone runs with no box to tick; what it carries and that it lets nothing
  go is `drain.test.ts`'s, and the clear that does let a finished session go
  is LA23's.

### LA12 (retired): Korean reads the routine's files from home only while its person shows them there

- _Retired:_ HF8 (#2182). The read log (`some-ui.home.reads.v1`), Settings'
  two-press choice and the words that gated telling home which lessons were
  opened are gone: a paired phone reads the routine's files while Korean is
  open and tells home which it opened, by name. That the read is one at a
  time, never retried, never rejected, and that nothing read outlives its
  pairing, is `lib/home-link/__tests__/routine.test.ts`'s; the moments a
  look is asked for are LA15's.

### LA13: voice notes go home from a paired phone, and none is lost before home has it

Voice notes are drained through LA15's wiring, with a lane of their own
(`lib/home-link/voice.ts`) and no mark: they come from more than one wing
(spoken reflections, the drama's scene notes, soundbites and grammar-lens
and LeetType takes in Practice, voice notes in Jobs, game bites, Studio
takes), so the app shell mounts the lane's watch
on every screen (`HomeLanes`, owner, paulgsc/some-ui#2038). Home keeps each
recording and transcribes it (paulgsc/server#460).

Which notes go, and what each is told home as, is enforced by test
(`lib/home-link/__tests__/voice-copy.test.ts`): a spoken reflection by its session
and when it was said, a written one never; a Jobs voice note by the first pick
or scout event that names it, a draft's only once it is filed, with the event
that recorded its form or, on a pick no longer open, once that form wasn't
used or said in for three days (#2443, C3042); a scene note as the drama's
next scene (`next-scene`), by when it was kept, shared or not (HF2, #2177;
`voice-send.test.ts` sends one never shared); a game bite
(`lib/game-bites`) by its game, with every field it keeps, once its hold
(Undo, and what a bite said first was about) has run out; a Studio take
still on the phone by its project, scene and take
(`<project>:<shot>:<take>`), when it was recorded, its audio leaving the
phone once home holds it (soundbites' `letGoHeldTakes`), unless the owner
chose to keep each until Drive has it too (LG1); a soundbite, once its store
is handed in (`_apk/-phone-stores.ts`, at the app's start), by how it came
to be recorded and when; a grammar-lens take by its line, and a LeetType
take by its session file and screen (`<file>:<screen>`), each by when it was
taken (HF5, #2180); and a Studio idea answer's take (`lib/idea-takes`) as a
Studio note by what it answers (`idea:<idea>:<question>`), by when it was
taken (MIC10, #2428), its words then read back by the idea screen; a
new idea's take (ST26, #2453) the same way, but only once the whole idea is
sent (`lib/takes-desk/__tests__/pattern.test.ts`, "ST26": a take waits on
the phone, `sent` lists none before its release, and only a waiting take is
deleted); and a take with no scene (`lib/library-takes`, ST32, #2590) as a
Studio note named by its own id (`take:<id>`), by when it was taken. That a note's audio is copied
once, before the record names it, that the copy goes once home holds the
note and stays when home refused it, and that no copy is removed
because nothing names it, only once it was let go (SWP1)
(`lib/voice-home/__tests__/runtime.test.ts`); that a note counts as home's
only once home answers with its SHA-256, that a replay counts as held, that
other audio under its id or a field home won't take is a refusal kept and
never sent again unasked but once home is another version (VO4; the owner's Try again marks it to go once its store
offers it again, and only the same audio is copied over its copy there, VO2
in `lib/voice-home/model.ts`), and that a body home did not get or a forgotten phone
refuses nothing (`home.test.ts`); and that the copies' store is reached only
from the voice lane, a copy made only in `voice-copy.ts`, the watch started
only from the lane's hook and the scene notes read for home only there
(`egress-choke-points`). What no test can say is when a note is copied:

- _Claim:_ a voice note's audio is copied for home (`phoneVoiceHome().copy`)
  only while the phone is known to be paired (`pairing().kind === "paired"`,
  #3152), and only from `copyAll` (each
  spoken reflection, named Jobs note, scene note in the draft, game bite past
  its hold, Studio take still on the phone, soundbite, and grammar-lens and
  LeetType take on its desk, and Studio idea answer's take on its desk, a
  new idea's only once its idea is sent, from `watchVoiceNotes`, which
  only `useVoiceHome`'s effect starts, and from the lane's exchange,
  `sendVoice`); the lane's runs are asked for as LA15 says, its
  exchange is `sendVoice` (a copy pass, waited for with any it owes after it, then `exchangeVoice` over the
  store's `keeping`, less what another home deleted (DHG1), asking home by id
  for one whose audio is nowhere here (VO5), its end read with the pass's by `runEnd`, LA14, then,
  only once that exchange is `synced`, one `letGoOnHomesWord(send)`, home's
  word on which Studio takes Drive has, HF11, which does not change the
  run's end, then, whether or not the exchange failed (STEP1, core-utils'
  `steps`), one `markSetAside` over the store's `marks`, home's set-aside
  mark for each note let go on the phone that home holds, or that it listed
  as it was asked for it (VO5), whose copy then waits no more, MIC2, and one
  `sendVideos`, Studio's videos kept for home to make, ST33, and last asks home
  for each note its own store has lost the audio of (VO5); the run ends as
  the first of these that failed did, read with the pass's by `runEnd`), and a copy goes
  only once home holds its note. Letting a note
  go where it was recorded never removes its copy, and the drama's draft
  lets a scene note go on home's word only once home holds the ask that
  named it too (`prompted`, which only LA23's `letGoHeldPrompts` sets).
  A note is set aside only once its mark is owed in the voice-home record
  as storage keeps it: every Let go (`standing: "set-aside"`; a Redo's
  `earlier` owes none) goes through `lib/voice-marks`' `setAsideOwing`,
  which owes the mark, with the store it is kept in (`owe`, which says no
  when storage refused it and then holds it nowhere), before the store
  writes the standing, writes nothing when it can't, and takes the mark
  back when that write fails. Whether home holds the note yet, and whether
  the phone is paired, do not matter: a mark goes by itself only once
  home holds its note or listed it (VO5), or its audio has left this phone
  (`marksDue`). So no exit that lets a held note go needs a check of
  its own. The stores with Let go are spoken reflections, Jobs notes, scene
  notes, soundbites (through `soundbitesOweMarks`), and lens, LeetType
  and Rust Rounds takes (Rust Rounds' since its notes go home, RR6, `from`
  `rust-round`); game bites, Studio takes and the answers to Claude's questions
  about an idea have no Let go. A new idea's takes (ST26) have no Let go
  either: before Send, its Delete, a Redo and the clean-up of a kept
  idea's takes it doesn't name delete for good a take that still `waits`,
  through the desk's `discard`. An answer of an idea on home said again
  (#2579) waits the same way on a desk of its own (`redoDesk`), deleted for
  good only while it waits and no kept idea names it (its Delete, or a
  newer take said again for the same answer; soundbites' `draftRedos`): a
  take a send again already kept in the idea is let go home by the next
  read or send, never deleted. No clean-up deletes a waiting take a start
  brought back, the list lacking it (KS1), unless it was said again since: it
  waits as its item does, and once that has been sent without it, or no
  screen reaches it any more (C3019: a week that is over, a pasted error's
  lost draft, an idea set aside on home), it is set aside, its mark owed, and then goes home (`drop`, C2929; a Rust week's too,
  whose desk's `from` is `rust-round`). A note let go before home held it goes
  with its mark, in one request (`aside`, `lib/home-link/set-aside.ts`), and
  waits on this phone until home says it serves a build that sends one
  (epoch 53), so home never has it unmarked, to hear and file its words
  (paulgsc/server's SA1); so does one whose
  store has yet to keep that, or to be read this launch. Once a take on either desk no longer waits, the one write
  of its standing is its set-aside, when an answer said again replaces it
  and the idea is sent again (`setAsideReplaced`, through the desk's
  `setAsideSent` inside `setAsideOwing`, both desks' `from` `studio`;
  one no desk lists any more is owed its mark alone, through
  `voiceMarks.owe`). Only the desk's own two exits remove it, as on every
  takes desk: making room at the cap of 40, which lets the oldest take
  home holds go (`makesRoom`), and the sweep of a take whose audio never
  landed (`sweepIdeaTakes`), which takes a waiting one too. A mark
  goes to home only while its note reads set aside where it is kept, or
  is listed nowhere by its store, read this pass (`marksSendable`; the
  soundbites count as read only once the pass has read them). One whose
  note reads current, its write still pending in this launch, stays owed
  (`owedHere`) and holds its note back, and asks for a run once it lands
  (`landed`, #4437): it is taken back only by that write failing. One owed
  by a launch before, whose write never landed (the app closed between the
  owe and the soundbites' write), is taken back by the next copy pass
  (`settleMarks`). A pass also forgets a mark whose note
  its store, read, no longer lists and whose copy neither waits nor is
  held, and past `ASIDE_OWED_MAX` (500) owed marks drops the oldest whose
  note has left the phone, home holding it or not (a home without the
  route answers every mark `404`); a mark whose note is still on the phone,
  or whose copy waits, is never dropped, so the cap is passed only by
  those, which the stores' own caps bound. Marks owed stay bounded. A note set aside before marks were owed at Let go, or while no
  lane was wired (`voiceMarks` answers yes until `watchVoiceNotes` wires
  it, first), is owed on the first pass that lists it (`oweMarks` in
  `copyAll` and first in `letGoHeld`), and until then may leave as before.
  A mark home answers `404` for stays owed and is asked for again on every
  run, never given up: a `404` is also what a home without the route
  answers.
- _Falsified by:_ a hunk LA15's falsifier names for the shared files; a hunk
  to `lib/takes-desk/index.ts` that lets `kept` (or `forExport`) list a take
  that still `waits`; one to `lib/takes-desk/pattern.ts` or `index.ts`'s
  `deskList` that clears `waits` anywhere but `release`, or lets `discard`
  remove a take that no longer waits; one to voice-capture's
  `lib/bundle-runtime.ts` (the shared bundle's runtime, which Studio's new
  idea runs on through soundbites' `lib/idea/bundle-runtime.ts`) that calls
  `release` before the records kept hold the record (`send`), or for takes
  no kept record names (`send`'s and `settle`'s takes, from voice-capture's
  `lib/bundle.ts`' `namedBy`, over the spec's `named`; for an idea,
  soundbites' `lib/idea/bundle.ts`) (ST26); one to
  `lib/idea-takes/index.ts`, either `bundle-runtime.ts` or either `bundle.ts` that lets
  the new idea's desk (`bundleDesk`) or the desk of answers said again
  (`redoDesk`) let go a take that no longer `waits`: a call of its
  pattern's `letGo`, a removal there but through `discard`, the desk's
  `sweep` or its making room at the cap, or a set-aside but through
  `setAsideReplaced`; one to `lib/takes-desk/index.ts` that lets
  `setAsideSent` set aside a take that still `waits`, or write the
  standing outside `setAsideOwing`; one to soundbites'
  `lib/idea/on-home-runtime.ts` that sets aside a replaced take before the
  idea sent again is kept, lets its new take go before the replaced one is
  set aside, or sets aside a note home deleted for good; one to soundbites'
  `lib/idea/on-home.ts` that lets `dropRedos`, `openRedos` or `draftRedos`
  reach a take a kept idea names, or ask to drop one before the kept ideas
  are read;
  a hunk to `lib/scene-voice/runtime.ts` that lets `letGo` remove a scene note that
  is not `prompted` (an ask home holds named it, LA23) or that home does not
  hold; a hunk to
  `apps/www/src/lib/serving-privacy/__tests__/egress-choke-points.test.ts`
  that widens the files it pins as naming `copySoon`, `copyRunning`,
  `readStores`, `oweMarks`, `settleMarks`, `marksSendable` or `letGoHeld`,
  drops one of those pins or its `standingsRead` one, or loosens the `using`
  scan they rely on; or a hunk that exports `standingsRead`; a hunk
  to `lib/home-link/voice-copy.ts`, `voice-run.ts`, `voice-watch.ts`,
  `voice-let-go.ts`, `voice-marks-owed.ts`, `voice-candidates.ts` or
  `voice-out.ts` that calls `copy` from anywhere but
  `copyAll`, removes its pairing checks (before every note and again
  after its audio is read), starts
  `copySoon` from anything but `watchVoiceNotes`, its subscriptions and
  `sendVoice`, or makes `sendVoice` anything but a copy pass, then
  `exchangeVoice` over `phoneVoiceHome().keeping`, less what another home
  deleted (DHG1), asking home for one whose audio is nowhere here (VO5),
  then, only after a
  `synced` exchange, one `letGoOnHomesWord(send)`, then, however the
  exchange failed, one `markSetAside` over the same store's `marks` and one
  `sendVideos`, and last the asking for each its store lost the audio of
  (VO5), whose ends only `inSteps` and `runEnd` may change (so
  also one that lets `letGoOnHomesWord` throw, or its outcome reach what
  `sendVoice` returns); one that drops `oweMarks` from `copyAll`, or moves
  it in `letGoHeld` after a store's `letGo`, or has a candidate's `aside`
  say a note is set aside for any standing but `set-aside`; a hunk that
  writes a `set-aside` standing anywhere but inside a `setAsideOwing`
  write (the `setAside` ports of `lib/takes-desk/pattern.ts`,
  `lib/scene-voice/runtime.ts` and `lib/jobs/runtime.ts`, the takes
  desk's `setAsideSent` in `lib/takes-desk/index.ts`, and
  `lib/reflection-voice/index.ts`' `setAside`) or soundbites' `setAside`
  port after `asideMarks().owe` (`packages/ui/soundbites/src/lib/runtime.ts`),
  that writes it when the mark was not owed or keeps it when the mark was
  taken back, or that drops `wireVoiceMarks` from `watchVoiceNotes` or
  `soundbitesOweMarks` from the soundbites route, or calls it later than
  first in `watchVoiceNotes`; one that has a pass take back a mark owed in
  this launch, or the lane's `revision` count one its store has yet to
  keep; one that lets `sendVoice` hand `markSetAside`
  a mark `marksSendable` does not pass, or reads the soundbites' standing
  from a list the pass did not read; one that drops `settleMarks` from
  `copyAll`, or has it forget a mark whose copy waits or is held, or drop
  past `ASIDE_OWED_MAX` one whose note is listed or whose copy waits, or
  any but the oldest; one that
  gives a takes desk whose takes go home (`lib/lens-takes`,
  `lib/leetype-takes`, `lib/library-takes`) a `from` of null, or a store the wrong `from`; one to
  `lib/voice-home/runtime.ts` that has `owe` say yes of a mark storage did
  not keep, or keep one it refused in memory; one to
  `lib/home-link/set-aside.ts` that gives up a mark on a `404`, or has
  `takesAside` say yes before home said it serves this build at epoch 53 or
  later; one to `lib/voice-home/home.ts` or `letGoAt` that sends a note set
  aside without `aside`; a hunk to
  `lib/home-link/lanes.ts` that makes `paired` anything but the link
  holding a pairing; a hunk to `lib/home-link/voice.ts` that makes the lane's `exchange` anything but
  `sendVoice`, or calls `watchVoiceNotes` from anywhere but `useVoiceHome`'s
  effect, or drops its cleanup; a hunk to `lib/scene-voice` that makes
  `sceneNotes` read anything but the draft's list, or lists a note before
  its audio is on the shelf (`shelveTake` in `runtime.ts`); a hunk to
  `lib/voice-home/runtime.ts` that
  removes a copy from the shelf on anything but a `held` answer, a record
  storage would not keep, or in `sweep`, lets `sweep` remove a copy the
  record names waiting or refused, writes the record naming a copy before
  the shelf took it, or counts a copy whose record storage did not keep; or
  a hunk to `lib/voice-home/home.ts` that counts a note held without home's
  `200` naming its id and the phone's SHA-256, or refuses one on a `422`
  that names only its body.
- _Scope:_ LA15's shared files, `apps/www/src/lib/home-link/voice.ts`,
  `voice-copy.ts`, `voice-out.ts`, `voice-candidates.ts`,
  `voice-marks-owed.ts`, `voice-run.ts`, `voice-let-go.ts`, `voice-held.ts`,
  `voice-watch.ts`, `set-aside.ts`, `apps/www/src/lib/voice-home/**`,
  `apps/www/src/lib/voice-marks/**`, `apps/www/src/lib/takes-desk/pattern.ts`
  and `index.ts`, `apps/www/src/lib/idea-takes/index.ts`,
  `packages/ui/soundbites/src/lib/idea/bundle-runtime.ts`, `bundle.ts` and
  `on-home.ts` and `on-home-runtime.ts`,
  `packages/voice-capture/src/lib/bundle-runtime.ts` and `bundle.ts`,
  `apps/www/src/lib/jobs/runtime.ts`, `apps/www/src/lib/reflection-voice/index.ts`,
  `packages/ui/soundbites/src/lib/runtime.ts` and `aside-marks.ts`,
  `apps/www/src/lib/scene-voice/index.ts`, `runtime.ts`,
  `apps/www/src/lib/soundbite-keeping/index.ts`,
  `apps/www/src/lib/library-takes/index.ts`.
- _Tolerance:_ a note let go before the watch copies it (the app closed in
  between, or a long pass had not reached it) is not copied; one the copies'
  shelf has no room for (`VOICE_HOME_MAX_BYTES`, a hundred minutes, or the
  phone's own budget) goes straight from its own store instead (VO3 in
  `lib/voice-home/model.ts`, #3975), so it is lost only if its store lets it
  go before home holds it; one whose record storage will not keep waits
  until it does, and is lost if it is let go meanwhile; a note on
  Android 7, whose native request sends no body, waits and is never sent,
  and Settings says sending went wrong. A reflection that leaves the bounded
  list before it is copied is not copied either. A Jobs note let go once its
  share arrived in Drive before a copy was made, and a note whose audio is
  gone, are never copied, and Settings says so (LA14). A note recorded on a
  phone that was never paired is not copied until it is. A scene note kept
  before HF2 noted when is told home as of its copy. A note set aside
  before marks were owed at Let go, or before the lane was wired, may leave
  the phone before the pass that owes its mark. A home put back to a version before epoch 53 while the app
  stays in front is sent such a note as if it still took the mark with it,
  until the phone next asks what it serves. While home runs a server without the set-aside route (before
  paulgsc/server#638), marks past `ASIDE_OWED_MAX` are lost, the oldest of
  those whose notes left the phone first; once home runs one with it, the
  marks owed drain.
- _Why not enforced:_ which files call the copy, the watch and the scene
  notes' read are pinned (`egress-choke-points`). Whether each call
  copies only while the phone is paired is a reading of its guard, which a
  source scan sees as text and a lint rule cannot tie to the link's state.
  Held when declared (reworded for HF8, and for HF2), by reading every
  call: `copy` only in `copyAll`, behind the pairing check before each note and
  after its audio is read; `sceneNotes.read` only in `candidates`, over
  the draft's list, which `shelveTake` writes only after the audio is
  shelved; the soundbites, lens takes and LeetType takes read only in
  `readSoundbites` and `candidates`, from the stores themselves (HF5);
  `watchVoiceNotes` only in
  `useVoiceHome`'s effect, which returns its cleanup; `useVoiceHome` only in
  `HomeLanes`, which `_dashboard.tsx` mounts under `VITE_DEVICE_BACKEND`;
  `shelf.remove` in the runtime only on `held` and in `sweep`, which keeps
  waiting and refused copies. For MIC2, by reading every write of a
  `set-aside` standing (`grep -rn '"set-aside"'`: the five `setAside`
  ports, each inside `setAsideOwing` or after `owe`, and the stores' own
  writes, which only those ports call), `oweMarks`' two calls (in `copyAll`
  after the sources are read, and first in `letGoHeld`) and `asideAt`,
  which answers only for `set-aside`; that each store owes before it
  writes, and writes nothing without, is held by its own test (the desk's
  `pattern.test.ts`, `scene-voice/runtime.test.ts`, `jobs/__tests__/runtime.test.ts`,
  soundbites' `components/soundbites/index.test.tsx`, `voice-marks/index.test.ts`),
  and the marks' path end to end, `marksSendable` and `settleMarks`
  included, by `voice-aside.test.ts`, `set-aside.test.ts`, what asks for its
  run by `voice-lane-aside.test.ts`,
  and `lib/voice-home/__tests__/model.test.ts` and `runtime.test.ts`.

### LA14: Settings never says a voice note waits that this phone cannot send

A promise held by tests (paulgsc/some-ui#2088, `Change-Kind: defect`,
widening LA13): on the owner's phone Settings said "2 voice notes wait on this
phone" for good, with Send now changing nothing. They were Jobs notes whose
audio the Jobs runtime let go once their share arrived in Drive (`arrived()`,
`releasedVoice`), still offered by `jobsNotes`; and every copy that failed
was silent, so the run ended as if all had gone.

- _Claim:_ on a paired phone, the count Settings says waits
  (`voiceLane.useCounts`) is only notes this phone can still copy or send,
  now or once what each waits for comes (a home new enough for it; for a
  soundbite let go, its store keeping that, LA13);
  one it can never send is named with why (`unsentLines`: gone from this
  phone, as the Jobs notes let go before LG1 are, once home, asked, answers
  that it lacks it too, and until then neither counted nor named (VO5,
  `lib/voice-home/home.ts`); and each note home refused
  is listed with why, VO2 in `lib/voice-home/model.ts`, GWB23, and tried
  again by itself once home runs another version, VO4 there), and a run whose copy pass left a
  note it could copy uncopied ends failed with why (`runEnd`: this phone's
  fault, `fault`), which `laneView` words. A note with no room for a copy,
  or whose copy's record storage won't keep, is not uncopied: it goes straight from its store in the same run (VO3, #3975,
  which retired the run's "No room" end, since room only came once home held
  what the run could not send).
- _Family:_ every source state of a note: still on the phone; a Jobs note a
  Drive share carried, copied before or not; its audio gone; its
  copy refused by the shelf (no room), by storage that won't keep the record,
  or by an error; refused by home, of each refusal kind, tried again or
  not; and every outcome of the exchange after the pass (sent all,
  home forgot the phone, home answered otherwise), with a run before it or
  none.
- _Proof:_ `lib/home-link/__tests__/voice-copy.test.ts` (a Jobs note a Drive
  share carried is a candidate like any other; a gone note is counted, once
  home answers it lacks it, until settled); `lib/home-link/__tests__/voice-send.test.ts`
  (`sendVoice` and the lane's count over fake stores: a gone note fails no
  run and stops waiting, a note with no room for a copy goes straight and
  fails nothing, and so does one whose copy storage won't note ("VO3"), a
  read that throws fails it as the
  phone's fault and the pass goes on, and a Jobs note whose audio is gone is
  named gone; each before any run and after one; and "VO2": a refused note
  stays listed and is never named gone, tried again or not);
  `lib/voice-home/__tests__/model.test.ts` ("how a run ends after a copy pass
  (LA14)": every pair of note ends, with and without a gone note, against
  every exchange end); `lib/voice-home/__tests__/runtime.test.ts` (`copy`
  says `roomless` and `unkept`); `lib/home-link/__tests__/words.test.ts` (each
  failed run's line, and none naming the machinery); and
  `components/settings/__tests__/device-kept-on-home.test.tsx` (Settings
  shows the notes it can't send, and says nothing waits for them).
- _Tolerance:_ a pass under way when Send now is pressed is the one the run
  waits on, so a note changed during it is counted by the next run. A copy
  whose audio is gone counts as waiting until home answers whether it has
  the recording and, where it does, takes or refuses any set-aside mark
  owed for it (VO5); and so does its row, where it still has one, until the
  copy pass after that.

### LA15: a paired phone drains what it keeps to home on its own, at the moments its person is using the app

Everything the page keeps for home goes through one wiring
(`lib/home-link/lanes.ts`). Clock's sensed records alone have a second way:
with no page in front, Java sends each it still holds (`ClockOutbox`, C2254),
one at a time at the pace's rate with no burst (`NativeSends`, HERD7), and
this invariant doesn't reach it. A lane declares its exchange, how its record moves
and its sheet's counts; every lane shares the runtime (`kept-runtime.ts`), the
watch (`kept-watch.ts`) and the app shell's mounting of it
(`components/device-home-glyph.tsx`'s `HomeLanes`, on every screen of the
Android app; aph's lane while aph's screens hand its store in, since only they
may import `@some-ui/aph`). There is no choice: a paired phone drains.

**What goes is not listed here.** The kinds are `kinds.ts`'; the requests each
lane makes are its module's, held by the tests beside it
(`lib/home-link/__tests__/`, `packages/ui/aph/src/lib/__tests__/`,
`packages/ui/rust-rounds/src/lib/`). What may leave the phone is LA23.

This invariant is about work, not about what home may know: it keeps the page
from asking while nobody uses it, from asking twice at once, and from pressing
a home that is busy or away. A story that wants another moment changes it for
that reason alone. A screen that hears of the other phone's change (LA21) reads
it with its own ask, not a lane's run.

- _Claim:_ `askKept`, `nudgeKept` and `pullKept` (`lib/home-link/kept-watch.ts`) ask for a
  run of a lane only while the phone is paired and the document is visible,
  and only at these moments: from `watchKept`, which only `useLaneHome` starts
  (`watchLane`), for as long as `HomeLanes` is mounted, on the watch starting, a move of the
  lane's revision (its record changed on this phone), the app coming back to
  the foreground or the network coming back (neither for a lane in step moments
  ago whose record hasn't changed since, `inStepNow`, HERD5; a lane that can't
  say all it holds, `whole`, runs each time), the phone being paired, the link
  freeing up after another run turned the lane's away, another lane starting
  while this one still waits on such a moment
  (`lane-order.ts`: a lane with recordings home doesn't hold goes first, RGF1;
  one that carries more pressing things starts in the other's place, CBU1; one as
  pressing that went longer ago does too, HERD8; and
  one waiting starts in place of one home was silent or busy at),
  home's busy ending
  after home turned it away (AD3), or the link's hold away from home ending
  after a run found no answer (AW1, `lib/home-link/away.ts`); from `askLane`,
  which only a Send now button and a refused note's Try again
  (`retryVoiceNote`) call; from `nudgeLane`, which only a screen that opens
  with no Quickfire set calls (`useNoCards`, `lib/home-link/quickfire.ts`;
  C3075): once as it opens, as its last set closes, as the week turns and as
  the phone is paired anew, joining a run under way and leaving the hold away
  from home and home's busy as they are; or, for a pull (a drag down from the top
  of a page, PULL3), from `pullKept`, which only `homeRefresher`
  (`lib/home-link/pull.ts`) calls, for each lane `useLaneHome` watches, one at a
  time, and once more for a lane whose run the link turned away, but not for
  a lane that got in step within `FRESH_MS` of it, which that run answers
  (HERD5; a change on this phone runs its lane by itself). A pull lets
  the hold away from home go but keeps the stretch's tries, so pulls one after
  another do not start its backoff over; and a moment that changed nothing on
  this phone joins the run under way (`nudge`) rather than asking another after
  it (HERD1). No lane is asked on a timer: home's busy and the hold away each
  end on one (the link's, `runtime.ts`), which only opens the link again. One
  drain run goes at a time (`drain`, called only by `lanes.ts`), under the
  pairing the phone holds when it starts (`laneExchange`), each request at its
  turn on the pace every request to home takes (`lib/home-link/pace.ts`). The
  link refuses a request once the phone stops or goes to the background; a run
  is over only once every request it started has settled; and one that ends
  part way keeps what home took and never sends it again (KAA1,
  `lib/home-link/__tests__/cut-lanes.test.ts`). A failed request is
  not retried by the link: the next moment is the next try (`native-http` asks
  another network once when a request never reached home, NA2; and the link
  sends a write of Ideas home called late, having written nothing, again under
  a new number, twice at most, WRO1). What the Jobs and the Rust Rounds screens show
  of home's, the Jobs record among it, is read beside the lanes, never by a
  lane's run but for a Jobs record that hasn't read all of home's since it began
  (JR1), that owes home a file, or whose event home just refused
  (`lib/home-link/jobs-reads`, JP1, and `rust-reads`, HERD9): as the app or the
  network comes back, one of those screens opens, the phone is paired or home
  can be asked again (moments after a whole read, once as that read stops
  answering), and by a pull on one of those
  screens or, for Rust Rounds' weeks, on Practice's Home; the cards' rounds
  only while Rust Rounds is open. The other phone's reading aloud is read so too
  (`practice-beside`), as the app or the network comes back, the phone is paired
  or home can be asked again, but for a kind Practice's lane read since the app
  came to the front; what only that lane can do about it moves its `revision`
  (`koreanLeft`). aph's record is read so while its screens are open, at a pull
  too (`aph`, AR1). aph's lane still reads the record after each run, Rust
  Rounds' the work time it sent, and Practice's asks home for reading aloud
  where that read didn't. Korean's looks at home's lists are read by topik's own
  query, on the lesson mounting and the app coming back to the front, never on
  an interval, a reconnect or a retry.
- _Falsified by:_ a hunk to `lib/home-link/kept-watch.ts` that reaches
  `askKept` or `nudgeKept` from anything but `watchKept`'s record, run and link subscriptions, its
  `visibilitychange` and `online` listeners and its first ask, has `pullKept`
  ask other than through `mayAsk` and the lane's `pull`, adds a timer, changes
  when a listener asks, has `onBack` leave alone any lane but one with `whole`,
  in step within `FRESH_MS` and unchanged here since that run began, removes or changes anything the cleanup `watchKept`
  returns undoes, or removes `mayAsk`'s check that the phone is paired or that
  the document is visible; one that calls `pullKept` from anywhere but
  `homeRefresher`, `homeRefresher` from anywhere but `lanes.ts`'s `homePullOf`,
  or registers it anywhere but `useHomePull`'s effect; one to
  `lib/home-link/pull.ts` that asks two lanes at once, asks a lane again other
  than once after a run the link turned away, lets `checkAgain` start a pull
  while one is out, or lets a pull read as in step when a run that answered it
  ended in a way `resynced` (`kept-model.ts`) does not accept; one to
  `kept-runtime.ts` or `kept-model.ts` that answers a pull with a run other
  than the one under way or, with none, the one the pull asks for, or before a
  stopped run that goes on has ended (HERD4), lets `laneExchange` run unpaired or under a
  pairing other than the one read when the run starts, or makes a run say
  anything but busy once home answered one of its requests `429` (unless it was
  forgotten or stopped); one to `lane-order.ts` that asks a lane other than
  through its `mayAsk` (paired, in front), or other than as another starts
  (one waiting, `isWaiting`, that goes in its place, `askBefore`); one to `lanes.ts` that calls `watchKept` from anywhere
  but `watchLane`, `watchLane` from anywhere but `useLaneHome`'s effect, or keeps that effect from returning its cleanup,
  calls `askKept` from anywhere but `askLane` or `nudgeKept` from anywhere but `nudgeLane`, runs a lane other than through
  the link's `drain`, makes `paired` anything but the link holding a pairing,
  or adds a lane to `watched` anywhere but `watchLane` or leaves it there past
  that effect's cleanup; one that calls `askLane` other than from a button's press, or `nudgeLane`
  other than from `useNoCards`' effect, or has that effect run on anything but
  the screen opening empty, the week or the pairing;
  one that mounts `HomeLanes` anywhere but `routes/_dashboard.tsx` in the
  device build, a watch (`useLaneHome`, `useVoiceHome`) or `useHomePull`
  anywhere but `HomeLanes`, drops a lane from it, or mounts `DeviceAphLane`
  anywhere but `routes/_dashboard/_apk/aph.tsx`; one to `runtime.ts` or
  `model.ts` that sends a request other than at its turn on the link's pace,
  takes a turn for one it answers busy itself, starts a drain run beside
  another or beside a send, an Unpair or a pairing again over one home forgot
  (SIGNIN3), lets any of those send before the drain run it stopped has ended,
  lets `work` end before every request it started has settled (`inFlight`,
  `track`), weakens the stop on going to the background (`onHidden`), or
  retries a request; one that makes a lane's `revision` stand still when what
  it would send changes on this phone; one to `leetype-log.ts`'s `sendLogs`
  that sends an event `taken` says home took; one that has a refresher of those screens
  (`beside-pull.ts`) wait on a lane's run, or has `beside.ts`,
  `jobs-reads.ts`, `rust-reads.ts`, `practice-beside.ts` or `aph.ts` read home at a moment this claim doesn't name, a timer's
  among them; one that has topik's
  `routine-files-queries` or `home-sets-queries` ask on an interval, a
  reconnect or a retry, or `routine.ts` start a look while one under the same
  pairing is on its way or keep an answer whose pairing is not the phone's when
  it lands; or one that deletes, renames or moves anything this claim names
  without carrying the claim to its new place.
- _Scope:_ `apps/www/src/lib/home-link/kept-watch.ts`, `lanes.ts`, `lane-order.ts`,
  `kept-runtime.ts`, `kept-model.ts`, `pull.ts`, `runtime.ts`, `model.ts`,
  `routine.ts`, `leetype-log.ts`, `quickfire.ts`, `beside.ts`, `beside-pull.ts`, `jobs-reads.ts`, `rust-reads.ts`, `practice-beside.ts`, `aph.ts` and each lane's `revision` beside them;
  `apps/www/src/components/device-home-glyph.tsx`,
  `apps/www/src/components/settings/device-kept-on-home.tsx`,
  `apps/www/src/components/aph/device-aph-lane.tsx`,
  `apps/www/src/routes/_dashboard.tsx`, `apps/www/src/lib/jobs/pull.ts`, and
  topik's `adapter/server/routine-files-queries` and `home-sets-queries`.
- _Why not enforced:_ how a run answers each moment is held by tests
  (`lib/home-link/__tests__/`: `kept.test.ts`, `herd.test.ts`, `pull.test.ts`,
  `runtime.test.ts`, `drain-paced.test.ts`, `practice.test.ts`;
  `components/__tests__/device-home-glyph.test.tsx`;
  `lib/jobs/__tests__/pull.test.ts`), and that only `lanes.ts` runs the drain by
  `egress-choke-points`. Whether a moment is one where the person is using the
  app is a reading of intent: a test sees a listener, not why it is there.
  Narrowed for #4278 to when a run goes, by reading each caller again:
  `watchKept` only in `useLaneHome`'s effect; `askKept` in `watchKept` and
  `askLane`; `nudgeKept` in `watchKept` and `nudgeLane`, and that only in
  `useNoCards`' effect; `askLane` only in a Send now's `onClick` and
  `retryVoiceNote`; `drain` only in
  `lanes.ts`. What each lane sends, which it also listed, is `kinds.ts`' and
  the lanes' own tests', so it no longer has to be kept in step here (#4204,
  #4257).
- _Tolerance:_ Studio's time log tells no one of a write, so a screen
  entered or left in Studio asks for no run, and Practice's waiting count
  shows it from the count's next redraw (#2425). Rust Rounds: a round home
  holds with a program home has not recorded yet is read again at each read of the
  rounds, those the phone lacks first, at most `READS_PER_EXCHANGE` in all, until
  home has; one whose answer the phone can't read is marked (`unread`) and
  never read again; and what the phone knows home holds is of the home it
  learned it from (RR4b, #2347). Quickfire: a run under way as the week turns
  asked for the old week's sets, and answers the screen's ask for the new one,
  so a screen left open with no cards then waits for the next moment.

### LA16 (retired): written reflections are kept on home, append-only, and the phone lets one go only once home holds it

- _Retired:_ #4278. Its claim was that a reflection reaches home by one path
  only and that the one-tap answers never do. How one reaches home is no longer
  limited. What still holds: the one-tap answers go to home and no further (LA24); a reflection leaves the phone only once home has it (LA23), and where a
  reflection may go past home (LA24), which keeps the import lists.

### LA18 (retired): an ask for the next scene goes home through the drain alone, and the phone lets it go only once home holds it

- _Retired:_ #4278. "Through the drain alone" fenced sending to home. That an
  ask and its scene notes leave only once home holds them is LA23's; that one
  never reaches a share sheet is LA24's.

### LA19: a record kept on home is deleted only through My data's sheet, a kept lesson also by its own Remove, and a draft's delete never reaches home

The owner's rule on MY-DATA (#2473, MD0 #2474, 2026-11-01 and 2026-11-02):
deleting is "dedicated to only one place". A record kept on home is
deleted only through My data's delete path, white-gloved (MD3, #2477). The
owner added a second page on that same path on 2026-11-16 (#3070, the
owner's comment: "I should be able to delete them"): Takes › Needs your
attention (HEARD3, #3075) opens My data's sheet, with its words and its
receipt, on one take home couldn't hear well; of any kind since the
owner's answer on 2026-11-16 (#3076: "allow delete for any kind home
couldn't hear"; HEARD4, #3079). My data's own rows offer that delete too
since the owner's answer on 2026-11-17 (paulgsc/server#919, recorded on
#3070: "yes, My data should offer the unheard delete too"; HEARD5, #3084,
C460). A draft, something
still being made that hasn't gone home (a retake, an unsent idea answer's
Delete), is deleted where it was made, and that delete is the phone's
alone.

What is kept on Korean's shelf is content to study again, not a record, and
has a Remove of its own: the owner (2026-12-23, #4050), asked whether removing
a saved lesson or round on one phone should delete it from home and the other
phone, for good, answered "go with the recommendations for all blockers", and
the recommendation was yes (C2842, C2843).

What is enforced by test, in
`apps/www/src/lib/serving-privacy/__tests__/egress-choke-points.test.ts`
("LA19 (MD5)"):

- Of every request the phone sends home (`send(method, path, …)`), only
  `lib/home-link/delete-note.ts` sends a `DELETE`: one of `deletePath(id)`
  per note, and one of `callStepPath(feed, key, step)` per confirm of a
  feed episode's step, a week of the call or of Playoff Delta (ST38, #2661;
  FEED4: the episode's video, then the rest of its folder). The one other
  sender is `lib/home-link/shelf-removals.ts`: one `/shelf/topik/:key` for
  each item removed by hand.
- A request whose method isn't written where it is sent comes from one of
  five pinned callers, none of which can send a `DELETE` to a record: the
  Jobs notice's `/jobs/notice`, `noticingBusy`'s pass-through, the
  sessions transport (`GET`, `POST`, `PATCH`), the shelf (`GET`, `PUT`)
  and Ideas on home's list entry (`PUT` or `DELETE` of
  `/idea-lists/{topics,keywords}/:name`, which puts an entry on a list
  home keeps or takes it off, a mark, never a record; ST26 (c), #2453).
- No other source names a `DELETE` beside a `/voice-notes/`,
  `/call/videos/` or `/feeds/` path.
- Only `lib/my-data/index.ts` imports `delete-note`. It hands `deleteNotes`
  to `createDeleting`, and `deleteCallStep` to `createCallDeleting`, each as
  its one port. Only that delete runtime calls each port, once.

What no test can say is when the runtime runs, and what a draft's delete
reaches:

- _Claim:_ in the Android app, `deleteNotes` is called only by
  `createDeleting`'s `run` (`lib/my-data/deleting-runtime.ts`). That run
  starts only when `stepDeleting` (`lib/my-data/deleting.ts`) has accepted
  a `confirmed`. It accepts one only from an `asking` sheet, or from an
  `ended` sheet's `retryable` notes. `confirm` is called only from the
  sheet's "Delete for good" and Try again buttons (`DeleteSheetView`'s
  `onConfirm`, `components/settings/device-my-data-delete.tsx`), on My
  data's page or on Needs your attention's
  (`routes/_dashboard/_apk/journal/takes/attention.tsx`), which share one
  `phoneDeleting()`. Before that button, the sheet shows `DELETING.goes`
  and `DELETING.stays`, with "Keep it" first. A sheet is asked (`asked`)
  only for recordings `offersDelete` passes, or, on Needs your attention,
  for one take of a kind this build knows (`isKind`, `lib/my-data/model.ts`).
  Both offer every kind (the owner, #3076 and server#919), each of which
  this phone lets go of its own copy of (`lib/home-link/voice-let-go`'s
  `DELETED_LETS_GO`). The page lists only
  takes home couldn't hear, and home deletes such a take of any kind
  (paulgsc/server#912); a take of a kind home keeps for good that home
  heard, or any take a home before #912 holds, is answered `409`, which
  the sheet says, and nothing goes. My data's own rows offer only what
  home's list marks `deletable` (`lib/my-data/model.ts`, false when home
  says nothing and for a recording only this phone holds): Studio's
  recordings, and since paulgsc/server#919 a take of any kind home
  couldn't hear; a home before #919 marks only Studio's. A Studio or
  soundbite row is offered only once this phone's read says its store is
  handed in (`offersDelete`'s `unread`, null until read). Every other delete of a recording on the phone (a
  draft's) neither imports the link or My data nor calls `deleteNotes`, and
  none sits in a module that reaches the link; what it reaches past its own
  file is LA20's. Likewise a call week's step: `deleteCallStep` is called
  only by `createCallDeleting`'s `run` (`lib/my-data/call-deleting-runtime.ts`),
  which starts only when `stepCallSheet` (`lib/my-data/call-deleting.ts`)
  has accepted a `confirmed`, from an `asking` sheet or an `ended` sheet
  whose end is `unanswered`. Its `confirm` is called only from that sheet's
  "Delete for good" and Try again (`CallSheetView`'s `onConfirm`,
  `components/settings/device-my-data-calls.tsx`), which shows what goes and
  `CALL_DELETING.stays`, "Keep it" first.
- _Falsified by:_
  - a hunk to `deleting-runtime.ts` that calls `ports.deleteNotes` other
    than in `run`, starts `run` but after a `confirmed` the step accepted,
    or retries on its own;
  - a hunk to `deleting.ts` that lets `stepDeleting` reach `deleting` from
    any sheet but `asking`, or any `ended` sheet's notes but `retryable`'s;
    widens `retryable` to a final answer (`kept`, `notHeld`, `forgotten`);
    or widens `offersDelete` past home's `deletable`, or past a store not
    handed in or not known yet (`WAITS_ON_STORE`, `unread`);
  - a hunk that calls a `Deleting`'s `confirm` from anything but
    `DeleteSheetView`'s `onConfirm`, or `ask` with recordings
    `offersDelete` refuses (`components/settings/device-my-data-recordings.tsx`'s
    `MyDataRecordings` and its `?note=` opening), or, on Needs your attention,
    with more than the one take tapped or with a take `isKind` refuses;
    or a hunk to `my-data/model.ts` that makes `deletable` true where home
    didn't say so (its default, or a recording only this phone holds); or
    a hunk to `my-data/index.ts` whose `readPhone` reads a store as handed
    in that isn't; or a hunk to `device-my-data-recordings.tsx` that hands `MyDataRecordings`, or
    `RecordingsList`'s `?note=` check, an `unread` other than this phone's read
    (null until it is in); or a hunk to `device-my-data-recordings.tsx` that
    makes `MyDataRecordings`'s `unread` optional or defaults it, or passes
    `offersDelete` anything but it; or a hunk to `voice-let-go.ts` that changes which
    kinds `readyToLetGo` waits on a handed-in store for without the same
    change to `deleting.ts`'s `WAITS_ON_STORE`; or a hunk to `voice-home/model.ts` that adds a kind to
    `VOICE_OFS`, which both pages then offer to delete, re-checked against home's delete and its list's `deletable`
    (paulgsc/server `crates/db/voice/src/delete.rs` and `kept.rs`); or a
    hunk to
    `voice-let-go.ts` that makes a kind's `DELETED_LETS_GO` let go of more than
    the copies its receipt names, resolve true while a store kept its copy,
    or drop more of a kind's record than its audio where its store keeps
    one, marked (a reflection, a soundbite, a desk's take: C452);
  - a hunk to `device-my-data-delete.tsx` that drops `DELETING.goes` or
    `DELETING.stays` from the sheet that asks, or puts the confirm before
    "Keep it";
  - a hunk to `call-deleting-runtime.ts` that calls `ports.deleteCallStep`
    other than in `run`, starts `run` but after a `confirmed` the step
    accepted, or retries on its own; a hunk to `call-deleting.ts` that lets
    `stepCallSheet` reach `deleting` from any sheet but `asking`, or an
    `ended` sheet whose end is not `unanswered`, or reads a final answer
    (`409`, `404`, `401`) as `unanswered`; a hunk that calls a `CallDeleting`'s `confirm`
    from anything but `CallSheetView`'s `onConfirm`; or a hunk to
    `device-my-data-calls.tsx` that drops what goes or `CALL_DELETING.stays`
    from the sheet that asks, or puts the confirm before "Keep it";
  - a hunk, to any line, in a file that holds a draft's delete (a store's
    delete, remove or discard of a recording that never reached home,
    anywhere in `apps/www` or `packages`) and that, as it stands after the
    diff, imports `lib/home-link` or `lib/my-data` or calls `deleteNotes`;
    or a hunk that
    puts a draft's delete in a module under `lib/home-link/`;
  - a hunk that reaches the link's `send` under a name other than `send`,
    which the checks above read by name;
  - for Korean's shelf (C2842, C2843), a hunk that has `shelf-home`'s
    `remove` called from anything but `KeptShelf`'s Remove (`list.remove`,
    `@some-ui/shared`'s `components/ui/shelf`), or without its sheet where
    `removal` has words; that keeps a removal of anything but the item the
    list shows; or that has `sendRemovals` send one whose bytes home's list
    doesn't hold;
  - a hunk that narrows or deletes the "LA19 (MD5)" checks, or widens
    their allowlists (`DELETE_SEND`, `DELETE_SENDS`, `REMOVAL_SEND`,
    `VARIABLE_METHOD_SENDS`, `DELETE_WIRING`).
- _Scope:_ `apps/www/src/lib/my-data/deleting.ts`, `deleting-runtime.ts`,
  `call-deleting.ts`, `call-deleting-runtime.ts`, `index.ts`,
  `apps/www/src/lib/home-link/delete-note.ts`, `shelf-removals.ts`,
  `apps/www/src/lib/shelf-home/index.ts`,
  `packages/ui/shared/src/components/ui/shelf/index.tsx`,
  `apps/www/src/components/settings/device-my-data-recordings.tsx`,
  `device-my-data-delete.tsx` and `device-my-data-calls.tsx`,
  `apps/www/src/routes/_dashboard/_apk/journal/takes/attention.tsx`,
  `apps/www/src/lib/my-data/model.ts` (`deletable`),
  `apps/www/src/lib/home-link/voice-let-go.ts` (`DELETED_LETS_GO`,
  `readyToLetGo`) and
  `apps/www/src/lib/voice-home/model.ts` (`VOICE_OFS`). For a draft's delete: every module in
  `apps/www` and `packages` that deletes a recording on the phone.
- _Why not enforced:_
  - **Lint** can't hold that the port runs only after the person's confirm
    in the sheet: that is a path through a component's props and the
    step's states. A rule that followed it would have to trace every
    caller of `confirm`.
  - **A test** can show the step refuses a confirm it shouldn't take, and
    `lib/my-data/__tests__/deleting.test.ts` does. It can't show that no
    other caller reaches `confirm`, an open-ended set.
  - Whether a module's own delete is of a draft or a record depends on
    what it deletes, which no lexical check sees.
  - Held when declared (MD5, #2479), checked by reading each:
    - `ports.deleteNotes` is called only in `run`, after `confirm`'s
      dispatch changed the state.
    - `confirm` is passed only to `DeleteSheetView`'s `onConfirm`, in
      `KindList`.
    - `ask` is called only by `MyDataKind`, through `offersDelete`'s ids,
      and by `KindList`'s `?note=` effect, guarded by `offersDelete`.
    - Amended for a call week's step (ST38, #2661), read the same way:
      `ports.deleteCallStep` is called only in `run`, after `confirm`'s
      dispatch reached `deleting`; `confirm` is passed only to
      `CallSheetView`'s `onConfirm`; `ask` only by `WeekRow`, with what
      `offer` finds home's list lets go. The phone's own copy of a week's
      video, which `forgetCopy` removes on the video's receipt, is a copy
      of what home kept, not a draft.
    - Amended for Needs your attention (HEARD3, #3075), read the same
      way: its route calls `ask(take.of, [take.id])` only from a take's
      Delete…, which `TakeReconcile` shows only where `isKind` passes
      (`reconcileDeletes` from HEARD4, #3079, to HEARD5, #3084, read the
      same way),
      and passes `confirm` only to `DeleteSheetView`'s `onConfirm`
      (through `useDeleting`, beside it); it imports neither `delete-note`
      nor `createDeleting`. What home deleted reaches the
      page by `hearDeletes`, which hears the ids of each receipt.
    - Amended for My data's rows on any kind (HEARD5, #3084, C460), read
      the same way: `PHONE_LETS_GO` and `RECONCILE_LETS_GO` went, every
      kind being offered; `MyDataKind` still asks only for ids
      `offersDelete` passes and `KindList`'s `?note=` effect still runs
      only where it passes; `offersDelete` still requires home's
      `deletable` (`model.ts` defaults it false and sets it false for a
      phone-only recording), which a home before paulgsc/server#919 sets
      on Studio's recordings alone, and refuses a Studio or soundbite row
      until `KindList` has this phone's read (`unread` null before it) and
      that read says the store is handed in; a failed read names every
      store not handed in (`readPhone`).
    - Amended for the figures' pages (C2779), read the same way:
      `MyDataKind` is `MyDataRecordings` and `KindList` is `RecordingsList`,
      which hands it `deleting.ask` only on one kind's page. A recording
      known only from home's whole list is never `deletable` (`homeNoteOf`),
      and the page of every kind offers no delete.
    - The phone's draft deletes (Studio's retake and take removal, an idea
      answer's Delete, the soundbites', lens and LeetType desks' and Rust
      Rounds' deletes, the reflection and scene voice budgets) live in
      packages or in `lib/` modules that don't import the link, so none of
      them reaches it.

### LA20 (not reviewable): a draft's delete reaches nothing that sends, through any chain of calls

A draft's delete hands its recording to its own store, often through a port
its host wires, and what that chain reaches is open-ended: no hunk, its
changed file or a named file can settle it, so a reviewer should neither
flag nor clear a diff on it. LA19's falsifier holds the part a hunk shows
(the draft's own file). What is mechanical is held by test: LA19's checks (only `lib/home-link/delete-note.ts` sends a `DELETE`, but
for `shelf-removals.ts` and an item of Korean's shelf, only
My data's two delete runtimes call it, and no other source names a `DELETE`
beside a `/voice-notes/`, `/call/videos/` or `/feeds/` path), so no chain can delete a record on home. It
was true when declared (MD5, #2479), by the reading listed under LA19's
"Held when declared". Tracked: #2473, the MY-DATA epic.

### LA21: a socket to home is open only while a screen watches it, in front, paired

Two screens' needs hold a WebSocket to the paired home. The recorder's offers
come from home while home has them (GWB4, #2078; the owner chose a WebSocket,
push and pull, on 2026-10-25). And the screens that show Clock (the
foyer's line among them) or the study sessions (Practice Home among them)
hear that another phone's write moved their kind, and read it
again (HS8, #4277, C2924).
What this holds is that the pairing's key stays in the handshake and that no
socket is kept open for nobody: it is no limit on what home may be asked. Another
screen that wants a socket adds itself here.
Native HTTP has no socket, so the one module that opens one is
`lib/home-link/live-socket.ts` (an LA1 exemption), called only by
`lib/home-link/socket-runtime.ts`, which alone reads the pairing's token for it
(`livePairing`, `lib/home-link/live-pairing.ts`). Only the Game day route wires
the feed (`gameDayFeed`), and only `whileWatched` (`lib/home-link/moved.ts`) the
watch. When a socket opens, how it is known to be alive and when it gives up is
one pure machine, `lib/home-link/socket-machine.ts` (`socketStep`);
`live-machine.ts` and `moved-machine.ts` add what each says and hears. Who
reaches each of those is enforced by
`lib/serving-privacy/__tests__/egress-choke-points.test.ts`; the machine by
`lib/home-link/__tests__/live-machine.test.ts` and `moved.test.ts` there; how
the feed opens, pulls, drops a stale offer, tries again and stops by
`lib/home-link/__tests__/live.test.ts`; Game day's messages by
`packages/ui/game-week/src/lib/__tests__/live-wire.test.ts`. What no test can
say is that no other path opens one:

- _Claim:_ `socketStep` asks for a socket (`read-pairing`) only from `connect`,
  which opens nothing unless a screen watches, the page is visible, no socket is
  open or being made and the home link does not hold the phone away from home
  (`held`, AW1, `lib/home-link/away.ts`); it opens one (`open`) only for a
  pairing whose base is `https:` (`liveUrl` turns it into `wss:`;
  `openLiveSocket` refuses any other scheme); a socket is over on `QUIET_MS`
  with nothing from home or `OPEN_MS` without opening, and an event from an
  earlier opening changes nothing; it tells the link (`reached`) when one opens;
  it tries again only after a close that leaves it `away`, after the socket's
  own `retryMs` or at once when home is heard again (`back`) while the link
  holds nothing, or once the link's hold ends (`home`) while it does, and after
  `update` or `unpaired` not until the pairing changes, the app comes back to
  the front or a first screen watches again. Game day's machine adds one try, at
  once after a `4400` that followed a hello with a `lastSeq` (with the `lastSeq`
  forgotten); it sends only a `hello` (once home accepts the socket, and on each
  `choose` while open) and a `ping` every `PING_MS`, drops the offer whenever an
  opening ends, and ignores an offer numbered no later than the last. The watch
  sends only a `ping`, with no data of the phone's. `socket-runtime.ts` opens,
  sends and arms timers only as an effect says; and the Game day route makes the
  feed with `gameDayFeed` only in the device build's non-development branch, as
  `whileWatched` makes the watch only in the Android app's.
- _Falsified by:_ a hunk to `lib/home-link/socket-machine.ts` that returns a
  `read-pairing` effect from anything but `connect`, or calls `connect` from
  anything but `watch`, the shown branch of `visibility`, `relinked` (on a
  changed pairing), the `retry` timer, `home` (the link's hold ending) or `back`
  (while a try waits); that weakens `connect`'s guard, its `held` check
  included; that arms the `retry` timer while the link holds the phone away;
  that returns a `ping` effect from anywhere but `opened` and the `ping` timer;
  that removes the `isStale` check, or removes or lengthens the quiet timer or
  the opening one (`OPEN_MS`); or that retries after a close `triesAgain`
  refuses; one to `live-machine.ts` that calls `connect` but for the 4400 rule,
  widens that rule beyond a hello with a `lastSeq`, returns a `hello` from
  anywhere but `hello`, keeps `offer` when an opening ended, or removes the
  `seq` check in `heard`; one to `live.ts` or `moved.ts` that sends on the socket other than Game day's `hello` (in `run`) and the `ping` each hands `createSocket`, or that does not `stop` the socket as the last screen's watch goes; one to `moved-machine.ts` or `moved.ts` that has the watch say anything but `PING_TEXT`, or puts data of the phone's in it; one that changes
  `linkAfterClose`, `triesAgain` or `retryDelayMs` (`live-model.ts`), or the
  watch's `retryMs`, to retry sooner or after `update` or `unpaired`; one to
  `socket-runtime.ts` that opens a socket, sends on it or arms a timer other
  than in `run` for the matching effect (or `send`, for Game day's `hello`), or
  drops `stop`'s `unwatch` or its unsubscribes, or feeds `home` other than from the link's own hold, or `back` other than from a rise in the link's `awayReleases`; a hunk to `live-socket.ts` that removes the `wss:` check,
  sends the token anywhere but the offered subprotocols, or reports a close it
  asked for; a hunk to `routes/_dashboard/_apk/game-week.tsx` that calls
  `gameDayFeed` outside `PhoneGameWeek`'s ports or in the development branch; a
  hunk to `moved.ts` that makes the watch outside `whileWatched` or without its
  `MOBILE_APP` check; a hunk that widens the LA21 allowlists in the egress test;
  or a hunk that deletes, renames or moves any file, function or constant this
  claim names without carrying the claim to its new place.
- _Scope:_ `apps/www/src/lib/home-link/socket-machine.ts`, `socket-runtime.ts`,
  `live.ts`, `live-machine.ts`, `live-model.ts`, `live-socket.ts`,
  `live-pairing.ts`, `moved.ts`, `moved-machine.ts`,
  `apps/www/src/routes/_dashboard/_apk/game-week.tsx`.
- _Why not enforced:_ the tests drive the machines and the runtimes with a fake
  socket and clock and see what they do in the states they name; whether a new
  event or effect opens a socket at a moment no such screen is open is a reading
  of intent no test or lint can make. Held when amended for HS8 (#4277), by
  reading every call: `connect` from `watch`, `visibility`, `relinked`, the
  `retry` timer, `home` and `back` in `socket-machine.ts`, and from `closed`'s
  4400 rule in `live-machine.ts`; `hello` effects only from `hello` (called by
  `choose` and `opened`); `ping` effects only from `opened` and the `ping`
  timer; `ports.open` only in `run`; `gameDayFeed` only in `gameWeekPorts`'s
  non-`DEV` branch; `createMoved` only in `whileWatched`. One limit, stated rather
  than held: home refuses a revoked session's upgrade with a 401 or 403, and a
  home too old to serve the watch with a 404, which a page sees only as close
  1006, so the phone reads either as `away` and keeps trying (Game day at most
  every 30 s, the watch at most every 5 minutes, or one try each of the link's
  holds while it holds the phone away, and only while such a screen shows)
  until the pairing changes; `4401` reaches it only on a socket already open.

### LA22: the pairing's key goes only to the paired home, over https

- _Claim:_ in the Android app, two HTTP senders use the key a pairing gives, and
  both send it only to the base stored with it, over `https:`, following no
  redirect. The page's is `lib/device-backend/native-http`, the one module that
  names Capacitor's native HTTP (`CapacitorHttp`) and the app's own `HomeRoute`
  plugin; only `lib/home-link/index.ts` imports its index as a value, and only
  that index its `route` (`homeRequest` refuses a credentialed `http:` URL). The other is Java's
  `ClockOutbox.sendHeld`, which sends Clock's sensed records as they come, the
  app open or closed (C2254), reads the key by `HomeCredentialPlugin.storedPairing`, and
  sends nothing to a base that is not `https:`. Both go out by `HomeRoutes` or
  Capacitor's, and nothing else in the app's own code opens a native
  connection (Firebase's SDK reaches Google for Jobs notices). In the
  page, only `lib/home-link/index.ts` and `live-pairing.ts` import the key's
  port (`lib/home-link/credential`). The sync of published lessons and the ask
  whether home works with this build (`GET /compat`) carry no key.
  The phone's sockets read the key
  through `livePairing` alone, called only by `lib/home-link/socket-runtime.ts`,
  and offer it only in the handshake's subprotocols (LA21). The phone is paired only by the pairing form
  (`components/settings/device-pair-form.tsx`), whose button names the host,
  and a name for the phone is sent only as the owner typed it. Unpairing
  forgets the key on the phone whether or not home could be told, and says
  which. The key is stored only by `HomeCredentialPlugin`, sealed by the
  Android Keystore, kept out of every backup and device-to-device transfer
  (`res/xml/backup_rules.xml`, `res/xml/data_extraction_rules.xml`, both named
  by the manifest), and deleted on a read, with its own Keystore key, only when
  it cannot be read and the Keystore does not mark the fault as one that may
  pass (Android 13+).
- _Falsified by:_ a hunk that removes or widens `NATIVE_HTTP_CALLERS`,
  `CREDENTIAL_READERS`, `JAVA_CONNECTS`, `JAVA_ROUTES` or `JAVA_KEY`, or the
  checks of who names `CapacitorHttp`, `HomeRoute` or `HomeCredential` or
  imports `native-http/route`, reads `livePairing`, asks
  `/auth/session` or asks `/compat`, in
  `lib/serving-privacy/__tests__/egress-choke-points.test.ts`; one that passes
  `token` on a sync's `get` or on `look`, or with a URL not built from the
  stored pairing's `base` (or, in `pair`, the address being paired); one that
  removes `homeRequest`'s `https:` check or its `disableRedirects`,
  `ClockOutbox.sendHeld`'s `https:` check, or `HomeRoutes`'
  `setInstanceFollowRedirects(false)`, or has `sendHeld` build its address from
  anything but the stored base; one that has `credential.ts` hand the key to
  anything but its port's caller; one that calls `pair` from anywhere but the pairing form's own press, has that form
  send a name the owner did not type (a default, the device's model), or
  removes the host from its button; one that lets `unpair` keep the key when
  the request fails, or report the phone unpaired when forgetting it failed;
  one that writes the pairing record anywhere but `HomeCredentialPlugin`, or
  stores it there unencrypted; one that makes `HomeCredentialPlugin` delete the
  record or its key (`forgetKey`) anywhere but `read`'s `Lost` branch and
  `write`'s retry after a failure `mayPass` refuses; one that adds a `Lost`
  throw in `decrypt`, or widens a catch that becomes one, without consulting
  `mayPass`, removes a `mayPass` check `decrypt` makes, moves loading the
  Keystore inside such a catch, narrows `mayPass`, or makes `storedKey` throw
  `UnrecoverableKeyException` for anything but an entry that is not a secret
  key; one that removes or narrows an `<exclude>` in either backup rule file,
  removes `android:fullBackupContent` or `android:dataExtractionRules` from the
  manifest, or renames `HomeCredentialPlugin.PREFS` without them; or one that
  deletes, renames or moves anything this claim names without carrying the
  claim to its new place.
- _Scope:_ `apps/www/src/lib/home-link`,
  `apps/www/src/lib/device-backend/native-http`,
  `apps/www/src/components/settings/device-pair-form.tsx`,
  `apps/mobile/android`.
- _Why not enforced:_ who names the native modules, who reads the key and
  the two Java lines above are held by `egress-choke-points`, and the runtime's half by
  `lib/home-link/__tests__/runtime.test.ts`. The Keystore's half, the backup rules
  and that a form's name is the owner's own typing are not seen by any test or
  lint here. Held when declared: moved from LA8, which missed the Java sender,
  by reading `pair`'s one caller, `homeRequest`, `livePairing`'s one reader,
  `sendHeld`'s three callers and every `openConnection`.

### LA23: nothing leaves the phone before home has it

The one place this is stated for every kind. LG1
(`lib/home-link/voice-let-go.ts`) is its other half, for what a third party
says it holds, and LA13 how a voice note gets home.

- _Claim:_ on a paired phone, a record or recording kept for home is removed
  from the phone for home's sake only once home has answered, under the pairing
  the phone holds now or an earlier one to the same home and account (MP1,
  `readSent` in `lib/home-link/sent.ts`), that it holds that very
  item: for example, a session read back
  equal to the phone's (`confirmHeld`, `sameRecord`) and unchanged since
  (`letGoUnchanged`), or, an older one leaving on its own, listed so by home in
  the very read it leaves on, as it was before that was asked for (SOL1,
  `lib/study-sessions/leave.ts`); a written reflection or an ask home answered with exactly
  as sent (`heldWritten` for `trimOffline`, `heldPrompts` for
  `sceneAsks.held`), a scene note only once home also holds the ask that named
  it or it is out of the draft; a written reflection, an ask, a session's stops, counts and one-tap answers, and a sitting of
  Rust Rounds' cards, by what home answers in the very run they leave in (LOA1,
  `leaveOnAnswer`; SS3, LG2), never by what it said in an earlier one, since it
  may have been put back from an older copy; what a list at its cap lets go to make
  room (a soundbite's record, a LeetType answer's note, a grammar-lens entry) by
  what home last answered, asked of it again once a launch for the next in line
  (AHD1, `lib/home-link/ask-ahead.ts`); a Studio sitting's answer once home gives it back
  (SFL1); a kept lesson once home had answered for that very keep of it before
  its list was asked for (`heldAsIs`) and the list has its very bytes, and then only from
  the phone's own list into its cache (`lib/shelf-home/settle.ts`); and a
  recording by the SHA-256 home answered
  with (LG1), or, for an interview take, on home's word that it let the
  recording go as its week closed (`recordingLetGoAt`, IA2). The other removals are the owner's own act: a delete home
  answered with a receipt or refuses as `deleted_for_good` (`letGoDeleted`,
  LA19), an item removed by hand from Korean's shelf, the tally
  rows from before their clear of it on another phone, each of which waits
  until home has it, or a row of that sentence saying at least as much
  (`keepCut`, KPT1; one it refuses for good goes with the clear, and is
  reported), a draft's delete or a game bite's Undo before it was sent, a reflection they
  let go of,
  and, on a phone known to be unpaired, a session whose confirm said it can't
  be brought back (`promiseOf`). A shop's hunch is a question, not a record
  (`NOT_KINDS`): it goes once home has answered its look-up, with
  phrases or that it kept it (KP4, `lib/shop-home/outbox.ts`); one home refused
  stays (RFA1).
- _Falsified by:_ a hunk that removes something from a store of a kind
  `kinds.ts` declares, for room or because it was sent, without home's answer
  for that item under a pairing the claim names; one that makes `confirmHeld` write, or
  `sameRecord` compare less than a copy carries; one that lets the clear or
  the study list's let-go remove a session `confirmHeld` did not report held,
  or any but the ones named; one that widens `mayLeavePhone` to a session not
  completed, or started or finished today, or weakens `removeUnchanged`'s
  `updated_at` match; one that widens `promiseOf` to promise no copy while the
  pairing is anything but unpaired, or calls the plain delete (`ports.remove`)
  under a promise of home; one that passes `trimOffline` anything but
  `heldWritten`, or `sceneAsks.held` or a scene voice's `prompted` anything but
  `heldPrompts`, over the store's own list and what home answered in that run
  (`partOnAnswer` in `lib/home-link/drain.ts`); one that
  lets `afterHeld` or `afterAsk` drop or replace an ask not marked held; one
  that has `sendWhole`, `sendEach` or `sendKeyed` count an item held on an
  answer that does not carry it back as sent, but for a `409` whose own copy at
  home, read back, says all that was sent (`heldAlready`: a soundbite's record,
  SNH1, and a sitting of the cards, LG2); one that has `letGoDeleted`
  called for a note home neither gave a receipt for nor refused as
  `deleted_for_good`, or `letGoRefused` let an interview take's audio go on
  any answer but home's word that it let the recording go; one that has
  `leaveOnAnswer` let go by an answer heard before that run, or a lane let go of
  anything on a run's word that home holds it once its `stands` is false
  (`Under`, `lib/home-link/lanes.ts`, where the rule is stated for every lane), or a caller of `leaveOnAnswer`
  let go of a record changed since it was sent; one that has the shelf's
  settling take an item from the phone's own without home's list naming those
  very bytes, or without home having answered for that keep before the list was
  asked for; one that has a study session leave on its own without home's list
  naming it as `sameRecord` compares it, before the phone's copy of home's is
  stored with it, or while it is unfinished, today's or open; one that lets a hunch go that home hasn't
  answered, or that it refused; or one that drops a note's record of home's copy before every
  store has let go; one that lets `readSent` return a record kept under a
  pairing to another home or account, or where home named no account; one that
  lets `pair` keep an earlier pairing's `id`, or `load` report an `id` other
  than the one stored with the key; one that lets the clear start without its
  confirm, or drops the count or the host from it; one that starts "Let it go"
  or "Remove it" from anything but its own press, passes a promise other than
  the one its question was given, or drops what that question promises
  (`LET_GO.question`, `LET_GO.room.question`); or one that widens
  `LET_GO_CALLERS`, or who may import `study-let-go`, `clear` or `let-go`, in
  `egress-choke-points`; or one that deletes, renames or moves anything this
  claim names without carrying the claim to its new place.
- _Scope:_ `apps/www/src`. A cap on what the phone keeps is not this
  invariant's: each store says its own, and may only make room with what home
  holds.
- _Why not enforced:_ each part is held by its own test
  (`lib/home-link/__tests__/`: `sessions.test.ts`, `clear.test.ts`,
  `drain.test.ts`, `reflections.test.ts`, `prompts.test.ts`,
  `leave-on-answer.test.ts`, `asked-again.test.ts`, `sittings-let-go.test.ts`, `studio-log.test.ts`,
  `went-at-close.test.ts`, `voice-send.test.ts`; `lib/session-reflection/__tests__/policy.test.ts`;
  `lib/study-sessions/__tests__/leave.test.ts`; `lib/scene-ask/index.test.ts`; `lib/scene-voice/runtime.test.ts`;
  `components/settings/__tests__/device-storage.test.tsx`), and who starts a
  session's let-go or the clear by `egress-choke-points`. That no new
  store removes an item on its own is an open set no test or lint can see.
  Held when declared: gathered from LA8, LA15, LA16 and LA18, and its
  pairing clause reworded for MP1, which they didn't say.
- _Tolerance:_ a list `docs/discard-sites.md` records as dropping its oldest
  at a cap whatever home holds, until the owner rules on it (#2265, #4499); and what LA13's
  Tolerance names of a note let go before it was
  copied. Home refuses a `createdAt` more than five minutes past its own
  clock, so on a phone whose clock runs further ahead that session's copy is
  refused, the rest of that run waits, and nothing is let go.

### LA24: a reflection or an ask goes past home only in the ways listed

- _Claim:_ in `apps/www/src`, what the owner said of a session (a reflection:
  typed, spoken or the one-tap answers, `lib/session-reflection`) and an ask
  for the next scene (`lib/scene-ask`) go past home only so: a written
  reflection's text and an ask's markdown by the Jobs mailbox, which home fills
  from `PUT /routine/reflections/:id` and `PUT /routine/prompts/:stamp`; what
  home heard in a spoken one, by the same mailbox; an ask's prompt when the
  owner taps "Copy the prompt" (topik's `generate-lesson`); and a reflection in
  the study-context export the owner shares (`lib/agent-export`). **The
  one-tap answers go to home and no further** (the owner, C2928): by `PUT
  /session-notes/answers/:key` alone, a route home hands nothing on from
  (`paulgsc/server`'s `docs/identity.md`, invariant 43), and past home only in
  the export the owner shares, which stays as it was (Claude's reading of that
  answer) but that it carries what home holds of the sessions
  it lists too, from either phone (C3016). Two lists
  in `apps/www/oxlint.config.ts` hold where a reflection can travel: only the
  modules in `REFLECTION_IMPORTERS` may import one, and the modules that hold
  or show them may import from `@/` only `REFLECTION_MAY_IMPORT`, and nothing
  from `fetch-kit` or `@capacitor`; and one in `egress-choke-points`
  (`SAID_READERS`) holds who may import the home link's modules that hold what
  the owner said (`SAID_IN_LINK`), home's words for it included;
  `SAID_KEPT_IN` lists the link's own modules that import one of those and hand
  none of it on, and `SAID_PATH_ONLY` those that name a path to it and hand none
  back; and `LINK_HOLDERS` holds who outside the link may take the link itself
  (`homeLink`), and `LANE_WIRERS` its lanes' wiring, either of which can ask
  home for any of it. They guard the ways past home (the share sheet and Drive
  behind it, the clipboard, a downloaded file, a link, a request to a third
  party, the mailbox); they are no limit on sending to home.
- _Falsified by:_ a hunk that removes or narrows either LA24 block in
  `apps/www/oxlint.config.ts`, moves a module that holds reflections out of
  `REFLECTION_MODULES`, or disables `no-restricted-imports` in a file either
  covers; one that adds a name to `REFLECTION_MAY_IMPORT` or
  `REFLECTION_IMPORTERS` for a module that opens a way past home this claim
  does not list, or to `SAID_READERS` for one, or that takes one from
  `SAID_IN_LINK`; one that adds to `SAID_KEPT_IN` or `SAID_PATH_ONLY` a
  module that hands on what the owner said, or has one they list hand it on; one
  that adds to `LINK_HOLDERS`, `LANE_WIRERS` or `SAID_PATH_OUTSIDE` a module that opens a way past home this claim does
  not list or hands the link on, to `LINK_NAMES` a name that can ask home, or that
  has one of `LINK_HOLDERS` ask home for what the owner said and pass it on; one that narrows
  `SAID_PATHS`, `holdsLink` or `HANDS_LINK_ON`, or has a module of the link hand
  out the link or a request to a path its caller names; one, in a module any of these lists names, that passes a reflection
  or a value built from one to such a way; one that lets `writtenToSend` pass a
  reflection whose `body.kind` is not `text`, or puts the one-tap answers in the body of any request but `PUT /session-notes/answers/:key`; or one that passes an ask or its text to
  anything that shares, copies or downloads it, but for "Copy the prompt"; or one that deletes,
  renames or moves anything this claim names without carrying the claim to its
  new place.
- _Scope:_ `apps/www/src`. What home hands on is `paulgsc/server`'s
  (`docs/identity.md`, invariants 19, 29, 31 and 43).
- _Why not enforced:_ the imports are, by lint, and
  `egress-choke-points` ("LA24") runs that lint over new readers, over a
  reflection module importing each way past home that is an import, and over
  the drain's own part, and holds the home link's list. A download or a link
  needs no import, and where a
  value goes once an allowed module holds it is data flow, which neither sees.
  Held when declared, by reading each allowed module: `lib/agent-export` alone
  hands a reflection to a share, and `lib/scene-ask` imports nothing that
  sends, its `ask` called only through the port `session-viewport.tsx` hands
  topik.

## Not covered, on purpose

- **The shared origin.** On GitHub Pages every project under the same `github.io`
  origin shares `localStorage` and cookies. This repo does not control that.
- **Device storage is not private storage.** Local data is the device's. It can be
  backed up by the OS (the Android manifest allows backup), read by anyone with
  the device, or lost with it. There is no recovery channel, by design.
- **What a learner chooses to send.** Binding the music overlay opens a WebSocket
  to `file_host`; a browser voice its maker runs online receives the text it
  speaks; the phone's "Share with an agent" (`lib/agent-export`) hands
  Android's share sheet a file of the device's sessions, reflections, stops,
  soundbites, grammar-lens record and takes, and LeetType answers and takes,
  and the owner picks where it goes. The share is a copy that releases nothing
  (LG1), and its "arrived" is the receiver's copy, not home's.
- **What a socket says.** Game day, Clock and the study screens hold a socket
  to home open while they show (LA21). On it the phone
  says it is there and, on Game day, its clock's time and offset, how a game is
  chosen, which one, the games being watched and the last offer it heard: no
  record.
- **The server's side.** What `file_host` stores and logs is
  `paulgsc/server` `docs/identity.md`.
