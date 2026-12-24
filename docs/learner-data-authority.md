# Learner-data authority

Where a learner's data lives, and what that means for what leaves their device.

`apps/www/src/lib/authority` decides it: a state union and one pure `step`
(`state.ts`), a runtime that owns the handles (`runtime.ts`), and a React hook
that only reads a snapshot (`use-authority.ts`). The reasoning for that shape is
`docs/monorepo-boundaries.md`, "Inside a React package: the component is not the
coordinator" (R1). What an account may hold is the canon's Remark 7.6
(`docs/canon/adaptive-learning-canon.typ`); this document is how the browser
keeps to it. Remark 7.7 amends it for the owner (below).

## The owner's deployment

The owner is the only person who signs in, and home (`file_host` on the owner's
home network) is the owner's own storage, as private as the phone (canon
Remark 7.7, #2174). The frame the HOME-FIRST stories move the code toward:

- **Sending to home is the default and asks nothing.** The phone writes
  locally first, drains to home through an outbox, and lets go only what
  home has read back. Amended for Studio's ideas (the owner, #2453,
  2026-11-01): a new idea is one bundle, and it goes home only by its Send,
  whole, never one answer at a time; until then its takes wait on the phone
  (LA13), and deleting one before Send is for good (`docs/discard-sites.md`).
- **A third party is anything beyond the owner's devices and home:** Drive,
  the Jobs mailbox on Cloudflare, the model that reads it. Only what a
  routine needs goes there, by the carrier that keeps the least for the
  shortest time.
- **Nothing is let go because a third party has a copy.**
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
  through a learner's own drive, which serves other learners.

Each invariant below still describes the code, and holds until the change that
moves its code retires or rewords it in the same PR; a hunk that moves code
toward this frame without doing so is a finding.

| Invariant                                                                                                                                                                                        | Moved by    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| LA7 (a reflection reaches no server) (done: LA7 retired, LA16 declared)                                                                                                                          | HF3, #2178  |
| LA8's "only on a tap"; LA9–LA11 and LA13's consent; LA12 (consent to read) (done: LA9–LA12 retired, LA15 declared)                                                                               | HF8, #2182  |
| LA6's reporting reset on every sign-in, on the owner's `lan` build (done: LA6 retired, #3691)                                                                                                    | HF8, #2182  |
| LA13's scene notes copied only once a drama prompt is shared (done: copied once kept)                                                                                                            | HF2, #2177  |
| Every share sheet's let-go (done: HF1, #2176, promise LG1); the Jobs share sheet itself and the archive's (done)                                                                                 | HF2, #2177  |
| The drama prompt's share sheet, and its scene notes let go on a share (done: LA18 declared, LA13 reworded)                                                                                       | HF4, #2179  |
| LA13's notes (done: soundbites, lens and LeetType takes); LA15's drain (done: their notes); the archive (done: gone); LA8's one tap (done: the study list's "Let it go" keeps a home copy first) | HF5, #2180  |
| LG1's Studio takes, which left the phone as soon as home held them (done: they waited on the owner's choice; since #4276 they wait only under "Keep each until Drive has it too")                | HF11, #2401 |

HF8 (#2182, owner's decision D3: no per-domain switch, and no consent log told
to home or enforced by home) removed the phone's consent machinery: the
per-pairing consent log and its telling to home, the choice to show the
routine's files, the two-press marks, aph's way back, and Settings' ledger of
choices. A paired phone drains everything it keeps (LA15); the only choice is
the pairing, and the only taps that let anything leave the phone on home's
word are the clear of finished sessions home holds, the study list's "Let
it go" and the phone-full offer's "Remove it" (LA8). The server half (paulgsc/server#598)
removed `handlers/sharing.rs`, the `sharing_choice` table and every `409
sharing_stopped`, so HF2 (#2177) removed the phone's transitional reading of
that answer (`stoppedOnHome`). LA6 retired with the web nudge (#3691), so its
reporting reset no longer has anything to move.

HF2 (#2177) sends every voice note home when it is kept, a drama's scene
notes included, and files every Jobs decisions and scouts file with home
whatever it names (paulgsc/server#596: a file names its notes by id, and the
routine reads home's transcripts). The Jobs share sheet and "Did they
arrive?" are gone, and "Archive finished sessions" is a copy that lets no
session go, so LG1 (`lib/home-link/voice-let-go.ts`) covers it.

HF4 (#2179; the owner's decisions D2 and D5 on #2174) sends the next scene's
prompt home: "Share the next scene's prompt" became "Ask for the next scene",
which keeps the ask on the phone (`lib/scene-ask`) for the drain to send
(LA18), and home hands it to the routine through the Jobs mailbox
(paulgsc/server `drama_prompt`, its invariant 31). The drama's share sheet
and its Drive folder are gone from the owner's app, and topik's `FileShare`
port and `SharePrompt`, which no host injected, are removed (the owner, on
#2179; `docs/makjang/README.md`, "The loop through the learner's drive").

HF5 (#2180) keeps soundbites, grammar-lens takes, the grammar-lens record
and LeetType's spoken answers on home (paulgsc/server: voice notes said for
`soundbite`, `lens` and `leetype`, study notes for a soundbite's record and an
answer's note, and the Korean record's `lens` entries; docs/identity.md
invariants 23, 25 and 30). Each goes through the voice lane (LA13) or the
drain (LA15). At its cap each store makes room for a new one with the oldest
home holds, and refuses it while home holds none (LG1). Since #4276 no
recording is kept past home's word: the audio leaves once home holds it, and
a cap counts the rows that stay. The study-context export is a copy for the owner's own agent that lets
nothing go, and "Archive finished sessions" is gone: home already holds
finished sessions. The study list's "Let it go" keeps a home copy first: on
a paired phone it copies the session home, whatever its status, reads it
back, and lets the phone's copy go only once home holds it as it is and it
is unchanged since (LA8). Home keeps its plan, status and times, and when
it was made (paulgsc/server#630). A phone that is
not paired has no home to keep a copy, so there it deletes as it always did,
and its confirm says the session can't be brought back. The phone-full
offer's "Remove it" of the oldest finished session is the same let-go, with
the same ends (#2422, PF1).

HF11 (#2401; the owner, 2026-10-31: "no silent behavior … a purposeful
action by user") stops a Studio take leaving the phone the moment home holds
it, which left a take home received before it was shared to Drive with no way
to Drive from the phone. Once home holds a take, Studio's Start offers one
choice, kept on the phone and changeable: "Let takes go once home has them",
or "Keep each until Drive has it too", where each take home holds waits with
its own "Drive has it". Since
#4276 (the owner, 2026-12-23, C2920) a phone where neither was chosen follows
home's word, as every other recording does; a choice made stands, and at the
takes cap Record names the one that would free room (LG1). Home confirming that
Drive has a take lets it go too (route a on #2401, the owner's decision):
a Build Journal session puts the SHA-256 of each take it finds in Drive in
the Jobs mailbox, home matches them against the takes it holds
(paulgsc/server `studio_take_on_drive`), and the voice lane's run asks home,
by one `GET /voice-notes/on-drive` per 100 waiting takes, of their ids
(`lib/home-link/on-drive.ts`), only under "Keep each until Drive has it
too". Home never reaches Drive.

JOBMAIL (#3789; the owner, 2026-12-08: the jobs routine reads my email for me,
so that I see each job's status on the phone and never read a rejection)
adds a third party a routine reads: **Gmail**, through the mail pass's Gmail connector (`packages/job-desk/MAIL.md`, a daily routine of its own),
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
- **What it trashes:** Promotions-category mail, never a starred message,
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
  said "not this one" to on the phone (C2044). A job email stays
  only when the owner must read it to act (C2433).
  Single messages, never a thread, and to Gmail's trash, which keeps them 30
  days. Nothing else is trashed, and it never replies, sends or labels.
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
page at its plain address (C2232). What the
owner did about the step (scheduled and on what day, done, or not and why)
stays in the Jobs record on home, and reaches the routine only in the
decisions file and, without the why, in home's Jobs index (C2933).

JOBMAIL-ACT (#3789; the owner, 2026-12-10: "I don't want to be at the email
until like I need to be") adds no third party. From the deck's /3 on (MAIL.md's
step-act switch), a step done by answering the email carries a ready reply in
the deck: the address the reply came from, its subject, and a short body the
pass writes (C2042), through the Jobs mailbox (Cloudflare) to home; the phone
opens it in the owner's own mail app, and nothing sends without them. The
pass's settlement of a step left past its day (`some-ui.job-step/1`, C2045)
carries only how it settled and what showed it, from closed sets. And the pass
now trashes the message of a reply the owner said "not this one" to (C2044),
reading only its labels.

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

## What leaves the device

|                                                                                        | Learning on the device            | On the account                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sessions, settings, profile                                                            | `localStorage`, never sent        | sessions go to `file_host`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Session probe (`GET /auth/session`)                                                    | never made                        | at boot, only because the account was chosen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| How this phone is running (#4345)                                                      | never sent                        | to the paired home, only when it changed: the app's build and when that was made, counts of each kind of record, and of the shop's hunches, waiting or refused, the names of the kinds it couldn't count and of what it couldn't keep, how full the phone is in tenths, which permissions are off and how many failures of each kind; names and numbers only (`lib/phone-running/model.ts`, LA8)                                                                                                                                                                                                                                                                                                    |
| Passkey ceremonies                                                                     | only when the person starts one   | the same                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Lesson, round and vocab reads                                                          | made, **without credentials**     | made, without credentials                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| This device's sessions                                                                 | stay here                         | copied only by "Copy to my account", per account, after a confirmation; the phone's finished ones, to its paired home, by the drain (LA15), and one of any status by the study list's "Let it go"; freed from the phone on home's word only by "Clear finished sessions home holds", that "Let it go" and "Remove it" when full, each reading home's copy back first (LA8)                                                                                                                                                                                                                                                                                                                          |
| `/presence/lease`                                                                      | never                             | never: retired with the web nudge (#3691, #3690)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/signals`, push subscription                                                          | never                             | never: retired with the web nudge (#3691)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Reflections                                                                            | on the device, never sent         | on a paired phone, each written one sent to home by the drain and kept there, which hands its text to the Jobs mailbox for the routine; a spoken one's audio as its voice note; the one-tap answers never sent; the phone keeps its newest 20, and past them only the written ones home does not hold (LA13, LA16)                                                                                                                                                                                                                                                                                                                                                                                  |
| Asks for the next scene (the phone's)                                                  | on the phone, never sent          | on a paired phone, each ask sent to home by the drain and kept there, which hands its prompt to the Jobs mailbox for the routine; the scene notes it names go as voice notes; the phone keeps each until home holds it, and the newest after (LA18)                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Voice notes (the phone's)                                                              | on the phone, never sent          | on a paired phone, each spoken reflection, Jobs voice note an event names, game bite, Studio take, Studio idea answer's take (a new idea's once it is sent, ST26), scene note, soundbite, grammar-lens take and LeetType take copied and sent to the paired home while the app is open, the copy kept until home holds it (LA13, LA15); one let go on the phone marked set aside on home once home holds it (MIC2); home's words for an idea answer's take read back while the idea screen shows it (LA8); one home marks deletable deleted for good only by My data's "Delete for good", the phone letting go of its copy on home's receipt, or on home refusing it as deleted for good (MD3, LA8) |
| Soundbites' records, LeetType's answer notes and the grammar-lens record (the phone's) | on the phone, never sent          | on a paired phone, each sent to the paired home by the drain and counted as held only when home names or carries back its bytes, or, refusing a soundbite's record it already holds, gives it back saying all that was noted (SNH1); the phone keeps six soundbites, forty notes and a thousand lens entries, making room only with what home holds (LA15)                                                                                                                                                                                                                                                                                                                                          |
| Read aloud's word sets, paces, sentence tally and practice documents (the phone's)     | on the phone, never sent          | on a paired phone, each sent to the paired home by the drain as an entry of its Korean record, counted as held only when home carries back its bytes; nothing let go but a word set, which leaves at its cap of 50 once home holds it as it is (C2415), home's paces and tally rows read back and joined with the phone's once each time the app is in front, a clear of the tally going to home as when it was made and clearing the other phone's too, once home has kept what that phone knew of them (KPT1, C2844), and on a paired phone listing the sets home keeps that left it as "Kept on home", brought back when opened (KH3, KH4, C2505; LA15)                                          |
| Shelf                                                                                  | never                             | the account's, on the person's own taps                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| aph (the phone's)                                                                      | on the phone, never sent          | on a paired phone, on the paired home from the first run, synced while aph is open; the phone keeps only what home has not confirmed (LA15)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Jobs record (the phone's)                                                              | on the phone, never sent          | on a paired phone, a copy on the paired home, synced while the app is open; its decisions and scouts files, each naming its voice notes by id, filed with home, which hands them to the Jobs mailbox on Cloudflare; the phone keeps its whole log (LA15)                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Practice (the phone's)                                                                 | on the phone, never sent          | on a paired phone, its finished sessions and kept items sent while the app is open; none of these let go on its own (LA15)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Each session's stops, with the reason picked, and its path counts (the phone's)        | on the phone, never sent          | on a paired phone, each sent to the paired home by the drain once settled, naming its session by its start and home's ids for it, and counted as held only when home carries it back as sent; home keeps every version and hands none on; the phone keeps those of the sessions on it, the newest 50 of each of sessions that have left, and the counts of a session home gave it no id for, an older one leaving only as home, asked again, still holds it (SS3, C2927; LA15)                                                                                                                                                                                                                      |
| The routine's word sets and dramas (home's)                                            | not read                          | read with the account's session while Korean is open; in the Android app, from the paired home with the pairing's key while Korean is open, nothing of the phone's sent but which it opened, by name; home's answer held in memory only, and a scene's word sets joining the phone's 50 as the answer brings them (KH6, C2509; LA15)                                                                                                                                                                                                                                                                                                                                                                |
| LeetType's session files (home's)                                                      | not read                          | in the Android app, from the paired home with the pairing's key, listed on a tap and each one read when the person keeps it on the phone, nothing of the phone's sent but the name home listed; exercise content, kept on the phone beside those picked from storage (LA8, #1916)                                                                                                                                                                                                                                                                                                                                                                                                                   |
| LeetType session log (the phone's)                                                     | on the phone, never sent          | its finished sessions copied to the paired home by the drain, each event without a spoken answer's ticks, read back before it counts as held; the phone keeps its whole log (LA15); for home's owner alone (its only account, or the one `MAILBOX_SUBJECT` names), home passes each finished session it holds on to the Jobs mailbox on Cloudflare, for the routine to read                                                                                                                                                                                                                                                                                                                         |
| Studio's time log and answers (the phone's)                                            | on the phone, never sent          | each sitting's time log and its answer to how it went, copied to the paired home by the drain, the log read back before it counts as held; the phone keeps its whole time log, and an answer until home gives it back (SFL1; LA15)                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Studio's ideas (the phone's)                                                           | on the phone, never sent          | on a paired phone, each idea sent whole goes to the paired home by the voice lane as one bundle (its title, subject, keywords, format, when it was begun and sent, and each answer as its take's voice note by id or its typed words), once home holds those notes; the phone keeps every idea whole (LA13, LA15)                                                                                                                                                                                                                                                                                                                                                                                   |
| The asks (GitHub's public issues)                                                      | not read                          | on the home network's desktop web (Asks, account-only), read from GitHub's public list of open `ask` issues each time Asks opens, without credentials; what the owner ticks, chooses or pastes there stays in that tab, blanked of anything shaped like a key, and leaves only when they copy it (C1096)                                                                                                                                                                                                                                                                                                                                                                                            |
| Speech                                                                                 | the browser's own voice           | the browser's own voice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Reminders                                                                              | none: the phone app's own (#3691) | none: the phone app's own (#3691)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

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
request for a lesson is a request. What they do not carry is a cookie, so the
operator cannot tell a learner who chose the device from an account holder by
them. This is a statement about application payloads. It is not network
anonymity, and it says nothing about static-asset requests, the reverse proxy's
logs or any service the learner themselves invokes (binding the music overlay
to a WebSocket). The browser's own voice is the browser's: where its maker
runs a voice online, the text it reads goes to that maker.

## Invariants

Declared in the form `CLAUDE.md` asks for. Each is true of the code where it is
declared (checked by reading every call site and by the tests named).

### LA1: learner state reaches the operator's backend only through the account transport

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
  a create (`attempting` before it, `remember` after it, `answeredNo` on a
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
  arrival question, the reflections Drive folder) is gone. LA16 carries what
  still holds: what may send a reflection, what the one-tap answers and spoken
  reflections do, and the import allowlists.

### LA8: the phone reaches its home server through one module, and lets go only on a tap

- _Claim:_ in the Android app, every request to the home server goes through
  `lib/device-backend/native-http` (the one module that names
  `CapacitorHttp`), which only `lib/home-link` calls (its sockets,
  which native HTTP cannot carry, are LA21's), and, but for the drain
  of what this phone keeps (LA15: aph, the Jobs record, Practice's record,
  Rust Rounds' rounds, whose run also reads home's rounds and their runs
  back, voice notes, the notes of how the app was used (CK2, one
  `PUT /app-events/:id` each, `lib/home-link/app-events-send.ts`), through
  `lib/home-link/lanes`, whose voice run also reads,
  by one `GET /voice-notes/on-drive` per 100 waiting takes in
  `lib/home-link/on-drive.ts`, which
  Studio takes home holds it knows Drive holds too, HF11, and sends, by one
  bodiless `PUT /voice-notes/:id/set-aside` per mark due in
  `lib/home-link/set-aside.ts`, home's set-aside mark for each note let go
  on the phone that home holds or listed (VO5), MIC2, and by one `PUT /ideas/:id` per
  Studio idea sent whole that home doesn't hold as it is, in
  `lib/home-link/ideas.ts`, ST26, and by one
  `PUT /studio/videos/:video/queued/:rev` per Studio video kept for home to
  make that home doesn't hold or hasn't refused as it is, then one
  `GET /studio/videos` while any is kept, in `lib/home-link/videos.ts`,
  ST33), what tells home how this phone is running (#4345: through
  `lib/home-link/running`, by the link's own `tell`, one `PUT /phone/running` as the app
  opens or comes to the front and once the drain has been quiet ten seconds,
  only where it differs from the one home last kept, of the closed report
  `lib/phone-running/model.ts` types: the app's build and when that was
  made, counts of each kind of record, and of the shop's hunches, that wait or were refused, the names of the
  kinds it couldn't count and of what it couldn't keep, how full
  the phone is in tenths, which of the app's permissions are off and how
  many failures of each kind it met; never a record's words, title or id, a
  failure's text, the phone's model or a place) and Korean's look at the
  routine's files (`lib/home-link/routine`, one `GET /routine/files` per
  look and one `PUT /routine/opened` of names per open, started by the
  lesson's own query and the open) and at the word sets home's Korean
  record keeps (the same runtime, one `GET /korean/set` per look, KH4), and Studio's idea answers asking home
  for a take's words (`lib/idea-hearing`, through `lib/home-link/heard`'s
  `keep`: one `GET /voice-notes/:id/heard` every 5 s while the idea screen
  shows a take home is hearing, never while the page is hidden, for at most
  3 minutes from the take's keeping; once home didn't answer, none more for
  that take, nor for any for 5 minutes on that pairing; the owner's
  direction on #2428, 2026-11-01, and IH1), and Rust Rounds' week asking
  home for the words of each take sent (`routes/_dashboard/_apk/rust-rounds.tsx`
  hands `lib/home-link/heard`'s read to `@some-ui/rust-rounds`'
  `createRustWeek`: one `GET /voice-notes/:id/heard` per take sent whose
  words the phone lacks, each time the week opens on what was sent, never on
  a clock; RR13 #2688), and My data asking home what it
  keeps (`lib/my-data`, through `lib/home-link/kept-read`'s `keep`: one
  `GET /voice-notes/kept`, with `?of=` on a kind's page (and `&note=` for
  the recording another screen's "Delete…" opened it on), and on the
  overview one `GET /subjects/me/kept` of how much home keeps for good of the
  record in the same run (#2519, MD2b), each time a My
  data page opens or is dragged down, once after a delete home answered
  with a receipt while a My data page shows (`refreshShown`, MD3), sending
  nothing of the phone's but the kind (Studio's "What Studio keeps", MD4
  #2478, is My data's Studio page since C2651), and, on a page of recordings
  whose figure counts more than that answer lists, home's whole list of its
  kind or of every kind through Takes on home's read (`lib/take-library`'s
  `takesHome.takes`: one `GET /voice-notes/takes` a page of it, one after
  another, at most a thousand, each time such a page opens on what it doesn't
  hold already or is dragged down, and none once the page went; C2779); while the link is busy with another run, which sends nothing, it
  asks again a second later, at most ten times in all; #2476, whose page
  shows home's counts), its Deleted page asking home what it deleted
  for good (through `lib/home-link/deleted-read`'s `keep`: one
  `GET /voice-notes/deleted` each time the page opens or is dragged down,
  sending nothing of the phone's, asking again while the link is busy as
  the read of what home keeps does; MD3, #2477), and Studio's Ideas on home
  (`lib/idea-home`, through `lib/home-link/idea-reads`'s `keep`: one
  `GET /ideas` and one `GET /idea-lists` each time the screen opens or is
  asked again, sending nothing of the phone's, and, on a tap, one
  `PUT /ideas/:id/furnishing` of the mark, one bodiless
  `PUT /ideas/:id/set-aside` after a confirm, or one `PUT` or `DELETE` of a
  list's entry; while the link is busy with another run it asks again a
  second later, at most ten times; ST26 (c), #2453), LeetType's picker
  (`lib/leetype-files/home`, through `lib/home-link/leetype-files`'s
  `keep`: one `GET /leetype/session-files` per tap of See what home has or
  Look again, and one `GET /leetype/session-files/:name` per file the
  person keeps, one or several picked together, one after another; sending
  nothing of the phone's but the name home listed; while the link is busy
  with another run it asks again a second later, at most ten times; #1916),
  and Studio's Takes on
  home (`lib/take-library`, through `lib/home-link/takes-read`'s `keep`: one
  `GET /voice-notes/takes` each time the screen opens, Try again is
  pressed, a search is asked or Show the newest is pressed (a search left
  blank shows the newest too), and once for the newest after a take recorded
  on this phone with no scene reaches home, while no search is shown and
  once nothing plays from home, with `?q=` holding the search's words while
  a search is shown, sending nothing of the phone's but those words; while the link is busy with another run
  it asks again a second later, at most ten times, and not once a newer
  read or leaving the screen has made that one stale; and, per Play, one
  `GET /voice-notes/:id/audio` through `lib/home-link/voice-audio`'s `keep`,
  sending nothing but the take's id; ST32), its Needs your attention
  (`lib/take-reconcile`, through `lib/home-link/attention`'s `keep`: one
  `GET /voice-notes/attention` each time the page opens or Try again is
  pressed, and each time Takes' first page opens, for its way in's count, asked again while the link is busy as Takes on home's read is;
  per Play, one `GET /voice-notes/:id/audio`; and per act tapped, one
  `POST /voice-notes/:id/attention` naming the act, asked again while the
  link is busy, sending nothing of the phone's but the take's id and the
  act's name; HEARD3, #3075), the ask to hear a take again that Takes on home
  and Needs your attention both offer (`lib/hear-again`, through
  `lib/home-link/attention`'s `keep`: per tap, one
  `POST /voice-notes/:id/attention` of the act `hear-again`, asked again
  while the link is busy, sending nothing of the phone's but the take's id
  and the act's name; #3339), Studio's feed videos,
  the weekly call's and Playoff Delta's (`lib/call-videos`, through
  `lib/home-link/call-videos`' `keep`: one `GET /feeds/:feed/videos` each
  time a feed's screen opens, on a drag down, on Try again, once after a
  Save home kept, once after a Generate home took, and every
  `WHILE_UNDER_WAY_MS` while a file an episode's page shows is under way
  there and the page is shown (`components/episode-files.tsx`'s one
  static query, its interval `againWhileUnderWay`, as Studio › Renders
  reads its board); on Watch, one
  `GET /feeds/:feed/videos/:key/video` per part
  of the episode's video, each a range of at most `PART_BYTES`, into the
  phone's cache, with `?cut=portrait` or `?cut=landscape` for an episode
  home keeps in cuts (the one the phone plays for how it is held; PDG2 d2,
  #3599); when an episode's page opens, and again when the list says
  a file's step moved, one `GET /feeds/:feed/videos/:key/<file>` of each file
  beside the video (`ASKED_AS`: its chapters, `description`, SFEED4, #2763;
  its thumbnail, `thumbnail`, whole; ASSETS-R); on Save, one
  `PUT /feeds/:feed/videos/:key/link` of the
  link the owner pasted, only once it reads as a `YouTube` video; and, on
  Generate, one `POST /feeds/:feed/videos/:key/produce` of the name of the
  file to make (`{ asset }`, a file home makes alone); sending nothing of the
  phone's but that link, that name and the cut; while the link is busy with another
  run it asks again a second later, at most ten times; ST38, #2661; FEED4,
  #2647), Studio › Renders (`lib/renders`, through `lib/home-link/renders`'
  `keep`: one `GET /renders` each time Studio's index or the page opens, on a
  drag down, on Try again, and every half minute while home has something
  under way, sending nothing of the phone's; SFEED13, #2761), a template's
  preview (`lib/template-preview`, through `lib/home-link/previews`' `keep`:
  on Preview one bodiless `POST /previews/:template`; one
  `GET /previews/:template` as the page opens, on a drag down, on Try again
  and once after a press home took; on Watch one
  `GET /previews/:template/:id/video` per part, each a range of at most
  `PART_BYTES`, into the phone's cache; sending nothing of the phone's;
  SFEED12, #2757), Studio's Feedback page and an episode's page
  (`lib/episode-feedback/home-notes`, through
  `lib/home-link/episode-notes-read`'s `keep`: one `GET /feeds/:feed/notes`
  per feed as Feedback opens or an episode's video is ready to play, as the
  app comes back to the front with one open and on a drag down, sending nothing of the phone's, asking again a
  second later while the link is busy, at most ten times and not once the
  app has left the front; SFEED6, #2745, #4269), aph's screens
  (`components/aph/device-aph-lane.tsx`, through `lib/home-link/aph`'s
  `readAphOnOpen` and its `keep`, a read on its own, held while away: one
  `GET /aph` (`@some-ui/aph`'s `readFromHome`) each time aph's layout mounts
  with aph kept on home, sending nothing of the phone's, asking again a
  second later while the link is busy, at most ten times; AR1, #3285), a
  closed week's read-back (`@some-ui/rust-rounds`' week and
  `lib/interview-week`, through `lib/home-link/week-record`'s `askWeekRecord`
  and its `keep`, a read on its own: one `GET /rust-weeks/:id/record` or
  `GET /interview-weeks/:id/record` each time a closed week opens, sending
  nothing of the phone's but the week's id, never asked again in that
  opening; RR30), the sessions other phones played of LeetType and of Rust
  Rounds' cards (`lib/home-link/leetype-copy` and
  `lib/home-link/round-log-copy`, over `lib/home-link/listed-copy`, through
  `lib/home-link/logs-read`'s `keep`: one `GET /leetype/sessions` as LeetType
  opens, or `GET /rust-round-log/sessions` as Rust Rounds opens, and again
  each time the app comes back to the front while it is open, then one `GET`
  of each session listed that this phone neither holds in its own log, nor
  took in as it left that, nor has read as it is now, at most `A_READ` a read, held while home is away (AW1), sending nothing of the phone's but the id home listed; HS4, #4050;
  and one of each sitting this phone sent and still holds whose version home
  lists under another hash (`lib/home-link/sittings-offer`, LG2);
  and, as Rust Rounds opens and comes back the same way, one
  `GET /rust-round-log/played` through `lib/home-link/round-played-copy`,
  what home's sittings say was played, sending nothing of the phone's, and
  again as the app starts, as the pairing is read and as the Rust Rounds
  lane's run ends, on any screen but only in front and only while a sitting
  home holds waits for that answer to leave the phone
  (`lib/home-link/sittings-let-go`, LG2); HS8, #4277),
  the written reflections home holds from every phone
  (`lib/home-link/reflections-copy`, through `logs-read`'s `keep`: one
  `GET /routine/reflections` as the phone's study list or a session's reflect
  panel opens, and each time the app comes back to the front while it is
  open; HS5, #4050) and what a phone noted beside each soundbite
  (`lib/home-link/soundbite-notes`, the same way: one
  `GET /study-notes/soundbite` as a list of Takes that shows soundbites
  opens; HS5), each held while home is away and sending nothing of the
  phone's,
  the routine's replies to what the owner said on a Rust
  Rounds week's readings (`@some-ui/rust-rounds`' week, through
  `week-record`'s `askRustWeekReplies` and its `keep`, a read on its own: one
  `GET /rust-weeks/:id/replies` for each of the open week and the one before
  with a reflection asked about and not yet answered here, as the week
  opens, each time the app comes back to the foreground while it shows, and
  as a reading opens, one ask at a time, sending nothing of the phone's but
  the week's id, asking again a second later while the link is busy, at most
  ten times; RR40, #4156), and Studio's Finish
  (`routes/_dashboard/_apk/journal/episodes/making.tsx`, ST33), which hands the voice
  lane a video kept for home to make and hears what home answered and lists
  of it through `lib/home-link/studio-videos`, sending nothing of its own,
  and the marks asking whether home works with this build
  (`lib/home-link/serves`, through `lib/home-link/compat-read`'s `look`,
  the link's one read at home's own address, outside its API and without
  the credential, on the drain's turn of the pace and holding no activity
  of the person's: one `GET /compat?needs=` of the server version this build
  was made against when the phone is found paired (the app's start, a new
  pairing), when the app comes back to the foreground, on a pull, once more
  at the link's next change after it let that ask's turn go, and, at most
  once a minute, when a credentialed request is answered not found other
  than as home's JSON error (a route home lacks), one at a time and never on
  a timer;
  #2843), and the sign-in mark asking whether home still knows this phone
  (`lib/home-link/standing`'s watch, through the link's `check`: one
  `GET /auth/session` with the credential, on the drain's turn of the pace
  and holding no activity of the person's, once as each pairing is read
  back (the app's start; a new pairing is known already), or, if a check
  was out then, once it ends, and each time the app comes back to the
  foreground, one
  at a time, never on a timer nor on any other change of the link, and none
  while held away or home is busy, unpaired, or once home has refused the
  key; sending nothing of the phone's; SIGNIN1, #3087),
  which are the other callers of `lib/home-link`, is started by a tap in the Home server block of Settings
  (`components/settings/device-section.tsx`), or, for pairing alone, in the
  first run's welcome the foyer draws on a phone not paired
  (`components/settings/device-welcome.tsx`): the sync (published lessons
  and dramas, read with no credential), pairing (the code, and a name for
  the phone only where home takes one and only as the owner typed it, never
  filled in; `components/settings/device-pair-form.tsx`, which the
  first run's welcome, `components/settings/device-welcome.tsx`, draws too;
  SIGNIN2, #3088), unpairing,
  and the clear of finished sessions home holds (`lib/home-link/clear`,
  after one confirm that names how many and the host): each finished
  session (`mayLeavePhone`: completed, not today's) read back from home
  (`readHeld`, `confirmHeld`) and confirmed held exactly as the phone does
  (`sameRecord`), and the phone then lets go of its own copy of those alone,
  each unchanged since it was read (`letGoUnchanged`); the clear sends
  nothing. Another tap is the study list's "Let it go"
  (`components/sessions/device-let-go.tsx`, `lib/home-link/study-let-go`),
  after a confirm that says home keeps it: the one session it names, of any
  status, is copied home (`copyHome`) and read back (`readHeld`) in one run
  of the link, and the phone lets go of its own copy only if `confirmHeld`
  reports it held and it is unchanged since it was read
  (`letGoUnchanged`); otherwise it stays. The third tap is My data's
  "Delete for good" (`lib/my-data/deleting-runtime`, MD3, #2477), offered
  only on a recording home marks `deletable` whose kind this phone can let
  go of (`offersDelete`), after a sheet that says what goes and what stays
  and asks once, "Keep it" first: one run of the link's `send`
  (`lib/home-link/delete-note`) with one `DELETE /voice-notes/:id` per
  recording the sheet named, in order, and no retry but the sheet's Try
  again, a tap, for those home didn't answer; a `409` or `404` is final.
  The phone lets go of its own copy of each note home answered with a
  receipt (`letGoDeleted`), and of each the voice run's `PUT` finds home
  refusing as deleted for good (a `409` coded `deleted_for_good`: a delete
  whose answer this phone never heard; for an interview take, only once one
  `GET /voice-notes/kept` naming it doesn't list it, since home refuses alike
  one whose recording alone it let go of at its week's close, whose audio
  leaves here too, its row and words staying, IA2,
  `lib/home-link/went-at-close`), by the same `letGoDeleted` once
  Studio's store is handed in, the note held back unsent until then, and
  for the rest of the launch once its let-go fails, the voice record
  keeping it waiting so a later launch tries again (`lib/voice-home/home`'s
  `DeletedPort`), and of no other.
  Whichever way a session leaves
  the phone (either let-go, or a delete), what the phone kept about it goes
  with it: its autosave-failure note and its copy receipt's entries
  (`forgetCopies`; SL1, #2268, the owner's "clear both"). Home's copy keeps its plan,
  status and times, and its `createdAt`, which the copy sends (on create,
  and in the patch that brings a copy up to date) and `sameRecord`
  compares (paulgsc/server#630). A finished session drained while home
  dated its copy on arrival is sent once more by the drain (its held entry
  in `lib/home-link/sent` names `createdAt` too), whose patch dates home's
  copy, so the clear then finds it held. On a
  phone known to be unpaired (`pairingIn`), whose confirm (`promiseOf`)
  says it can't be brought back, it is deleted as before and nothing is
  sent. The phone-full offer's "Remove it"
  (`components/settings/device-storage.tsx`, PF1) is that same let-go
  (`useSessionLetGo`) of the one session it offers, the oldest finished one
  (`oldestRemovable`), started on its press after an offer that says what
  it promises (`LET_GO.room.question`). Nothing on home is deleted but by
  My data's "Delete for good" and, for something kept on Korean's shelf, its
  own Remove (LA19).
  Nothing but the drain, Korean's look, the idea screen's ask for a
  take's words, My data's reads, Ideas on home's reads, Takes on home's
  reads, Studio's feed videos' list, aph's read of its record as its
  screens mount (AR1), a closed week's read of its record (RR30), a Rust
  Rounds week's read of its replies (RR40), Clock's
  read of every phone's signals as a Clock screen opens, the day turns, the
  time zone changes (C2253), the app comes back to the front (TP1) or, while
  one is open, home's socket opens or says another phone wrote one (LA21), the study screens' read of every phone's
  finished sessions, a read on its own, as one opens, the app comes back
  to the front (C2840) or, while one is open, home's socket opens or says
  another phone wrote one (LA21) and the
  marks' ask whether home works
  with this build is sent when the app or Settings
  opens, on resume, on a timer or on a network change: making the runtime
  and `load` read only the phone's own record. There is no retry; a sync, a
  clear, a let-go or a drain's run ends at Stop,
  or when the app goes to the background, before its next request, and is
  over only once every request it started has settled.
  The pairing's credential is sent only to the base stored with it, over
  `https:` (`homeRequest` refuses a credentialed `http:` URL), and never on
  a sync read; no redirect is followed. Unpairing forgets it on the phone whether or
  not home could be told, and says which. The pair button names the host
  before it is pressed, and the clear names it. The credential is stored
  only by `HomeCredentialPlugin`, sealed by the Android Keystore, kept out of
  every backup and device-to-device transfer (`res/xml/backup_rules.xml`,
  `res/xml/data_extraction_rules.xml`, both named by the manifest), and
  deleted on a read, with its key, only when it cannot be read and the
  Keystore does not mark the fault as one that may pass (Android 13+).
- _Falsified by:_ a hunk that removes, narrows or widens the allowlists of
  the LA8 checks in
  `lib/serving-privacy/__tests__/egress-choke-points.test.ts` (who may name
  `CapacitorHttp`, call `native-http`, call `lib/home-link`); one that calls
  a `homeLink()` method that sends (`pair`, `unpair`, `sync`, `send`) from
  anywhere but a press handler in the Home server block or a module that
  block calls (the pairing form, which the welcome draws too), or draws the
  pairing form (`components/settings/device-pair-form.tsx`) anywhere but
  those two, or has it send a name the owner did not type there (a default,
  the device's model), My data's delete (`lib/home-link/delete-note`, below), or the study list's let-go (`letSessionGo`, run through
  `letSessionGoFor`, which only keeps the asked host beside its end) started from
  anywhere but its confirm's `onConfirm` and the phone-full offer's "Remove
  it" `onPress` (`components/settings/device-storage.tsx`), or that confirm
  or that offer no longer saying what its promise is (`LET_GO.question`,
  `LET_GO.room.question` in `lib/home-link/words.ts`), or a hunk in
  `components/sessions/device-let-go.tsx` whose `onConfirm`, or in
  `device-storage.tsx` whose `onPress`, passes a promise other than the one
  its question was given, or that has the offer remove its session by any
  route but `letSessionGo` (`useDeleteSession`, `sessionsRepository`), or
  that calls `useSessionLetGo`'s `start` (which asks nothing itself) from
  anywhere but those two, or widens the egress test's `LET_GO_CALLERS`; one that calls its `keep` from anywhere but
  `lib/home-link/lanes.ts` (LA15), `lib/home-link/routine.ts`,
  `lib/home-link/heard.ts`, `lib/home-link/voice-audio.ts` (RR6),
  `lib/home-link/kept-read.ts`, `lib/home-link/deleted-read.ts`,
  `lib/home-link/idea-reads.ts`, `lib/home-link/leetype-files.ts`,
  `lib/home-link/takes-read.ts`,
  `lib/home-link/attention.ts`,
  `lib/home-link/call-videos.ts`, `lib/home-link/renders.ts`,
  `lib/home-link/previews.ts`, `lib/home-link/episode-notes-read.ts`,
  `lib/home-link/cards-essays.ts`, `lib/home-link/clips.ts`,
  `lib/home-link/aph.ts` (AR1), `lib/home-link/week-record.ts` (RR30, RR40),
  `lib/home-link/clock-read.ts` (C2253),
  `lib/home-link/logs-read.ts` (HS4, HS5),
  `lib/home-link/sessions-read.ts` (C2840) and
  `lib/home-link/shelf-read.ts` (C2842);
  one that has `shelf-read.ts` send anything but one `GET` of `/shelf/topik`
  or of `/shelf/topik/:key` per ask, lets anything but
  `lib/shelf-home/index.ts` call it, or has that ask but as a screen showing
  the shelf opens, as the app comes back to the front, or, for a kept body,
  after that read, once for each the phone doesn't cache, or on the tap that
  plays it;
  one that has `logs-read.ts` send anything but one `GET` of
  `/leetype/sessions`, `/leetype/sessions/:session/events`,
  `/rust-round-log/sessions`, `/rust-round-log/sessions/:id`,
  `/rust-round-log/played`, `/routine/reflections` or
  `/study-notes/soundbite` per ask, naming only a session home listed, lets
  anything but `lib/home-link/leetype-copy.ts`,
  `lib/home-link/round-log-copy.ts`, `lib/home-link/round-played-copy.ts`,
  `lib/home-link/reflections-copy.ts` and `lib/home-link/soundbite-notes.ts`
  call it, has the reflections asked for but through
  `useReflectionsFromHome` in the study list and the reflect panel, or the
  notes but as Takes lists soundbites (HS5), or has any of the first three
  ask but as LeetType opens on the phone
  (`@some-ui/leetype`'s `components/leetype`) or Rust Rounds does
  (`_apk/rust-rounds.tsx`), or as the app comes back to the front while it is
  open (HS4, HS8), but for `/rust-round-log/played`, which
  `lib/home-link/sittings-let-go` may have asked in front as the app starts,
  as the pairing is read or as the lane's run ends, while a sitting home holds
  waits for it (LG2);
  one that has `sessions-read.ts` send anything but one `GET /sessions` per
  ask, lets anything but `lib/study-sessions/home.ts` call it, or has
  `refreshHomeSessions` ask but as a study screen opens
  (`lib/study-sessions/device-hooks`'s `useHomeRead`, which only
  `useStudySessions` and `useHomeStudySession` call), the app comes back to
  the front (TWP1) or, while one is open, home's socket opens or says another
  phone wrote one (LA21);
  one that has `clock-read.ts` send anything but one `GET` of
  `/clock/records?from=&until=` per ask, naming only the days asked about,
  lets anything but `lib/clock/home-records.ts` call it, or has
  `refreshHomeRecords` ask but as a Clock screen opens
  (`components/clock/use-known.ts`), the day turns, the time zone changes,
  the app comes back to the front (TP1) or, while one is open, home's socket
  opens or says another phone wrote one (LA21);
  one that has the `read` `aph.ts` hands its
  `keep` send anything but one `GET /aph`, or lets anything but
  `components/aph/device-aph-lane.tsx` call `readAphOnOpen`; one that has
  `week-record.ts` send anything but one `GET` of `weekRecordPath(of, week)`
  or, in `askRustWeekReplies`, one of `weekRepliesPath(week)` per ask (asked
  again but while the link is busy, or more than ten times in all),
  or lets anything but the routes `_apk/rust-rounds.tsx` and
  `_apk/jobs/interview.tsx` call `askWeekRecord`, or anything but the first
  call `askRustWeekReplies`, or has `createRustWeek`, or a
  screen calling its `replies.look`, ask for a week's replies but at the
  moments above, with a second ask out, for any week but the open one and
  the one before, or for one none of whose reflections waits on an answer
  (RR40); one
  that calls the link's `look` from anywhere but `lib/home-link/compat-read.ts`,
  has `compat-read.ts` send anything but one `GET` of `compatPath(needs)`,
  lets anything but `lib/home-link/lanes.ts` call it, or has
  `lib/home-link/serves` ask but at the moments above, with a second ask
  out, or on a not-found sooner than `MISSING_GAP` after the last; one
  that calls the link's `check` from anywhere but
  `lib/home-link/standing.ts`, has `check` send anything but one
  `GET /auth/session` or send while held away, home is busy, unpaired or
  once home has refused the key, or take the person's turn of the pace or
  hold an activity, lets anything but `components/device-sign-in-mark.tsx`
  run that watch, mounts its `SignInWatch` anywhere but once in
  `routes/_dashboard.tsx`, or has the watch ask but at the moments above or
  with a second ask out (SIGNIN1); one
  that has `renders.ts` send anything but one `GET /renders`, `previews.ts`
  anything but the three asks above, or `episode-notes-read.ts` anything but
  one `GET /feeds/:feed/notes`, or lets anything but `lib/renders`,
  `lib/template-preview` and `lib/episode-feedback/home-notes.ts` call them,
  each its own; one that has `call-videos.ts` send anything
  but one `GET` of `episodesPath(feed)` per list, one ranged `GET` of
  `assetPath(feed, key, "video")` per part, one `GET` of each file beside the
  video by `ASKED_AS` per read, one `PUT` of `linkPath(feed, key)` per
  Save and one `POST` of `producePath(feed, key)` with `{ asset }` alone per
  Generate, lets
  anything but `lib/call-videos` call it, or has `lib/call-videos` read the
  list but on the screen opening, a drag down, Try again, once after a
  Save home kept, once after a Generate home took or every
  `WHILE_UNDER_WAY_MS` while a file its episode's page shows is under way
  and the page is shown (or has `components/episode-files.tsx`'s query read
  but on that interval: not `staleTime: "static"`, an `enabled`, a
  `refetchOn*` or another `refetchInterval`), fetch a video but
  on Watch, read a file beside it but on its page opening or its step
  moving, send a link but on Save and once it reads as a `YouTube`
  video (`youtubeLink` (`@some-ui/core-utils`)), or ask for a file but on
  Generate; one that
  has `takes-read.ts` send anything but one `GET` of `takesPath(q)` per ask,
  lets anything but `lib/take-library` call it, lets anything but the voice
  lane (`voice-held.ts`), My data (`lib/my-data`, MD8), `lib/take-library`,
  `lib/take-reconcile` (HEARD3), the Rust Rounds route (an opening's
  take on Play, #3269) and the study-context export (`lib/agent-export`, on
  its Share, one `GET` for each recording this phone has no audio of as it is read, none after
  two in a row home didn't answer for; #4276, SHL1) read `lib/home-link/voice-audio.ts`, or has `@some-ui/soundbites`' `stepLibrary`
  read but on the screen opening, Try again, a search (a blank one reads the
  newest), Show the newest, or once for the newest after one of the phone's
  takes reaches home (`arrived`) while no search is shown, or ask for audio
  but on a Play, or `lib/take-library` ask again but while the link is busy
  and the read is still wanted, more than ten times in all,
  or has anything but the Takes screens and My data's `askEvery`
  (`lib/my-data/index.ts`) read through its `takesHome.takes`, or `askEvery`
  read but where `lib/my-data/state.ts`'s `wantsEvery` says the page still
  needs it, past a thousand pages, or once the page went; one that has
  `attention.ts` send anything but one `GET` of `ATTENTION_PATH` per read
  and one `POST` of `actPath(id)` per act or ask to hear again, lets anything
  but `lib/take-reconcile` and `lib/hear-again` call it, or has
  `@some-ui/soundbites`' `stepReconcile` read but on the page or Takes'
  first page opening or Try again, or send an act
  but on a tap, one at a time (HEARD3), or its hear-again slice
  (`lib/hear-again`) ask but on a tap, one at a time (#3339); one that has `idea-reads.ts` send anything
  but the one request `ideasPath` names per ask, lets anything but
  `lib/idea-home` call it, or has `@some-ui/soundbites`' `stepOnHome` read
  but on the screen opening or Try again, or write but on a tap (setting an
  idea aside only after its confirm), or `lib/idea-home` ask again but while
  the link is busy, more than ten times in all; one that has
  `leetype-files.ts` send anything but one `GET` of the list or of
  `sessionFilePath(name)` per ask, lets anything but
  `lib/leetype-files/home` call it, or has `@some-ui/leetype`'s
  `SessionFilePickRuntime` call its home's `list` but in `look`, its `read`
  but for a file the person asked to keep (`keepFromHome`,
  `keepManyFromHome`), or has its card (`components/session-file-picker`)
  call `look`, `keepFromHome` or `keepManyFromHome` but on a press; one that has
  `kept-read.ts` send anything but one `GET` of `keptPath(of, note)` per ask and,
  on the overview alone, one `GET /subjects/me/kept`, lets
  anything but `lib/my-data` read it (the voice lane names `keptPath` for two
  requests of its own: of an interview take home refuses, IA2, and of a note it
  has no audio of here, before it is said to be gone, VO5), or has `lib/my-data` ask it but when a
  My data page opens or is dragged down, or after a delete's receipt but through `refreshShown`
  (`lib/my-data/runtime.ts`), or has `refreshShown` ask while no page reads
  the snapshot, or ask again but while the link is
  busy, more than ten times in all; the same of `deleted-read.ts` with
  `DELETED_PATH` and My data's Deleted page; one that has `delete-note.ts`
  send anything but one `DELETE` of `deletePath(id)` per note it was given,
  in order, or lets anything but `lib/my-data` call it, or has `lib/my-data`
  call it but from the delete runtime's run after `stepDeleting` accepted a
  `confirmed` (the sheet's "Delete for good" or Try again), or retry on its
  own, or offer "Delete…" on a recording `offersDelete` refuses (home did
  not mark it `deletable`, or this phone can't let go of that kind), or
  has `letGoDeleted` (`lib/home-link/voice-let-go`) called for a note home
  did not answer with a receipt or refuse as `deleted_for_good`, or by the
  voice run before Studio's store is handed in; one that removes or narrows
  `exchangeVoice`'s `deleted_for_good` branch (`lib/voice-home/home`),
  sends a note `DeletedPort` holds back (until Studio's store is handed in,
  or for the launch once its let-go failed) again within that launch, keeps
  what it holds back past the launch, or has `letGoDeleted` retire the
  voice record's copy before every store has let go; one that has `heard.ts` send anything but one
  `GET` of `heardPath(id)` per ask, lets anything but `lib/idea-hearing`
  and the Rust Rounds route read it, has `createRustWeek` ask for a take
  more than once per opening, for one it holds words of, or on a clock, or has `@some-ui/soundbites`' `stepHearing` ask while the page is
  hidden, more often than `pollMs`, with a second ask out, or past
  `deadlineMs` (`HEARING_TIMING`, 5 s and 3 minutes), or widens either; one that
  has `lib/home-link/on-drive.ts` send anything but its `GET`s, one per 100
  waiting takes, or lets
  anything but the voice run (`voice-run.ts`'s `sendVoice`) read it; one
  that has `lib/home-link/set-aside.ts` send anything but one `PUT` of
  `setAsidePath(mark)` per mark `due`, with no body, or lets anything but
  the voice run call it; one that has `routes/_dashboard/_apk/journal/episodes/making.tsx`
  or `lib/home-link/studio-videos.ts` call anything in `lib/home-link` but
  what Finish reads (`studioVideos`, and, in `studio-videos.ts`,
  `pairing` and `./videos`' `videoAnswers`, `videoHanded`,
  `videosListed` and `videosMoved`), or has `studioVideos` call a
  `homeLink()` method that sends, `sendVideos` or `phoneVideos`; one that
  sends from `createHomeLink` or `load`, or, outside LA15's watch,
  Korean's look, the idea screen's ask for a take's words, My data's
  reads, Ideas on home's reads, Takes on home's reads, Studio's feed videos'
  list, the logs' copies' reads (HS4), the reflections' and the soundbites' notes' (HS5) and a Rust Rounds week's replies, from a `useEffect`, a timer, a `visibilitychange` or
  `online` listener; one that retries a failed home request, or queues one
  for later, outside LA15; one that lets the clear start without its
  confirm, or drops the count or the host from that confirm; one that has
  the clear send anything (`readHeld` with a method other than `GET`, or
  `clearHeld` calling the drain or a copy); one that lets the clear remove
  a phone session that `confirmHeld` did not report held, that
  `mayLeavePhone` refuses, or that changed since it was read
  (`letGoUnchanged`); one that widens `mayLeavePhone` (in
  `lib/device-backend/handlers/sessions`) to pass a session that is not
  completed or that was started or finished today, or that deletes,
  renames or moves it, or replaces a call to it with a condition of its
  own, without the same test at every site that picks on its own what may
  leave (the study list's let-go picks none: it asks about the one session
  the person named); one that lets that let-go remove a session
  `confirmHeld` did not report held, or any session but the one named, or
  send anything but `copyHome`'s and `readHeld`'s requests, or call
  `ports.remove` (the plain delete) unless its confirm promised no copy
  (`promiseOf`) and `pairingIn` reads the phone as unpaired; one that
  widens `promiseOf` to promise no copy while the pairing is anything but
  unpaired; one that deletes or weakens `removeUnchanged`'s `updated_at`
  match (in the same file), or lets `letGoUnchanged` (`lib/home-link/let-go`)
  delete by any other route, or be called but by the clear and the study
  list's let-go; one that makes `confirmHeld` write, or compare less than
  everything a copy carries (`sameRecord`); one that passes `copySessionsTo`
  anything but session records (a reflection, a stop or a soundbite: LA16),
  or lets `homeTransport` send a method other than `GET`, `POST` or
  `PATCH`, or hand a `401` to `requestJSON` (the app's own sign-out); one
  that lets the runtime's `work` end before every request it started has
  settled (`inFlight`, `track`), so a second tap could race a request still
  on its way; one that deletes or weakens the `onHidden` subscription in
  the runtime's `work`, the `stopPressed` it dispatches, the `stopped()`
  check in the `get` or `send` it hands out, or `onHidden`'s stop of a sync
  that starts already hidden (`lib/home-link/visibility.ts`); one that
  passes `token` on a sync's `get`, or with a URL not built from the stored
  pairing's `base` (or, in `pair`, the address being paired); one that
  removes `homeRequest`'s `https:` check or its `disableRedirects`; one
  that lets `unpair` keep the credential when the request fails, or report
  the phone unpaired when forgetting it failed; one that removes the host
  from the pair button or the paired line; one that writes the pairing
  record anywhere but `HomeCredentialPlugin`, or stores it there
  unencrypted; one that makes `HomeCredentialPlugin` delete the record or
  its key (`forgetKey`) anywhere but `read`'s `Lost` branch and `write`'s
  retry after a failure `mayPass` refuses; one that adds a `Lost` throw in
  `decrypt`, or widens a catch that becomes one, without consulting
  `mayPass`, removes a `mayPass` check `decrypt` makes, moves loading the
  Keystore inside such a catch, narrows `mayPass`, or makes `storedKey`
  throw `UnrecoverableKeyException` for anything but an entry that is not
  a secret key; or one that removes or narrows an `<exclude>` in either
  backup rule file, removes `android:fullBackupContent` or
  `android:dataExtractionRules` from the manifest, or renames
  `HomeCredentialPlugin.PREFS` without them.
- _Scope:_ `apps/www/src` (the phone build), `apps/mobile/android`,
  `packages/ui/leetype/src/components/leetype/index.tsx` (when LeetType asks
  for the sessions other phones played), and
  `packages/ui/soundbites/src/lib/idea/hearing.ts` (when the idea screen asks)
  and `packages/ui/soundbites/src/lib/idea/on-home.ts` (when Ideas on home
  reads and writes), `packages/ui/soundbites/src/lib/library/model.ts`
  (when Takes on home reads and plays),
  `packages/ui/rust-rounds/src/lib/week-play/runtime.ts`,
  `packages/ui/rust-rounds/src/lib/replies/index.ts` and
  `packages/ui/rust-rounds/src/components/rust-week/reading-page.tsx` (when a
  Rust Rounds week asks for its replies), and
  `packages/ui/leetype/src/lib/leetype/session-file-pick/index.ts` and
  `packages/ui/leetype/src/components/session-file-picker` (when LeetType's
  picker lists and keeps home's files).
- _Why not enforced:_ who may reach home is, by test (`egress-choke-points`:
  `CapacitorHttp` named only in `native-http`, whose index only
  `lib/home-link/index.ts` imports as a value (its `no-answer` sibling holds
  an error class and no request), and `lib/home-link` imported only by the
  Home server block, the study list's let-go, the phone-full offer, Settings' readout of what is
  kept on home, the drain and the marks of the records it sends, what hands
  aph's lane to them, the routine's readout and port, and the idea screen's
  listener (`lib/idea-hearing`), and Ideas on home (`lib/idea-home`, whose
  requests are the four `idea-reads.ts` sends, and only it calls that
  module; `lib/idea/__tests__/on-home.test.ts` holds that a read answers
  only the one asked last, one write goes at a time and setting an idea
  aside asks first), and LeetType's picker (`lib/leetype-files/home`, whose
  requests are the two `leetype-files.ts` sends, and only it calls that
  module; `@some-ui/leetype`'s `lib/leetype/session-file-pick/index.test.ts`
  holds that nothing is asked before a tap and one list is asked at a time),
  and Takes on home (`lib/take-library`, whose one
  request per read is the `GET` `takes-read.ts` sends, and only it calls
  that module, and it, the voice run, My data, Needs your attention, the
  study-context export and the Rust Rounds route alone read `voice-audio.ts`;
  `lib/library/__tests__/model.test.ts` holds that a read answers only the
  one asked last, a search home would refuse is never asked, and audio is
  asked only on a Play, one at a time), and Studio's feed videos (`lib/call-videos`,
  whose requests are the three `call-videos.ts` sends, and only it calls
  that module; `lib/call-videos/__tests__` holds that a video is fetched a
  part at a time only on Watch, a link home would refuse is never sent, and
  each answer reads as the screen shows it); the routine's read sends one
  `GET /routine/files` or `GET /korean/set` and one `PUT /routine/opened`
  and nothing else, and
  the read of a take's words one `GET /voice-notes/:id/heard` and nothing
  else; and `confirmHeld` is called only in `lib/home-link/sessions.ts`).
  That the read of a take's words asks only while the idea screen shows it
  being heard, every `pollMs` and until `deadlineMs` or home's first
  failure to answer, is by test
  (`@some-ui/soundbites`' `lib/idea/__tests__/hearing.test.ts`, "IH1"), held
  when it joined (MIC10, #2428). What a test
  cannot say is that a call site in that block is a tap: a lint rule cannot
  tell a press handler from an effect that reaches it through a helper. Held
  when declared (HF8), by reading every caller (`device-section.tsx` alone
  calls `pair`, `unpair`, `stop` and, through `lib/home-link/sync` and
  `lib/home-link/clear`, `sync` and `send`, each from a button's `onPress`
  or `onClick`; `readHeld` is called only by `clearHeld`, and sends only
  through `confirmHeld`'s `GET`s) and by `lib/home-link/__tests__/runtime.test.ts`,
  `clear.test.ts` (the clear only reads, lets go of nothing home does not
  hold, and says each end in the person's terms), `sessions.test.ts` (a
  finished session leaves the phone only once home holds it as it is, a
  moved-on one once home's copy is brought up to date; an unfinished one,
  today's, a changed one and one home could not be asked about stay) and
  `components/settings/__tests__/device-section.test.tsx` (opening Settings,
  paired or not, sends nothing and offers no choice; unpairing and the clear
  each take a second press, and the clear only reads). Held when the
  study list's let-go joined it (HF5), by reading its one caller
  (`components/sessions/device-let-go.tsx` starts `letSessionGo` only in the
  confirm's `onConfirm`, with the promise its `LET_GO.question` was given)
  and by `sessions.test.ts`'s "the study list's Let
  it go" (an unfinished session leaves once home holds it as it is, and
  nothing else goes; an unreachable, refusing or forgetting home, a busy
  link, a read-back that differs and a session changed since keep it; an
  unpaired phone deletes it as before and sends nothing; a promise of home
  is never kept by a plain delete) and
  `routes/_dashboard/sessions/__tests__/index.phone.test.tsx` (the confirm
  says home keeps it on a paired phone and that it can't be brought back on
  an unpaired one; once home holds it the row leaves and says home keeps
  it; an unreachable home leaves it here, said in the row; a failed plain
  delete is reported and retried). Held when the phone-full offer joined it
  (#2422), by reading its one call (`RemoveOffer` in
  `components/settings/device-storage.tsx` starts `letSessionGo`, through
  `useSessionLetGo`, only in "Remove it"'s `onPress`, with the promise its
  `LET_GO.room.question` was given, and imports no other delete; its
  `IntentButton`'s "Try again" re-runs the same stored promise, as
  `useAsyncIntent`'s retry replays the variables it failed with), by
  `egress-choke-points.test.ts` (only the study list,
  `components/sessions/phone-study-list.tsx`, and the offer value-import `components/sessions/device-let-go`, `LET_GO_CALLERS`) and by
  `components/settings/__tests__/device-storage.test.tsx` (PF1: on a paired
  phone the offer says home keeps it and the session leaves on home's word
  alone; an unreachable home leaves it here, said in the offer, which stays
  open; an offer shown paired keeps it when the phone is unpaired by the
  tap, and one shown while the pairing can't be read promises home and
  keeps it; an unpaired phone's offer says it can't be brought back and
  deletes it as before).
- _Tolerance:_ home refuses a `createdAt` more than five minutes past its
  own clock, so a phone whose clock runs further ahead has that copy
  refused, and the copy (the drain's, or a let-go's) ends there, leaving
  the rest of that run unsent, until home's clock comes within five
  minutes of that `createdAt`. A home that predates paulgsc/server#630 ignores
  `createdAt`, so its copies never match the phone's, and nothing is let
  go on its word until it runs that change.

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
  is LA8's.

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
or scout event that names it, a draft's never; a scene note as the drama's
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
taken (MIC10, #2428), its words then read back by the idea screen (LA8); a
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
  exchange is `sendVoice` (a copy pass, then `exchangeVoice` over the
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
  named it too (`prompted`, which only LA18's `letGoHeldPrompts` sets).
  A note is set aside only once its mark is owed in the voice-home record
  as storage keeps it: every Let go (`standing: "set-aside"`; a Redo's
  `earlier` owes none) goes through `lib/voice-marks`' `setAsideOwing`,
  which owes the mark, with the store it is kept in (`owe`, which says no
  when storage refused it and then holds it nowhere), before the store
  writes the standing, writes nothing when it can't, and takes the mark
  back when that write fails. Whether home holds the note yet, and whether
  the phone is paired, do not matter: a mark goes only once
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
  read or send, never deleted. Once a take on either desk no longer waits, the one write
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
  soundbites count as read only once the pass has read them): one whose
  note reads current, its write still pending or never landed (the app
  closed between the owe and the soundbites' write), is taken back by the
  next copy pass (`settleMarks`). A pass also forgets a mark whose note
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
  is not `prompted` (an ask home holds named it, LA18) or that home does not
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
  first in `watchVoiceNotes`; one that lets `sendVoice` hand `markSetAside`
  a mark `marksSendable` does not pass, or reads the soundbites' standing
  from a list the pass did not read; one that drops `settleMarks` from
  `copyAll`, or has it forget a mark whose copy waits or is held, or drop
  past `ASIDE_OWED_MAX` one whose note is listed or whose copy waits, or
  any but the oldest; one that
  gives a takes desk whose takes go home (`lib/lens-takes`,
  `lib/leetype-takes`, `lib/library-takes`) a `from` of null, or a store the wrong `from`; one to
  `lib/voice-home/runtime.ts` that has `owe` say yes of a mark storage did
  not keep, or keep one it refused in memory; one to
  `lib/home-link/set-aside.ts` that gives up a mark on a `404`; a hunk to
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
  the phone before the pass that owes its mark. A soundbite whose
  set-aside write lands after a pass read it as current has its mark taken
  back by that pass and owed again by the next, which reads it set aside;
  if a new soundbite makes room with it in between, home never gets its
  mark. While home runs a server without the set-aside route (before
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
  included, by `voice-aside.test.ts`, `set-aside.test.ts`
  and `lib/voice-home/__tests__/model.test.ts` and `runtime.test.ts`.

### LA14: Settings never says a voice note waits that this phone cannot send

A promise held by tests (paulgsc/some-ui#2088, `Change-Kind: defect`,
widening LA13): on the owner's phone Settings said "2 voice notes wait on this
phone" for good, with Send now changing nothing. They were Jobs notes whose
audio the Jobs runtime let go once their share arrived in Drive (`arrived()`,
`releasedVoice`), still offered by `jobsNotes`; and every copy that failed
was silent, so the run ended as if all had gone.

- _Claim:_ on a paired phone, the count Settings says waits
  (`voiceLane.useCounts`) is only notes this phone can still copy or send;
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

Everything the phone keeps for home (aph, the Jobs record, Practice's
record with its written reflections, asks for the next scene, each session's
stops and path counts (`session-notes.ts`, #4281), the shop's
hunches home didn't answer (KP4), the soundbites' records, LeetType's answer notes, the grammar-lens record and
the rest of read aloud's Korean record (KH3), voice notes, Studio's ideas
sent whole (ST26, which the voice lane carries after the notes their
answers name) and Studio's videos kept for home to
make (ST33, each as the DNA its Finish mark keeps, which the voice lane
carries after its set-aside marks, the notes their takes name gone before),
and the rounds pasted in Rust Rounds, whose run also brings
home's rounds and the runs home recorded back to the phone, RR4b, and then
the weeks home holds with theirs, which the phone only reads, RR13, and the
notes of how the app was used, CK2, `app-events.ts`) goes
through one wiring (`lib/home-link/lanes.ts`):
each declares its lane (its exchange, how its record moves, its sheet's
counts; `aph.ts`, `jobs.ts`, `practice.ts`, `voice.ts`), and every lane
shares the runtime (`kept-runtime.ts`), the watch (`kept-watch.ts`) and the
app shell's mounting of it (`components/device-home-glyph.tsx`'s
`HomeLanes`, on every screen of the Android app; aph's lane while aph's
screens hand its store in, since only they may import `@some-ui/aph`). There
is no choice: a paired phone drains, and the only taps that let anything leave
the phone on home's word are LA8's clear, the study list's "Let it
go" and the phone-full offer's "Remove it" (what goes on its own once home holds it, as
aph's changes and the written reflections past the offline set do, is each
record's own invariant: LA16 for reflections, LA18 for asks,
SS3 for a session's stops and path counts, SFL1 for how a
Studio sitting went). Korean's look at the routine's files
(`routine.ts`) is read the same way, by the lesson's own query, and so is
its look at the word sets home's Korean record keeps (`"korean-sets"`, KH4),
listed as "Kept on home" when they left this phone. Practice's lane reads one
more thing back: its first run since the app came to the front asks one
`GET /korean/pace` and one `GET /korean/tally` before it sends read aloud's
own, and joins home's with the phone's (`joinKorean`, KPT1; what is asked,
joined and sent is held by `korean-join.test.ts` and topik's
`adapter/read-aloud-home/index.test.ts`).

What each lane sends, and what the phone may let go of, is enforced by
test: who reaches the link and its `keep` lane (`egress-choke-points`), the
requests each exchange makes and that an entry leaves the phone only once
home answers with it unchanged (`packages/ui/aph/src/lib/__tests__/sync.test.ts`,
`home.test.ts`; `lib/jobs/__tests__/home.test.ts`; `lib/home-link/__tests__/drain.test.ts`,
which also holds that the drain sends only finished sessions and what
changed since home last held it, lets no session go, and stops before its next
request; `offer-again.test.ts`, which holds that a finish home lost to
another phone's goes again, once, and that one the owner deleted there since
the phone last sent it doesn't (SCF2, whose Tolerance names the phones that
can't know); `voice-send.test.ts`, which also holds that the voice run asks
home which Studio takes Drive has only under "Keep each until Drive has it
too", HF11, and lets go only what home names, and that a Studio idea sent
whole goes after the run's notes, once, counted waiting until home holds it;
`ideas.test.ts`, which holds that an idea counts held only on a `200` that
carries it back, waits while home lacks its notes or keeps no ideas, and is
not offered again while home holds or refused it as it is; `videos.test.ts`,
which holds that a video is sent as the body its mark keeps, counts held
only on a `200` that names it kept, waits while home lacks its takes or
keeps no videos, is not offered again while home holds or refused it or
once every take home lacks is one home deleted for good, and that what home
answered on an earlier launch is read back once Studio is handed in), that Practice's lane asks for a run on a
new soundbite, LeetType answer note or lens entry, or on a LeetType session
finishing, and counts each, with Studio's sittings and answers, waiting
until home holds it (#2425), and that once its run has sent them LeetType's answer
notes stop saying full with no other redraw and the soundbites' page is
handed what home holds again (`practice.test.ts`, OS1), as it is when the
voice lane comes to hold a soundbite's audio after that run
(`voice-send.test.ts`, OS1), one run at a time and home being busy said
as such (`kept.test.ts`, which also holds that a pull is answered by the
run it asked for, or by the run under way when none goes on after it), and
that the shell's drain sends nothing unpaired and sends once paired on the
moments below, a pull among them, asking each watched lane once and saying
the pull fell short when one lane's run did, while a mark sends nothing of
its own (`components/__tests__/device-home-glyph.test.tsx`), and that a
pull on a Jobs screen reads the morning's picks as the person's own read,
not by waiting on a lane's run (`lib/jobs/__tests__/pull.test.ts`, JP1). What no test
can say is when a run is asked for. Rust Rounds' lane
(`rust-rounds.ts`) is held by `packages/ui/rust-rounds/src/lib/home/index.test.ts`,
`packages/ui/rust-rounds/src/lib/weeks/index.test.ts`,
`packages/ui/rust-rounds/src/lib/kept-home/index.test.ts`,
`lib/home-link/__tests__/rust-kept.test.ts`
and `components/__tests__/device-home-glyph.test.tsx`.

- _Claim:_ `askKept` and `pullKept` (`lib/home-link/kept-watch.ts`) ask for
  a run of a lane only while the phone is paired and the document is
  visible, and only at a moment its person is using the app: from `watchKept`, which only
  `useLaneHome` starts (`watchLane`), for as long as `HomeLanes` is mounted
  (every screen
  of the Android app; aph's lane for as long as its screens hand it in), on
  the watch starting, a move of the lane's revision (its record changed on
  this phone), the app coming back to the foreground, the network coming
  back, the phone being paired, the link freeing up after another run
  turned the lane's away, or, between two lanes each still waiting on such a
  moment, as the other starts or home answers it (`lane-order.ts`: a lane
  with recordings home doesn't hold goes first, RGF1), or home's busy ending
  after home turned it away
  (AD3: the link sends nothing while home's `Retry-After` lasts, answering
  each request busy itself, so the moments that come meanwhile run the
  lane, say busy and send nothing, and its end asks once), or the link's
  hold away from home ending after a run found no answer (AW1,
  `lib/home-link/away.ts`: the link sends nothing a lane asks while the hold
  lasts, answering each request as unanswered itself; its end on its time or
  home answering asks once, while a network change or a pull lets it go and
  asks every lane itself, and Send now lets it go and asks its own); from
  `askLane`,
  which a mark's sheet and Settings' readout call only from their Send now
  button; or, for a pull (a drag down from the top
  of a page, PULL3, the owner's D1 on #2456, 2026-11-02), from `pullKept`,
  which only `homeRefresher` (`lib/home-link/pull.ts`) calls, for each lane
  `useLaneHome` watches when its turn comes, one lane at a time, and once
  more for a lane whose run the link turned away, once the link frees up
  (the moment its watch asks it again too), through the refresher that
  `useHomePull` registers on `screenRefreshers` while `HomeLanes` is
  mounted, each lane asked once, in turn. A screen never waits on a lane's
  run for what it shows of home: the Jobs refresher (`lib/jobs/pull.ts`,
  PULL2, registered while the Jobs screens or the status page show) reads
  the morning's picks and runs as the person's own read, `askJobsPicks`
  (`lib/home-link/jobs.ts`, JP1). A pull first lets the link's hold away from home go (AW1),
  keeping the stretch's tries, so pulls one after another do not start its
  backoff over (HERD1). A pull, the app coming back, the network coming back
  or a watch mounted while a lane's run is under way joins that run rather
  than asking another after it (`nudge`); only a change on this phone (an
  edit, the link freeing up, home's busy or the hold ending) asks a run after
  the one under way (HERD1, `lib/home-link/__tests__/herd.test.ts`).
  Nothing asks on a timer: home's busy and the hold away each end on one
  (the link's, `runtime.ts`), which only opens the link again to the lanes
  home turned away. A run goes
  under the pairing the phone holds when it starts (`laneExchange`),
  through the link's `drain` (what goes beside it is
  `lib/home-link/model.ts`'s), each request at its turn on the pace every
  request to home takes (`lib/home-link/pace.ts`; its rate is AD3's), and
  the link's `send` refuses a request once the phone stops or goes to the
  background. A run that ends part way (home busy, a stop, the background,
  no answer) keeps what home took: a LeetType session or Studio sitting
  resumes at the first event home has not taken (`sent.events`,
  `lib/home-link/leetype-log.ts`'s `TakenEvents`), not from its first. For aph, the first run on a paired phone moves its record to
  home (`keepOnHome`, in the lane's `exchange`), and from then on the phone
  holds the settings and what home has not confirmed. Korean's look
  (`routineReads().list()`) is called only through the port
  `useHomeRoutineFiles` (`components/player/device-routine-files.ts`)
  returns, which exists only while the phone is paired, keyed by the
  pairing; `session-viewport.tsx` hands that port to topik's `routineFiles`
  alone, in the device build alone, and topik reads it only in the handheld
  lesson's `useRoutineFiles` query (on the lesson mounting and the app
  coming back to the front, while Korean is open; never on an interval, a
  reconnect or a retry), and tells home which lessons it opened only from
  that open (`tellOpened`). Its look at the word sets home keeps
  (`routineReads("korean-sets").list()`, KH4) is held the same way, through
  `useHomeWordSets`, handed to topik's `homeSets` alone and read only in the
  handheld lesson's `useHomeSets` query; a look of it the link turns away
  for another send asks again through `askWhileBusy` (`./while-busy`), only
  while the pairing holds and the app is in front (the routine's files ask
  no more), and home's own answer, whatever it is, is never asked again.
  The lists are a closed set (`HomeListName`), so only `routine.ts` names a
  path.
- _Falsified by:_ a hunk to `lib/home-link/kept-watch.ts` that reaches
  `askKept` from anything but `watchKept`'s record subscription, its link
  subscription, its `visibilitychange` and `online` listeners and its first
  ask, has `pullKept` ask other than through `mayAsk` and the lane's `pull`,
  adds a timer, changes when a listener asks (the record subscription's
  check that the revision moved, the link subscription's test for a new
  pairing, for the link freeing up after a run it turned away, or for home's
  busy or the hold away from home ending after a run home turned away or
  that found no answer, each read from the lane's runs as they end and asked
  once), removes or
  changes anything the cleanup `watchKept` returns undoes, or removes
  `mayAsk`'s check that the phone is paired or that the document is
  visible; a hunk that calls `pullKept` from anywhere but `homeRefresher`,
  `homeRefresher` from anywhere but `lanes.ts`'s `homePullOf`, or
  registers it anywhere but `useHomePull`'s effect; a hunk that registers
  `lib/jobs/pull.ts`'s `jobsRefresher` (`registerJobsPull`) from anywhere but an effect
  in `routes/_dashboard/_apk/jobs.tsx` or
  `components/settings/status-board.tsx`; a hunk to
  `lib/home-link/pull.ts` that asks a lane other than through `pullKept`,
  asks any but the lanes `watched` names when its turn comes, asks two lanes
  at once, asks a lane again other than after a run the link turned away
  (`busy`) and the link freeing up (`free`), or more than once again, drops
  that one ask again, lets `checkAgain` start a pull while one
  is out, or lets a pull
  read as in step when a run that answered it ended in a way `resynced`
  (`kept-model.ts`) does not accept; a hunk to `lib/home-link/kept-runtime.ts` or
  `kept-model.ts` that answers a pull with a run other than the one
  `answersPull` names; a hunk to `lib/home-link/lanes.ts` that adds a
  lane's runtime to `watched` anywhere but `watchLane`, which only
  `useLaneHome`'s effect calls, leaves it there past that effect's cleanup,
  or keeps `useHomePull`'s effect from
  returning the drop `register` returns; a hunk to
  `components/device-home-glyph.tsx` that calls `useHomePull` anywhere but
  `HomeLanes`; a hunk to `lib/home-link/lanes.ts` that calls `watchKept` from
  anywhere but `watchLane`, passes it anything but `wire(lane)`'s
  `record` and `sending`, keeps that effect from returning the cleanup
  `watchKept` returns, calls `askKept` from anywhere but `askLane`, makes
  `paired` anything but the link holding a pairing, or makes the record's
  `revision` or `subscribe` anything but the lane's; a hunk to
  `lib/home-link/kept-runtime.ts` that lets `laneExchange` run a lane's
  exchange unpaired or under a pairing other than the one read when the run
  starts, or makes a run say anything but busy once home answered one of
  its requests `429` (unless it was forgotten or stopped); a hunk to
  `lib/home-link/lanes.ts` that runs a lane other than through the link's
  `drain`; a hunk to `lib/home-link/lane-order.ts` that asks a lane other than
  as another starts or home answers it, or one not waiting (`isWaiting`) or,
  asked to go first, holding no recording; a hunk to
  `lib/home-link/runtime.ts` or `model.ts` that sends a
  request other than at its turn on the link's pace (`ask`, `personal`),
  takes a turn for one it answers busy itself, starts a drain run beside
  another or beside a send, an Unpair or a pairing again over one home
  forgot (SIGNIN3), or lets any of those send before the drain run it
  stopped has ended; a hunk to
  `lib/home-link/leetype-log.ts`'s `sendLogs` that sends an event `taken`
  says home took, or forgets a log's events other than once it is read
  back; a hunk to
  `components/device-home-glyph.tsx` that calls `askLane` other than from a
  button's `onClick`, mounts a watch (`useLaneHome`, `useVoiceHome`)
  anywhere but `HomeLanes`, drops a lane from `HomeLanes`, or shows a lane
  under another wing's mark; a hunk to
  `components/settings/device-kept-on-home.tsx` that calls `askLane` other
  than from its Send now `onClick`, or calls `askKept`, `useLaneHome` or
  `watchKept`; a hunk that mounts `HomeLanes` anywhere but
  `routes/_dashboard.tsx` in the device build, `DeviceHomeGlyph` anywhere
  but its header, or `DeviceAphLane` anywhere but
  `routes/_dashboard/_apk/aph.tsx`; a hunk to `lib/home-link/aph.ts` that
  makes the lane's `exchange` do more than make the switch and run aph's
  exchange, or its `revision` anything but the store's `edits` while on
  home and -1 on the phone; a hunk to `lib/home-link/jobs.ts` that makes
  the lane's `revision` anything but twice the log's length, plus one while
  `noticeFiling` owes home a request, with how often what home refused went
  again (RFA1), each interview week's send still to go, as it is, each week
  with a take still to go and no page of it up (IW20, #3305), and each decisions or
  scouts file owed that home hasn't refused, by what it says and never by its
  name, which moves with the clock (#4386), its `subscribe` follow anything
  but the Jobs log, home's version (RFA1) and the interview week's takes, or
  its `exchange` anything but `exchangeJobsLane` (what an interview week still
  has waiting let go, `exchangeJobs` over the runtime's `keeping`, then
  the interview week's), or its `askJobsPicks`
  anything but `readDigests` over that `keeping` through the link's `keep`;
  a hunk that makes `lib/jobs/pull.ts`'s refresher wait on a lane's run or
  read home other than through `askJobsPicks`; a hunk to `lib/jobs` that
  reads home's digests anywhere but in `exchangeJobs` and `readDigests`
  (which `askJobsPicks` calls), files a decisions or scouts file or the
  notice token anywhere but in `exchangeJobs`, or that deletes, renames or moves
  `readDigests`, `fileOutgoing` or `fileNotice` (`lib/jobs/home.ts`) so
  `exchangeJobs` no longer makes it in every run that gets that far; a hunk
  to `lib/home-link/practice.ts` that makes the lane's `revision` or
  `subscribe` follow anything but the sessions cache, `onKept`, what was
  removed from the shelf by hand (`onShelfRemoval`, HS3), what home refused of
  the shelf going again (`shelfAgain`, RFA1), the shop's hunches
  (`hunchOutbox`, told by `homeVersion` and
  `onHomeVersion` which version of home runs, RFA1),
  the reflections store (HF3), the asks store (`lib/scene-ask`, HF4),
  LeetType's answer notes (`leetypeNotesMoved`, HF5) and the soundbites,
  lens record, LeetType's finished sessions, Studio's writes and read
  aloud's kept writes (`koreanWrites`, KH3) as
  `lib/home-link/practice-reads.ts` last read them (HF5, #2425), or that
  drops one of those from it, drops from its waiting count any of the
  sessions, written reflections, asks, notes, lens entries, finished
  LeetType sessions or Studio sittings and answers home lacks, the hunches
  still to send or the shelf's removals home hasn't answered for (Studio's
  time log read as it is when counted, #2425), or makes its `exchange` anything but
  `drainHome` over the phone's own ports (`./going`, the shelf's
  `sendRemovals`, `hunchOutbox`'s `going` and `answered` (KP4), and `./voice-held`'s `holdNotes`, which only hands the
  soundbites and LeetType's answer notes how to read what home holds of them,
  OS1, then `./voice-let-go`'s `letGoHeld`, LG1) under the run's `pairing`; a
  hunk to `lib/home-link/practice-reads.ts` that reads a
  store other than on its watch starting, the soundbites' hand-in or
  change (their store's `subscribe`), Studio's hand-in or a write to its
  projects (their store's `subscribe`), or, once the phone is paired, a write
  to the lens record (topik's `onLensRecordWritten`) or to read aloud's
  stores (topik's `onReadAloudWritten`), or an event LeetType's
  log keeps (`onSessionLogged`) that starts or ends a session or belongs to
  one already finished, or that keeps a list of the soundbites or of
  Studio's answers that started before a newer one; a hunk to
  `@some-ui/leetype`'s `session-log` that keeps an event without telling
  `onSessionLogged`'s listeners, or tells them of one it refused, or to its
  `home.ts` that lets an event other than a start or an end finish a
  session, or one already finished take in no later event, without
  `practice-reads.ts`'s `finishes` following it; a hunk to topik's
  `adapter/lens-record-store` that keeps an entry without telling
  `onLensRecordWritten`'s listeners, or to its `adapter/read-aloud-store`
  that keeps a write without telling `onReadAloudWritten`'s listeners; a
  hunk to `lib/home-link/practice.ts` that drops `koreanWrites` from the
  lane's `revision`; or to `lib/leetype-takes` that keeps
  or lets go of a note without moving `leetypeNotesMoved`; a hunk to `lib/home-link/drain.ts` that takes home's copy in
  but read aloud's paces and tally rows (`joinKorean`, KPT1),
  lets a phone session go, lets anything else go but through its ports
  `letGoHeld` (the written reflections, LA16), `letGoHeldPrompts` (LA18),
  `letGoHeldSessionNotes` (what is noted around a session, SS3),
  `sendStudio` (a sitting's answer home gave back, SFL1),
  `hunchesAnswered` (a hunch home answered, KP4), `sendRemovals` (a removal
  home answered, HS3) and `holdNotes` (which ends in `./voice-let-go`'s own
  `letGoHeld`, LG1), or confirms what home holds
  (`confirmHeld`), or sends other than through `sendRemovals` (HS3),
  `copyHome`, `withoutReplacing` (one `GET` of home's shelf, HS3), `sendKept`, `sendLog`, `sendStudio`, `sendReflections` (LA16),
  `sendPrompts` (LA18), `sendSessionNotes` (SS3), `sendHunches`, `sendNotes`,
  `sendLens`, `joinKorean` (KPT1) and `sendKorean`; a hunk to `lib/home-link/ideas.ts` that sends
  anything but one `PUT /ideas/:id` of each bundle `ideasToSend` names,
  counts an idea held on any answer but a `200` that `carriesBack` accepts,
  remembers an answer anywhere but `sent.ideas` under the run's pairing, or
  lets anything on the phone go; a hunk to `lib/home-link/voice-run.ts`
  that has `sendVoice` send the ideas before `exchangeVoice` ended, or
  drops them from its run; a hunk to `lib/home-link/voice.ts` that drops
  the ideas waiting from the lane's `revision` or its waiting count, or
  `ideasMoved` from its `subscribe`; a hunk to `lib/idea-keeping` that has
  `sendingStore` keep anything its store would not, or keep a change
  without `ideaMoved`, or a hunk to `routes/_dashboard/_apk/journal/idea.tsx`
  that hands the new idea's screen an ideas store other than
  `sendingStore`'s; a hunk to `lib/home-link/keyed-send.ts` that has
  `sendKeyed` send anything but one `PUT` of each item's `path` and `body`,
  in `eachInTurn`'s order, call `answered` with `held` on any answer but a `200` its
  `kept` accepts, or go on past a `401`; a hunk to `lib/home-link/videos.ts`
  that sends anything but one `PUT /studio/videos/:video/queued/:rev` of
  each video `videosToSend` names, with the body its mark keeps
  (`VideoForHome`'s `body`), then, while any is known and the run goes on,
  one `GET /studio/videos`, counts a video held on any answer but a `200`
  that `kept` accepts, remembers an answer anywhere but `sent.videos` under
  the run's pairing, reads Studio's projects other than on their hand-in
  (`onStudioKept`), a write to them (their store's `subscribe`) and a run's
  `going`, or lets anything on the phone go; a hunk to
  `lib/home-link/voice-run.ts` that has `sendVoice` send the videos before
  `markSetAside` ended, or drops them from its run; a hunk to
  `lib/home-link/voice.ts` that drops the videos waiting (`videosNow`) from
  the lane's `revision` or its waiting count, or `videosMoved` from its
  `subscribe`; a hunk to `lib/home-link/voice-held.ts` that
  makes `holdNotes` do anything but hand LeetType's answer notes
  (`leetypeNotesAtHome`) and the soundbites (their `atHome`) how to
  read what home holds of them; a hunk to `lib/home-link/leetype-log.ts` that
  lets `sendEach` count an item held on any answer but a `200` or `201` its
  `heldAs` accepts, or a `409` its `heldAlready` does; a hunk that gives any
  `EachSent` but `lib/home-link/notes.ts`'s or
  `lib/home-link/rust-kept.ts`'s a `heldAlready`, or has the first hold
  anything but a soundbite's record, or the second anything but a card-log
  sitting home reads back going on from the one sent; a hunk to `lib/home-link/rust-rounds.ts` that makes the
  lane's `revision` anything but a fingerprint of `roundsTaken` of what plays
  (the rounds taken on this phone, never one taken from home), of what
  `keptGoing` names as it is now, of the tracker's spans (`spansRevision`),
  of how often one home lost was offered again (`offersMade`) and of which
  sittings may leave (`sittingsLeaving`), its `subscribe` anything but the
  store's, home saying it serves this build, what is kept to go at once
  (`onKeptAtOnce`), those sittings' watch and a refused span going again, or
  its `exchange` anything but `exchangeRustRoundsLane` and, after it unless
  home stopped answering (STEP1), `leaveSittings`; a hunk to
  `lib/home-link/sittings-let-go.ts` that has `leaveSittings` send anything
  but one `PUT` and one `GET` back of each of at most `ASKED_A_RUN` sittings
  that may leave (`askSitting`, LG2); a hunk to
  `lib/home-link/rust-kept.ts` that has `exchangeRustRoundsLane` do anything
  but `exchangeRustRounds` over `phoneRounds()` and `phoneWeeks()` (the
  rounds' exchange, then the weeks'), then `sendRustKept`, then
  `sendRustSpans`, each however the one before it failed (STEP1), or
  has `sendRustKept` send anything but, for each
  open week's send `keptGoing` names, held or not, `week-sends`' one
  `GET` of the week's record and at most `OFFERS_PER_RUN` `PUT`s after it,
  this phone's send, joined or not (WJ1, #4049, #4226),
  and one `PUT` (and, for a card-log sitting, one `GET` back) of each other
  item `keptGoing`
  names that the run's pairing's `sent` does not hold as it is now, count
  one held but on home's answer carrying it as sent (a sitting, its read
  back, as sent or going on from it; a week, its record holding all the send says), remember an answer anywhere but `sent.rustWeeks`,
  `sent.rustPastes`, `sent.roundLog` or `sent.prompts` under the run's
  pairing, or let anything on the phone go; a hunk that has this lane let go
  of anything but a sitting of the cards' log, or of one other than as LG2
  says (`lib/home-link/sittings-let-go`); a hunk to
  `lib/home-link/week-sends.ts` that makes `sendWeeks` ask home anything else,
  `PUT` a week whose record it hasn't read in the same turn, or do anything to
  the phone's sends but add the one that stands on home after its last; a hunk to
  `@some-ui/rust-rounds`'s `lib/kept-home` that names an item other than a
  week sent, a paste kept, a sitting of the log or an ask of its routine as
  kept, or with another body; a hunk to `@some-ui/rust-rounds`'s `lib/weeks` that
  sends anything but one `GET /rust-weeks` and at most
  `WEEK_READS_PER_EXCHANGE` `GET`s of a week `weeksToRead` names, writes a
  week other than through its store's `hold`, or rewrites a week the phone
  holds; a hunk to `@some-ui/rust-rounds`'s `lib/home` that sends
  anything but one `PUT` of a round `roundsToSend` names, one
  `GET /rust-rounds` and at most `READS_PER_EXCHANGE` `GET`s of a round
  `roundsToRead` names, or that writes what plays other than through its
  port's `hold`; a hunk to its `lib/play/store.ts` whose `hold` writes what
  plays other than merged into what is stored (`mergeHeld`), or to
  `lib/play/held.ts` whose `mergeHeld` drops a round, a run, a version of
  the tutor notes or a round home holds that is stored; a hunk to `lib/home-link/notes.ts` that counts a note held
  without home's `200` naming the SHA-256 of the bytes sent, but for a
  soundbite's record home refused with `409`, whose own copy, read back by one
  `GET /study-notes/soundbite` a run, is the same in every field but the marks
  this phone puts on it (`IS_MARK`, SNH1), or that calls what was noted as it
  was said a mark there; or to
  `lib/home-link/lens-record.ts` that counts an entry held without home's
  `200` carrying it back as sent, or makes `lensEntriesAtHome` (the reading
  of what home holds that `components/player/device-routine-files` hands
  topik) other than `sent.lens`
  matching the entry as it is now; a hunk to
  `lib/home-link/model.ts` or `runtime.ts` that lets `pair` keep an earlier
  pairing's `id`, or lets `load` report an `id` other than the one stored
  with the key; a hunk to `lib/home-link/sent.ts` that lets
  `sessionsToSend` pass a session that is not completed, or `readSent`
  return one pairing's record for another; a hunk that calls
  `routineReads()`'s `list` anywhere but the ports in
  `device-routine-files.ts`, or its `tellOpened` anywhere but the routine
  port's `opened`; a hunk to `device-routine-files.ts` that returns a port
  while the phone is not paired, or keys it on anything but the pairing; a
  hunk to `session-viewport.tsx` that reaches `useHomeRoutineFiles` or
  `useHomeWordSets` other than through `useRoutineFromHome`'s or
  `useWordSetsFromHome`'s `VITE_DEVICE_BACKEND` branch, or hands their
  ports anywhere but topik's `routineFiles` and `homeSets`; a hunk to
  `routine.ts` that asks a list again on anything but the link's turning it
  away, other than through `askWhileBusy`, with the app in the background
  or once the pairing changed, or has the routine's files ask while busy,
  or that exports a list's path (`HomeList`, `LISTS`) or takes a path from
  outside the module; a hunk to
  `routine.ts` that
  lets `list` start a read without `mayRead`'s checks or while one under
  the same pairing is on its way, lets it reject, asks home again after its answer,
  starts a look from a timer or from the `onLink` listener (which only settles),
  sends anything but one `GET` of a list's `path` (`/routine/files`,
  `/korean/set`) and, from `tellOpened` alone,
  one `PUT /routine/opened` of `{ opened }` names, lets `tellOpened` send
  unpaired, with the app in the background, or while one is on its way,
  retries one or lets it reject, keeps an answer whose pairing is not the
  phone's when it lands, removes or weakens `settle`'s clearing, or keeps
  home's files anywhere but memory; a hunk to topik's
  `adapter/server/routine-files-queries` that keys its query on anything
  but the feed's `key` (or, with none, whether there is a feed), or changes
  or removes its `enabled`, `staleTime`, `refetchOnMount`,
  `refetchOnWindowFocus`, `refetchOnReconnect` or `retry`, or adds a
  `refetchInterval`, or does any of that to `adapter/server/home-sets-queries`;
  a hunk in topik that calls the feed's or the port's
  `list` anywhere but that query's `queryFn`, or that calls
  `useRoutineFiles` or `useHomeSets` anywhere but `HandheldLesson`; or a hunk that deletes,
  renames or moves any file, function or constant this claim names without
  carrying the claim to its new place.
- _Scope:_ `apps/www/src/lib/home-link/kept-watch.ts`, `lanes.ts`,
  `kept-runtime.ts`, `kept-model.ts`, `pull.ts`, `aph.ts`, `jobs.ts`, `practice.ts`,
  `practice-reads.ts`, `voice.ts`,
  `drain.ts`, `going.ts`, `voice-held.ts`'s `holdNotes`, `leetype-log.ts`,
  `notes.ts`, `lens-record.ts`,
  `sent.ts`, `model.ts`, `runtime.ts`, `answers.ts`, `routine.ts`,
  `routine-model.ts`, `apps/www/src/components/device-home-glyph.tsx`,
  `apps/www/src/components/settings/device-kept-on-home.tsx`,
  `apps/www/src/components/aph/device-aph-lane.tsx`,
  `apps/www/src/components/player/device-routine-files.ts`,
  `apps/www/src/components/player/session-viewport.tsx`,
  `apps/www/src/routes/_dashboard.tsx`,
  `apps/www/src/routes/_dashboard/_apk/aph.tsx`,
  `apps/www/src/lib/jobs/home.ts`, `apps/www/src/lib/jobs/notice.ts`,
  `apps/www/src/lib/jobs/pull.ts`,
  `packages/ui/aph/src/lib/sync.ts`, `packages/ui/aph/src/lib/store.ts`,
  `packages/ui/topik/src/lib/topik/adapter/server/routine-files-queries/index.ts`,
  `packages/ui/topik/src/lib/topik/adapter/routine-files/index.ts`,
  `packages/ui/topik/src/lib/topik/adapter/server/home-sets-queries/index.ts`,
  `packages/ui/topik/src/lib/topik/adapter/home-sets/index.ts`,
  `packages/ui/topik/src/components/topik/handheld/handheld-lesson/index.tsx`,
  `packages/ui/topik/src/components/topik/study-session/index.tsx`,
  `packages/ui/topik/src/lib/topik/adapter/lens-record-store/index.ts`,
  `apps/www/src/lib/leetype-takes/index.ts`,
  `apps/www/src/lib/home-link/studio-log.ts`, `apps/www/src/lib/studio-keeping/index.ts`,
  `apps/www/src/lib/home-link/ideas.ts`, `apps/www/src/lib/idea-keeping/index.ts`,
  `apps/www/src/lib/home-link/keyed-send.ts`,
  `apps/www/src/lib/home-link/videos.ts`,
  `apps/www/src/lib/home-link/studio-videos.ts`,
  `apps/www/src/lib/home-link/__tests__/videos.test.ts`,
  `apps/www/src/routes/_dashboard/_apk/journal/idea.tsx`,
  `packages/ui/leetype/src/lib/leetype/session-log/index.ts`,
  `packages/ui/leetype/src/lib/leetype/session-log/home.ts`,
  `apps/www/src/lib/home-link/rust-rounds.ts`,
  `packages/ui/rust-rounds/src/lib/home/index.ts`,
  `packages/ui/rust-rounds/src/lib/weeks/index.ts`,
  `packages/ui/rust-rounds/src/lib/play/store.ts`,
  `packages/ui/rust-rounds/src/lib/play/held.ts`.
- _Why not enforced:_ whether a moment is one where the person is using the
  app is a reading of intent: a test sees a listener or a query run, not why
  it is there, and a lint rule cannot tell a press handler from an effect
  that reaches it through a helper or a port handed down a prop. Held when
  declared (HF8), by reading every call: `watchKept` only in `useLaneHome`'s
  effect; `askKept` in `watchKept`'s three listeners and its first ask, and
  in `askLane`; `askLane` only in the sheet's and Settings' Send now
  `onClick`; `useLaneHome` only in `HomeLanes`' `LaneWatch` and
  `useVoiceHome` (itself only in `HomeLanes`' `VoiceWatch`); `HomeLanes`
  only in `_dashboard.tsx` under `VITE_DEVICE_BACKEND`; `DeviceAphLane`
  only in aph's layout; `list` only in `device-routine-files.ts`'s port,
  that port only in `session-viewport.tsx`, under `VITE_DEVICE_BACKEND`, as
  topik's `routineFiles`, and topik's feed only in `KoreanStudyPage`'s
  session config, read by `useRoutineFiles` in `HandheldLesson` alone, with
  `refetchOnMount` and `refetchOnWindowFocus`, `refetchOnReconnect` and
  `retry` off, and no interval; no timer or listener in `routine.ts` but
  `onLink`, whose listeners only settle and drop what waits under another
  pairing. Amended for #2425 by reading `practice-reads.ts`'s two new reads:
  LeetType's log only on its watch starting once paired and in
  `onSessionLogged`'s listener, Studio's projects only on its hand-in and
  its store's `subscribe`, which `practice-reads.ts` alone now holds for
  the lane. Amended for RR4b (#2347) by reading Rust Rounds' lane: its
  watch only in `HomeLanes`' `LaneWatch`, its Send now only in Settings'
  readout, its revision `roundsTaken`, which a round taken from home does
  not move, and `exchangeRounds`' three requests, each answer kept as it
  lands. Amended for RR14 (#2689) by reading the kept-for-good part
  (`rust-kept.ts`): one `PUT` per week sent, paste and card-log sitting
  `keptGoing` names that the pairing's `sent` lacks as it is now (a sitting
  read back by one `GET`), only after the weeks' exchange; the
  lane's revision a fingerprint of `roundsTaken` and what `keptGoing` names,
  read only on its watch's moments; and `sendEach` counting home's `201`
  (newly kept) as `200`. Amended for ST26 (b) (#2453) by reading the ideas' part: one
  `PUT` per idea `ideasToSend` names, only inside `sendVoice` after its
  notes' exchange, and the lane's revision and count reading
  `ideasWaiting`, which `ideasMoved` (a Send kept, or home's answer
  remembered) tells. Amended for ST33 (#2591) by reading the videos' part:
  one `PUT` per video `videosToSend` names, its body the mark's DNA, then
  one `GET /studio/videos` while any is known, only inside `sendVoice` after
  `markSetAside`, through `sendKeyed`, which the ideas' part shares;
  Studio's projects read only on their hand-in, their store's `subscribe`
  and a run's `going`; and the lane's revision and count reading
  `videosCounts`, which `videosMoved` (a video handed over or read, or
  home's answer remembered or list read) tells. Amended for STEP1 (#4340) by
  reading each lane of several steps: the same requests in the same order,
  each step now asked however the one before it failed, but Drive's word,
  which waits for the notes' exchange to sync, and the Jobs files, which
  wait for home's record to be read (JR1). Amended for SNH1 (#4387) by
  reading the study notes' part: beside its `PUT`s, one
  `GET /study-notes/soundbite` a run, only once home refused a soundbite's
  record it already holds, which counts it held when home's says all that was
  noted (`__tests__/notes.test.ts`); the owner agreed on 2026-12-24 (C2825).
- _Tolerance:_ Studio's time log tells no one of a write, so a screen
  entered or left in Studio asks for no run, and Practice's waiting count
  shows it from the count's next redraw (#2425). Rust Rounds: a round home
  holds with a program home has not recorded yet (recording is off, or the
  runner is down) is read again on each run, the rounds the phone lacks
  first, at most `READS_PER_EXCHANGE` in all, until home has; a program home
  ended for good without a recording the phone can read (refused, lost
  twice, or recorded in a shape it can't read) is marked on its card
  (`ended`) and waits no more, so such rounds never fill the reads, and a
  recording home makes of it later under another toolchain is fetched only
  while another card of its round still waits; a round whose answer the
  phone can't read is marked (`unread`) and never read again, an update
  that could read it included, and its cards say no run will show; a round
  home fails to answer for is skipped for that exchange, which reads the
  rest and reports the failure; and what the phone knows home holds is of
  the home it learned it from, so pairing with another home sends no round
  sent to the first (RR4b, #2347).

### LA16: written reflections are kept on home, append-only, and the phone lets one go only once home holds it

Home keeps every written reflection (paulgsc/server `written_reflection`,
its `docs/identity.md` invariant 29), one per id, append-only, and hands what
the reflections routine reads of each (its id, session, time and text) to the
Jobs mailbox's `reflection` folder (owner, D2 on #2174). The phone keeps an
offline set (`lib/session-reflection/policy.ts`): its newest
`REFLECTION_LIMIT`, and past them only what home does not hold, so it never
refuses a new one for lack of room (#2098's offline set, for reflections).
A paired phone reads home's back beside its own (HS5, #4050; the owner,
2026-12-23, agreed to their own signed-in phones reading them): one typed on
another phone, or past this one's offline set. Those are a copy of home's
(`lib/home-link/reflections-copy`), never sent, shared or counted as this
phone's, and one let go on a phone stays gone from that phone (RHW1).

What is enforced by test: that only typed lines go, each once, as the phone
keeps it, and count as home's only on an answer that holds them exactly as
sent (`lib/home-link/__tests__/reflections.test.ts`); that the drain puts
them last, remembers what home held and lets go only through its port after
that part (`drain.test.ts`, "the drain's written reflections"); that
`admit` never refuses and `beyondOffline` names only what is past the set and
held (`lib/session-reflection/__tests__/policy.test.ts`, `store.test.ts`).
What no test can say is where a reflection goes once an allowed module holds it:

- _Claim:_ a session reflection (`lib/session-reflection`), or any value built
  from one, reaches `file_host` only as a written one (`body.kind` `text`),
  whole and as kept, through the drain's reflections part
  (`sendReflections` in `lib/home-link/reflections.ts`, through `sendWhole`
  in `leetype-log.ts`, one `PUT /routine/reflections/:id` each, from
  `drainHome` alone), or as a spoken
  one's voice note and its set-aside mark (LA13); the one-tap answers reach no server; nothing else
  passes one to anything that sends to `file_host` or writes a session, a
  signal or the device backend's database; and a reflection leaves the phone
  without its person's own let go only through the store's `trimOffline`,
  called only from `drainHome`'s `letGoHeld` port, in the `finally` after
  that part, with the
  ids `heldWritten` reads from what home answered (`sent.reflections`). Two
  allowlists in `apps/www/oxlint.config.ts` bound where one can travel: the
  modules that hold or show reflections (`REFLECTION_MODULES`) import from
  `@/` only what `REFLECTION_MAY_IMPORT` names and nothing from `fetch-kit`;
  and no module imports a reflection module but those,
  `REFLECTION_IMPORTERS` and tests (`reflection-voice/budget`, a size, aside).
- _Falsified by:_ a hunk that removes or narrows either LA16 block in
  `apps/www/oxlint.config.ts` (a glob, a pattern, the restated base
  patterns), moves a module that holds reflections out of
  `REFLECTION_MODULES`, or adds an `oxlint-disable` (or the `eslint-disable`
  Oxlint also honours) of `no-restricted-imports` in a file either block covers; a hunk that adds a name to
  `REFLECTION_MAY_IMPORT`, `REFLECTION_IMPORTERS` or `allowImportNames` (read
  the module it names against the claim); a hunk, in a module either list
  names, that passes a reflection or a value built from one to a call that
  sends to `file_host` or writes a session, a signal or the device backend's
  database, other than `sendReflections`' `PUT` and LA13's voice lane; a
  hunk that calls `wireVoiceMarks` anywhere but `watchVoiceNotes`; a hunk
  to `lib/home-link/reflections.ts`, or to `sendWhole` or `heldBy` in
  `lib/home-link/leetype-log.ts`, that sends anything but a `text`
  reflection, whole as kept, or by another method or path, or lets `held`
  hear one home's answer does not hold exactly as sent; a hunk to
  `lib/home-link/drain.ts` that calls `sendReflections` or `letGoHeld` from
  anywhere else, passes `letGoHeld` anything but the run's own `sent`, or
  moves the call out of the `finally`; a
  hunk to `lib/home-link/going.ts` that has `letGoHeldReflections` pass
  `trimOffline` anything but `heldWritten` over the store's own list and that
  `sent`; a hunk that calls `trimOffline` anywhere but there; or a hunk to
  `lib/session-reflection/policy.ts` or `index.ts` that lets `admit` refuse
  or drop another, lets `beyondOffline` name one inside the newest `limit` or
  one `held` does not name, gives the list a limit of its own, or lets
  `trimOffline` remove anything `beyondOffline` did not name.
- _Scope:_ `apps/www/src`. The whole study-context export's share
  (`lib/agent-export`, `shareAgentExport`) is LA1's "what a learner chooses to
  send", not a request, and lets nothing go (LG1).
- _Why not enforced:_ the imports are, by lint, and each part above is held
  by its test. What a lint cannot see is where a value goes once an allowed
  module has it: `lib/agent-export` reads the sessions repository and the
  reflections, and the importers that render reflection components write
  sessions of their own; and that the trim's one caller is the drain is a
  reading of every call site. That is data flow, not an import. Held when
  declared (HF3), by reading each: `agent-export` gives reflections to
  `shareFiles` alone; `going.ts` reads the store for `reflectionsGoing` and
  `letGoHeldReflections` and nothing else; `practice.ts` reads it only for
  the lane's revision, its subscription and the sheet's count;
  `trimOffline` is called only in `letGoHeldReflections`, which only the
  Practice lane hands to `drainHome` as `letGoHeld`; and `sendReflections`
  is called only in `drainHome`.

### LA18: an ask for the next scene goes home through the drain alone, and the phone lets it go only once home holds it

Home keeps every ask (paulgsc/server `drama_prompt`, its `docs/identity.md`
invariant 31), one per stamp, append-only, and hands its stamp and markdown to
the Jobs mailbox's `prompt` folder, from which the reflections routine writes
the drama (owner, D2 on #2174). The scene notes an ask names go home as voice notes (LA13), so
the ask carries only their ids. The phone keeps every ask home does not hold,
with no limit, so it never refuses one for lack of a cap, and never replaces
one: an ask with a kept stamp is refused (`lib/scene-ask`). Of the newest ask
home holds it keeps only the stamp and time the screen names.

What is enforced by test: that an ask goes as its stamp and markdown, each
once, counts as home's only on an answer that holds it exactly as sent, and
leaves a bounded fingerprint in `sent.prompts`
(`lib/home-link/__tests__/prompts.test.ts`); that the drain puts them after
the reflections, remembers what home held and lets go only through its port,
even when home stops answering partway (`drain.test.ts`, "the drain's asks
for the next scene"); that the store keeps every ask home does not hold, lets
one go only once it is held and a newer one is kept, refuses one with a kept
stamp, and says where it is in the person's terms
(`lib/scene-ask/index.test.ts`); that topik names the
draft's notes by id, hands the ask over and says what the host says
(`generate-lesson/index.test.tsx`, `handheld-lesson/index.test.tsx`); and that
a scene note goes only once `prompted` and held (`lib/scene-voice`'s
`runtime.test.ts`). What no test can say is who calls the let-go:

- _Claim:_ an ask (`lib/scene-ask`'s `AskedPrompt`) reaches `file_host` only
  through the drain's prompts part (`sendPrompts` in
  `lib/home-link/prompts.ts`, through `sendWhole` in `leetype-log.ts`, one
  `PUT /routine/prompts/:stamp` of
  `{ stamp, text }` each, from `drainHome` alone); and an ask leaves the
  phone, and a scene note is marked `prompted`, only in
  `letGoHeldPrompts` (`lib/home-link/going.ts`), which `drainHome` calls
  through its `letGoHeldPrompts` port after that part, with the asks
  `heldPrompts` reads from what home answered (`sent.prompts`): it marks
  their notes `prompted` before it tells the store they are `held`, and the
  store (`afterHeld`, `afterAsk`) drops only asks marked held, never the
  newest, replaces none, and keeps of a held ask only its stamp and time.
- _Falsified by:_ a hunk to `lib/home-link/prompts.ts`, or to `sendWhole`
  or `heldBy` in `lib/home-link/leetype-log.ts`, that sends anything but an
  ask's stamp and text, sends one marked held, sends by another method or
  path, lets `held` hear one home's answer does not hold exactly as sent, or
  stores more than a bounded fingerprint in `sent.prompts`; a hunk to
  `lib/home-link/drain.ts` that calls `sendPrompts` or `letGoHeldPrompts`
  from anywhere else, passes `letGoHeldPrompts` anything but the run's own
  `sent`, or moves the call out of the `finally`; a hunk to `lib/home-link/going.ts` that has
  `letGoHeldPrompts` mark notes `prompted` or call `sceneAsks.held` with
  anything but `heldPrompts` over the store's own list and that `sent`, or
  tell the store before marking the notes; a hunk that calls
  `sceneAsks.held`, or a scene voice's `prompted`, anywhere but there; a
  hunk to `lib/scene-ask/index.ts` that lets `afterHeld` or `afterAsk` drop
  or replace an ask not marked held, or drop the newest, keeps more of a
  held ask than its stamp and time, gives the list a limit, or sends;
  or a hunk that passes an ask, or its text, to anything else that sends to
  `file_host` or to a share sheet.
- _Scope:_ `apps/www/src/lib/scene-ask/index.ts`,
  `apps/www/src/lib/home-link/prompts.ts`, `leetype-log.ts`, `drain.ts`, `going.ts`,
  `practice.ts`, `apps/www/src/lib/scene-voice/runtime.ts`,
  `apps/www/src/components/player/session-viewport.tsx`.
- _Why not enforced:_ each part above is held by its test, but that the
  let-go's one caller is the drain, and that nothing else hands an ask to a
  sender, is a reading of every call site: data flow, which a lint cannot
  see. Held when declared (HF4), by reading each: `sendPrompts` is called
  only in `drainHome`; `letGoHeldPrompts` only in `drainHome`'s `finally`,
  through the port `practice.ts` hands it; `sceneAsks.held` and
  `phoneSceneVoice().prompted` only in `letGoHeldPrompts`; `sceneAsks.ask`
  only through topik's `AskScene`, from the port `session-viewport.tsx`
  hands it on the phone; and `lib/scene-ask` imports nothing that sends.

### LA19: a record kept on home is deleted only through My data's sheet, and a draft's delete never reaches home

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
- LA8's checks hold who reaches the link at all: only `lib/home-link` and
  its listed callers.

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
    puts a draft's delete in a module under `lib/home-link/` or one the
    egress test's `HOME_LINK_CALLERS` lists;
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
      packages or in `lib/` modules outside LA8's `HOME_LINK_CALLERS`, so
      none of them reaches the link.

### LA20 (not reviewable): a draft's delete reaches nothing that sends, through any chain of calls

A draft's delete hands its recording to its own store, often through a port
its host wires, and what that chain reaches is open-ended: no hunk, its
changed file or a named file can settle it, so a reviewer should neither
flag nor clear a diff on it. LA19's falsifier holds the part a hunk shows
(the draft's own file). What is mechanical is held by test: LA8's checks
(only `lib/home-link` and the egress test's `HOME_LINK_CALLERS` import the
link) and LA19's (only `lib/home-link/delete-note.ts` sends a `DELETE`, but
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

## Not covered, on purpose

- **The shared origin.** On GitHub Pages every project under the same `github.io`
  origin shares `localStorage` and cookies. This repo does not control that.
- **Device storage is not private storage.** Local data is the device's. It can be
  backed up by the OS (the Android manifest allows backup), read by anyone with
  the device, or lost with it. There is no recovery channel, by design.
- **What a learner chooses to send.** Binding the music overlay opens a WebSocket
  to `file_host`; a browser voice its maker runs online receives the text it
  speaks; a
  kept shelf item is stored verbatim; the phone's "Share with an agent"
  (`lib/agent-export`) hands Android's share sheet a file of the device's
  sessions, reflections, stops, soundbites, grammar-lens record and
  grammar-lens takes, and a session's (or every session's) **Share** hands
  it that session's reflections, and the learner picks where they go; the
  reflections (and, from the whole export, the soundbites, grammar-lens
  entries and takes, and LeetType answers and takes) stay on the phone, the
  share being a copy that releases nothing (LG1, HF1 #2176; HF5 #2180). The
  phone's Home server block syncs, pairs, unpairs and clears
  finished sessions home holds on a tap, and the study list's "Let it go"
  and the phone-full offer's "Remove it" copy their one session home before
  it leaves (LA8); a paired phone drains what it
  keeps to home on its own, since home is the owner's own store (LA15), and
  Korean reads the routine's files from it. Game day holds a live socket to
  home while it shows (LA21); what it says there (the mode, the game, which
  games the owner is watching) decides home's offer and is kept nowhere. Clock and
  the study sessions' screens hold one too, and say nothing of the phone's
  there: they hear which kind the other phone just wrote. The share sheet and an online
  browser voice reach beyond home, and the share sheet's "arrived" is the
  receiver's copy, not home's (HF1, #2176).
- **The server's side.** What `file_host` stores and logs is
  `paulgsc/server` `docs/identity.md`.
