# @some-ui/mailbox

A Cloudflare Worker and a D1 database where the cloud routines and the home server leave each
other files. For the Jobs wing: the daily **digest** (`brief`), the phone's **decisions**
(`decisions`) and its **scouts** (`scout`). For study: the reflections routine's **word sets**
(`scene`) and **dramas** (`drama`), which home serves to the phone, and a **run record** for
each of the routine's runs (`run`): what it found and added, so the phone can say when the
routine last ran and whether it brought anything new. Home leaves it which of those lessons the
phones opened (`opened`), names only, so it keeps three ready. For LeetType: the **session
files** a routine writes (`leetype`), which home serves to the phone, and
each finished session's **log** as home holds it (`leetype-log`), so a routine can read how the
sessions went. For voice notes: what home heard in each one (`transcript`), text only, so the
routines read it instead of hearing the audio themselves; and, apart, what I said with Speak
(`spoken`), which goes back home as soon as the runs it is for have read it. For the routines' bookkeeping: an
**index** per routine (`index`), which home computes from what it holds after each pass (for
the Jobs routine, the queue, what is new since the last digest and each waiting note's newest
transcript; for the reflections routine, what is answered, the word ids its decks use, its
latest scenes, the lessons waiting unopened and which reflections and prompts still wait on a
voice note; for the Rust Rounds routine, home's record of each week past its deadline), so a
routine reads it instead of rebuilding it. The index is a view of what home
keeps, so only the latest of each routine's stays. For the reflections routine: each **written
reflection** home keeps (`reflection`), its text only, and each **drama prompt** (`prompt`),
the next scene's prompt as the phone asked for it, its markdown only, and each **note on an
episode** (`feedback`), the moment and categories the owner picked (SFEED6), which the routine
files as a pending issue. For Studio's conveyor: each **take ready for pickup** (`pickup`), its
id, what home heard, its labels and that move's number, never its audio or the move's comment,
and the routine's **answer** to each (`picked`), the issue it filed the take as, which home
records as the take's pickup (CONVEYOR3, #2875). For the video essays: each **snip list**
(`snips`), the manifest of a capture of the app's screens that home fetched (SNIPS2, #3116),
so the routine can name a snip in an essay without ever seeing a picture. For the Build Journal:
the build-journal session's **list of the Studio takes Drive holds** (`drive-takes-…` in
`brief`), SHA-256s only, so home can tell the phone which takes Drive has too. For home's
releases: an agent's **ask that home deploy** `main`'s current release (`deploy`), its serial
and commit only, and home's **word on each deploy** it ran (`deployed`), so the coordinator
learns what home runs without reaching home (#3677). For the Jobs wing's mail: each **outcome**
the mail pass (`packages/job-desk/MAIL.md`) read of a reply to an application (`outcome`), the application's fingerprint, the
outcome, when the reply was sent and a short neutral note, never the email's words, which home
adds to the application's record (#3789); in the same folder, each **application** a board's
confirmation records (the posting's company, title and place, and the board), and each **reply
that waits** on the owner but answers no application the pass can name (the company only). Each side
reaches it with its own token, so the files move between them without a hand-carried step.

## Why it exists

The Jobs routine runs in the cloud at 07:52 Pacific. It cannot reach the home server, which
answers only on the home network. Home can make outbound requests, so both sides meet here:

```
cloud routine ──PUT brief──▶ [ mailbox ] ◀──GET brief── home ◀── phone (while Jobs is open, at home)
cloud routine ◀─GET decisions, scout── [ mailbox ] ◀──PUT decisions, scout── home ◀── phone
cloud routine ──PUT scene, drama, run──▶ [ mailbox ] ◀──GET scene, drama, run── home ◀── phone (Korean study)
cloud routine ◀──GET opened── [ mailbox ] ◀──PUT opened── home ◀── phone (a lesson opened)
cloud routine ──PUT leetype──▶ [ mailbox ] ◀──GET leetype── home ◀── phone (LeetType sessions)
cloud routine ◀──GET leetype-log── [ mailbox ] ◀──PUT leetype-log── home ◀── phone (Send to home)
cloud routine ◀──GET transcript── [ mailbox ] ◀──PUT transcript── home ◀── phone (a voice note)
cloud routine ◀──GET index── [ mailbox ] ◀──PUT index── home (after each pass, when it changed)
cloud routine ◀──GET reflection── [ mailbox ] ◀──PUT reflection── home ◀── phone (a written reflection)
cloud routine ◀──GET prompt── [ mailbox ] ◀──PUT prompt── home ◀── phone (Ask for the next scene, or a Rust Rounds ask)
cloud routine ◀──GET pickup── [ mailbox ] ◀──PUT pickup── home ◀── phone (a take moved to ready for pickup)
cloud routine ──PUT picked──▶ [ mailbox ] ◀──GET picked── home ──▶ phone (picked up, with its issue)
cloud routine ◀──GET snips── [ mailbox ] ◀──PUT snips── home ◀── GitHub (a capture's bundle it fetched)
build journal ──PUT brief (drive-takes)──▶ [ mailbox ] ◀──GET brief── home ──▶ phone (Drive has it)
coordinator ──PUT deploy──▶ [ mailbox ] ◀──GET deploy── home (a lazy timer) ──▶ deploys main's release
coordinator ◀──GET deployed── [ mailbox ] ◀──PUT deployed── home (after every deploy it ran)
                                           [ mailbox ] ──ring──▶ home (a socket home holds open)
```

The phone talks to home only. The mailbox carries no audio: home keeps the audio
(`docs/identity.md` in `paulgsc/server`, invariant 23; paulgsc/server#461), hears it on its own
CPU, and puts only the text here. Drive stays in use alongside this until the owner retires it.

## What it keeps

One row per file, in the folder it belongs to. A name holds one body for good: putting the
same bytes again changes nothing, and putting other bytes under a held name is refused, even
after the file is archived. Each row records who put it (`routine` or `home`), when, and the
SHA-256 of its bytes.

The one exception is home's index (`index`). It is a view home recomputes from the records it
keeps, not a record (owner, 2026-10-31, [paulgsc/server#509](https://github.com/paulgsc/server/issues/509#issuecomment-6547096403)), so the
mailbox keeps only the newest of each routine. When home puts a new one, the ones before it go
in the same transaction, and an index older than the live one is not taken (`409`). Nothing
archives an index, and the routine cannot ask for an old one.

### Archiving: home keeps the record, the mailbox stays small

The mailbox is where the routine and home meet, not where the record lives: home keeps that.
So a file that has been live for a long time moves home, and the mailbox keeps only a row
about it (owner, 2026-10-23):

1. Home's `archive` token reads the file and home stores its bytes (`mailbox_archive` in
   `paulgsc/server`).
2. Home then asks the mailbox to archive it, naming the bytes it holds by their SHA-256
   (`DELETE` with `If-Match`). The mailbox moves the file's metadata into `archived` and drops
   its bytes in one transaction. A file goes only once it has been live for 30 days
   (`ARCHIVE_MIN_AGE_DAYS`), or, in `spoken`, once it has been read (below). Home waits that and an hour for what I said or wrote (`transcript`,
   `reflection`, `prompt`, `pickup` and the answers in `picked`; `C2934`, my yes of
   2026-12-23), and its own `MAILBOX_ARCHIVE_DAYS` (90 unless it says otherwise), with the same hour, for the
   rest. A note on an episode (`feedback`) goes with the rest for now: the routine files it as an
   issue and home is never told, so home can't say one is about to leave unanswered
   (`paulgsc/server#1713`, `C2955`).
3. Reading an archived file answers `410` with when it was archived, and `GET
   /v1/:folder/archived` lists them. When the routine wants one again it asks
   (`PUT /v1/:folder/wanted/:name`). On its next pass (within 15 minutes) home puts the same
   bytes back under a new `seq`, and the ask closes. Only the archived bytes can go back.
   A file put back counts its 30 days again from its return.

**A file goes sooner once it has been read** (owner, 2027-01-01, `C3223`): "once it's been read
by the routine, … it's flushed from mailbox and just lives on the server", and "that pattern
should extend to other things". `STAYS` (`src/stays.ts`) says for every folder when its files
leave, and a folder that doesn't say does not compile: `once-read`, `by-age` (the 30 days
above), `superseded` (a view) or `never`. Today `spoken` alone is `once-read`, and the others
move one at a time ([#4759](https://github.com/paulgsc/some-ui/issues/4759)).

A file in such a folder is for one or more runs, which its entry reads from the file itself: a
note begun in Jobs is the Jobs run's, and the Reflections run's too once I said what it is
about; any other is the Reflections run's. It is in one of four states, each read from the rows kept and
written down nowhere else:

- **Waiting:** live, and a run it is for hasn't read it.
- **Read:** each run puts a receipt for it (`PUT /v1/spoken/read/:name`), after it has kept
  what came of it, so a run that stops halfway reads it again. With the last receipt the bell
  rings, and home may archive it that minute, its bytes kept first as above.
- **At home only:** archived. The routine can ask for it back.
- **Waiting again:** put back, under a new `seq`. A receipt names the `seq` it read, so one for
  an earlier copy neither counts nor is taken.

A note filed again under a later `<n>` is read in order: a run can't sign one while an earlier
one of it is live and waits for that run, so a file that takes my words back isn't signed before
the words are. That is all the mailbox holds of the order. An earlier one put back later, or a later one that
leaves by age, can still leave the earlier alone here, so home puts back no words I have
taken back.

One nobody reads leaves after its 30 days, as any file does. The archive token can't put a
receipt, so alone it still empties nothing early. Every scheduled routine holds the one routine
token, so which run signed is that run's own word.

Nothing is deleted for good: the bytes are home's before the mailbox lets them go, and the
`archived` row stays.

A written reflection (`reflection`), a drama prompt (`prompt`), a note on an episode
(`feedback`) and a take ready for pickup (`pickup`) are archived the same way, except that home lists each folder only once a file it
put there is old enough, and the routine cannot ask for one back (see "Who may do what"). The answer to a pickup (`picked`)
goes only once its pickup has (`C2955`), and home answers no ask for one. Home's index is not archived (above, "What it keeps"): home can compute
the same bytes again from what it keeps. Nor is a snip list (`snips`): it is a capture's
manifest, which the same commit's capture makes again, and home keeps no copy of what a capture
can make (owner, 2026-11-21, #3114; `docs/calls/C946.json`). Each list stays live, and no role
lists it as archived or asks it back.

The site's pictures (`site-assets`, read by a `pages` role) were a second view here from
2026-11-22 (C1071) until the owner moved that story (paulgsc/some-ui#3401, comment of
2026-11-23): a GitHub job now draws the public site's server and cores pictures from mock
telemetry, so nothing carries them through the mailbox. The folder and the role are removed,
and `0006_drop_site_assets_view.sql` takes the folder's case out of the delete trigger. Home
never put a picture, so no item went with them.

## API

Every request needs `Authorization: Bearer <token>`. Every answer is JSON, or the stored bytes.

| Request                                                  | Answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/:folder/items?after=<seq>&limit=<n>`            | `200 {"items":[{"seq","name","size","sha256","contentType","putAt","liveSince"}]}`, live files only, oldest first, `seq > after` (default 0), `limit` 1–50 (default 50). Metadata only. A whole number outside those bounds is `422`. `liveSince` is when it was put back from home, else `putAt`. In `spoken` each also has `readBy`, the runs that have read it, and `readAt`, when the last it is for did, else `null`.                                                                                                                         |
| `GET /v1/:folder/items/:name`                            | `200` with the stored bytes, `Content-Type` as stored and `ETag: "<sha256>"`; `410 {"error":"archived","archivedAt"}` if it moved home; `404` if never held.                                                                                                                                                                                                                                                                                                                                                                                       |
| `PUT /v1/:folder/items/:name` (body = the file's bytes)  | `201 {"change":"added","seq"}`; `200 {"change":"unchanged","seq"}` for the same bytes; `409 {"error":"conflict"}` for other bytes under a held name, or `409 {"error":"a newer index of this routine is held"}` for an index older than the live one; `413` when the body is over the cap; `422 {"error":"…why…"}` when the name or content is refused.                                                                                                                                                                                            |
| `PUT /v1/:folder/items/:name` by `archive`               | Puts an archived file's own bytes back: `201 {"change":"restored","seq"}`; `200 {"change":"unchanged","seq"}` if it is live; `409` for other bytes; `404` if never archived. The body is checked as any put's is.                                                                                                                                                                                                                                                                                                                                  |
| `DELETE /v1/:folder/items/:name`, `If-Match: "<sha256>"` | Archives it: `200 {"change":"archived"}`, or `"unchanged"` if it already was; `412` if the live bytes are other ones; `422` if it has been live under 30 days; `404` if never held; `428` without a lower-case hex `If-Match`. In `spoken`, one every run it is for has read goes at any age.                                                                                                                                                                                                                                                      |
| `GET /v1/:folder/archived?after=<seq>&limit=<n>`         | `200 {"items":[{"seq","name","size","sha256","contentType","putAt","archivedAt"}]}`, oldest first by the `seq` each had while live. Paged as above.                                                                                                                                                                                                                                                                                                                                                                                                |
| `PUT /v1/:folder/wanted/:name` (no body)                 | Asks home to put an archived file back: `202 {"change":"asked"}`; `200 {"change":"unchanged"}` if already asked; `200 {"change":"live"}` if it is there now; `404` if never archived.                                                                                                                                                                                                                                                                                                                                                              |
| `GET /v1/:folder/wanted?limit=<n>`                       | `200 {"items":[{"name","askedAt"}]}`, the open asks, oldest first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `PUT /v1/spoken/read/:name?by=<run>&seq=<n>` (no body)   | Says that a run, `jobs` or `reflections`, has read the live copy numbered `seq` and kept what came of it: `201 {"change":"read"}`; `200 {"change":"unchanged"}` if it said so already and no earlier one waits; `403` if the file is not for that run; `409` while an earlier `<n>` of the same note is live, for that run and unread; `412` if another copy is live; `410` if it is archived; `404` if never held, or in a folder whose files don't leave once read (`403` before that for a role that may not); `422` for another `by` or `seq`. |
| `GET /v1/bell` with `Upgrade: websocket`                 | `101`, a WebSocket the mailbox rings (below, "The bell"); `426` without the upgrade; `405` for another method. `home` only.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| anything else                                            | `404`; a method the path does not take is `405` with `Allow`. A missing or wrong token is `401`, a token that may not do this is `403`, and storage failing is `503`.                                                                                                                                                                                                                                                                                                                                                                              |

The folders are `brief`, `decisions`, `scout`, `scene`, `drama`, `run`, `opened`, `leetype`,
`leetype-log`, `transcript`, `spoken`, `index`, `reflection`, `prompt`, `feedback`, `pickup`, `picked`, `snips`, `deploy`, `deployed`, `outcome` and `quickfire-key`. `brief` also holds the
build-journal session's lists of the takes Drive holds (`drive-takes-…`) and the Monday
routine's weeks of Rust Rounds (`rust-week-…`) and the essays that answer them
(`rust-essay-…`), the interview week's routine's weeks (`interview-week-…`) and essays
(`interview-essay-…`), the Quickfire routine's sets (`quickfire-set-…`), cards essays home renders (`cards-essay-…`), the same routine's answers to what I said there (`reading-…`), and the mail pass's next-step briefs (`job-brief-…`), which home
finds in the listing it makes of
`brief` every pass anyway, so they cost no listing of their own (MI6). Home's record of each
final week goes back the same way, as the Rust Rounds routine's index in `index` (below), a
folder home already puts to: no new folder and no new listing.

**`seq` only grows, and it has gaps.** SQLite hands out a number for every put that reaches the
table, including a put of a name already held (`unchanged` or `conflict`), which stores nothing.
So after a few repeats the next new file can jump ahead (for example `seq 1`,
then six repeats, then `seq 8`). Page with `after` set to the highest `seq` you have seen, never
`after + 1`.

### The bell

Home learns that something waits for it without waiting for its next poll: it holds a
WebSocket open on `GET /v1/bell`, and the mailbox rings it there (MBP1,
[#2142](https://github.com/paulgsc/some-ui/issues/2142); the owner chose push on 2026-10-26).

- **A ring** is the text `{"ring":"<folder>"}` and nothing else (MB6). It goes out after a put
  that adds a file (`201`, never an `unchanged` repeat) to a folder home's pass reads (`brief`,
  `scene`, `drama`, `run`, `leetype`, `picked` and `outcome`, as paulgsc/server's `mailbox::pass::READS`,
  which takes `picked` with home's half of CONVEYOR3 and `outcome` with home's half of JOBMAIL), after
  the routine opens an ask for an archived file (`202`), with the ask's folder, and after the
  last run a `spoken` file is for has read it (`201`), with `spoken`. A ring does
  not say which of the three it is: any ring starts home's whole pass, which reads the listings
  and answers the asks, as its poll does. Home's own puts and an archive put back
  ring nothing.
- **Best effort.** The put's answer goes out without waiting on the ring, and a ring that
  fails changes nothing about it. With no one listening the ring is dropped: home runs a pass
  when it connects, and its poll stays as the backstop.
- **One listener.** The bell is a Durable Object (`Bell`, `src/bell.ts`), one for the
  mailbox. A new connection closes the earlier one with code `4000` (`replaced`).
- **Heartbeat.** Home sends `ping` and gets `pong`, answered without waking the bell
  (`setWebSocketAutoResponse`). Any other message is ignored. The bell takes the socket
  with the hibernation API (`acceptWebSocket`), so an open socket bills no duration.

### The deploy relay

Home deploys `main`'s release without the owner at a keyboard (the owner, 2026-12-05, #3677,
close paraphrase: "The coordinator knows a new release is out and writes it to the mailbox.
Home, on a lazy cron, sees the ask and runs the deploy itself. When it runs a release, home
writes to the mailbox which release it's running, and the coordinator just checks the
mailbox"; `docs/calls/C1701.json`).

- **The ask** goes in `deploy`, put with the routine's token (the coordinator holds it): a
  release's `serial` and the paulgsc/server `main` commit that carries it, when it was asked and
  by whom. Home's own timer lists `deploy`, so a put there rings nothing: the bell stays for the
  folders home's pass reads.
- **Home's word** goes in `deployed`, put with home's token after every deploy home runs,
  whatever started it (an ask, a client's `/compat`, a `make home-deploy`): the release, when,
  and `ready`, `rolled-back`, `stuck` or `refused`, with the reason unless it is `ready`. The
  coordinator reads the newest.
- **Nothing is rewritten or archived.** Each ask and each outcome is a file of its own, and a
  name holds one body for good, so a rollback stays in sight after the deploy that follows it.
  Neither folder is archived
  or asked back: both are a few hundred bytes a deploy.
- **What a stolen token can do.** An ask names a release by its serial and commit and nothing
  else, never an image, digest or command. Home acts on an
  ask only when its serial is exactly `main`'s current `deploy/home/release.json` serial and
  newer than the release home applied (paulgsc/server's half, `envctl relay`). Home reads only the
  serial: `main` moves with merges that leave the serial as it is, so the ask's commit is for the
  record, not the check. So the routine's token, stolen, can at most make home deploy the release
  `main` already carries, sooner than the owner would have. That is wider than a client's
  `/compat` ask, which deploys only a release that raises the contract epoch: the relay deploys
  any newer serial, as `make home-deploy` does (HD3 in the assurance ledger). Home's token can
  only report.

### Who may do what

| Secret          | Role      | May                                                                                                                                                                                                                                                                                                                                  |
| --------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ROUTINE_TOKEN` | `routine` | read every folder; put `brief`, `scene`, `drama`, `run`, `leetype`, `picked`, `deploy`, `outcome` and `quickfire-key`; list what is archived and ask for it back, in every folder but `index`, `reflection`, `prompt`, `feedback`, `pickup`, `snips`, `deploy`, `deployed` and `outcome`; say that a run has read a file in `spoken` |
| `HOME_TOKEN`    | `home`    | read `brief`, `scene`, `drama`, `run`, `leetype`, `picked`, `outcome` and `deploy`; put `decisions`, `scout`, `opened`, `leetype-log`, `transcript`, `spoken`, `index`, `reflection`, `prompt`, `feedback`, `pickup`, `snips` and `deployed`; listen on the bell                                                                     |
| `ARCHIVE_TOKEN` | `archive` | read every folder, a key in `quickfire-key` only once its week is over; archive a file, put an archived one back and list the open asks, in every folder but `index`, `snips`, `deploy` and `deployed`                                                                                                                               |

A fourth role, `pages` (`PAGES_TOKEN`), read the site's pictures from 2026-11-22 (C1071) until
the owner moved that story (paulgsc/some-ui#3401, comment of 2026-11-23); it is removed with
the `site-assets` folder (above, "What it keeps").

The routine role is every scheduled routine's: the Jobs digest, the study reflections and,
once it is scheduled, the LeetType review each put to their own folders.

The routine cannot list archived reflections or ask one back. Home holds every reflection it
puts (`written_reflection` in `paulgsc/server`), so it archives one by what it put, listing the
folder only once one is old enough, and never answers an ask for it: a pass with nothing to do
then makes no request for `reflection` at all. A reflection archived before the routine
answered it is no longer offered to the routine; home still keeps it. Home holds every drama
prompt it puts too (`drama_prompt` in `paulgsc/server`), and every note on an episode
(`episode_note`), and every move of a take (`studio_take_move`), so none of those is asked
back either: a `pickup` is a ready-for-pickup move home keeps. Nor is an `outcome`: one archived
is one home holds, which is all the routine needs to know of it (#3789).

`quickfire-key` holds the answers to the week's Quickfire cards, which the phone never tells
(the owner, 2026-12-28, [paulgsc/some-ui#4469](https://github.com/paulgsc/some-ui/issues/4469):
"It doesn't tell you whether it was right or not"). Only the routine reads or puts one
while its week runs. The `home` token never may, and the `archive` token only from the Monday
after (08:00 UTC), when the essay may tell the answers anyway; home then keeps it as
it keeps every file (`C3031`), and serves it on no route, once
[paulgsc/some-ui#4472](https://github.com/paulgsc/some-ui/issues/4472) lands. Until then no
key is archived.

Home holds two tokens. `archive` is apart from `home` so the token home uses every pass cannot
drop a byte. A secret that is unset or empty authenticates no one, and one value set for two
roles authenticates no one. Letting the phone read `brief` from here directly would be another
role, and it is the owner's call, so it is not built.

### What a put must satisfy

- **Name**, anchored to its folder: `brief` takes `digest-YYYY-MM-DD.json`, and, from the
  routine's one-time backfill (MB2, below), a `decisions-YYYY-MM-DD.json`,
  `decisions-YYYY-MM-DD-<n>.json` (`<n>` from 2 to 99, no leading zero, as the phone numbers
  a later share that day) or `scouts-YYYYMMDDTHHMMSS.json` (a time on the clock) that only
  Drive holds, under its Drive name, only for a real calendar day from 2026-10-17, the first
  day the phone could share one, through 2026-11-03, the day before the phone files every
  Jobs file home, and each with its own
  schema (`some-ui.job-decisions/1` or `some-ui.job-scouts/1`); `decisions` takes
  `decisions-YYYY-MM-DD.json` or `decisions-YYYY-MM-DD-<n>.json`; `scout` takes
  `scouts-YYYYMMDDTHHMMSS.json`; `scene` takes `scene-<reflection>.json` or
  `scene-<reflection>-<n>.json`, named for the reflection it answers
  (`YYYY-MM-DD_<session>_<id>`, which two reflections can share); `drama` takes `drama-<stamp>.json`,
  named for its prompt (`drama-YYYYMMDDTHHMMSSmmmZ`); `run` takes
  `run-<routine>-YYYYMMDDTHHMMSSZ.json`, named for the routine (lower-case letters) and when the
  run started, in UTC; `opened` takes `opened-YYYYMMDDTHHMMSSmmmZ.json`, named for when home
  filed it; `leetype` takes `t<thread>-<NN>-<slug>.json`, the name the Drive SOP gives a
  session file (a slug of lower-case words joined by `-`, so a fix's `-r2` fits it); and
  `leetype-log` takes `log-<session>.json`, named for the phone's id for the session (1 to 64
  letters, digits, `-` or `_`, as home's log takes it), or `log-<session>.r<n>.json` for a
  later copy of a session home holds more of; and `transcript` takes
  `transcript-<note>-<n>.json`, named for the note's id (1 to 64 letters, digits, `-`, `_`, `.`
  or `:`, as home's `PUT /api/v1/voice-notes/:id` takes it, sent unencoded: the Worker does not
  decode `%3A`) and `<n>`, home's number for that transcript, from 1 with no leading zero. `<n>`
  must differ for every transcript of the note across every model (home decides it once, as the
  note's next, when it files the transcript; never its `attempt`, which starts again at 1 for
  each model), so a better model's transcript goes under a new name rather than meeting a `409`,
  and the highest `<n>` is the newest; and `index` takes `index-<routine>-YYYYMMDDTHHMMSSmmmZ.json`,
  named for the routine (lower-case letters) and when home computed it, in UTC to the
  millisecond, so each change goes under a new name, the greatest name is the newest, and the
  folder holds one per routine; and `reflection` takes `reflection-<id>.json`, named for the
  phone's id for the written reflection (1 to 64 letters, digits, `-` or `_`, as home's
  `PUT /api/v1/routine/reflections/:id` takes it); and `prompt` takes
  `drama-YYYYMMDDTHHMMSSmmmZ.prompt.json`, named for the prompt's stamp as the phone names it
  (the moment it was asked for, in UTC to the millisecond, as home's
  `PUT /api/v1/routine/prompts/:stamp` takes it), so the drama that answers it is the
  `drama` folder's `drama-<stamp>.json`, and also `rust-YYYYMMDDTHHMMSSmmmZ.prompt.json` (MB2,
  C2561, RR36 paulgsc/some-ui#4058), a Rust Rounds ask named for its stamp the same way, the
  family's second member, so the routine it is for finds it in the listing it reads anyway, and
  `rust-YYYYMMDDTHHMMSSmmmZ.paste.json` (MB2, C2564), the paste a `try` ask is about, named for
  the ask's stamp; and `feedback` takes `feedback-<id>.json`, named for
  the phone's id for the note (1 to 64 letters, digits, `-` or `_`); and `pickup` takes
  `pickup-<note>-<seq>.json` and `picked` takes `picked-<note>-<seq>.json`, named for the
  take's id (as a transcript's `<note>`) and the number of its ready-for-pickup move on home
  (from 1, no leading zero), so a take moved to ready again later goes under a new name and an
  answer is named as the pickup it answers; and `snips` takes `snips-<commit>-<run>.json`, named
  for the captured commit's 40 lower-case hex digits, which is its `commit`, and the id of the
  run that captured it, which ends its `run`, so a second capture of a commit has a list of its own; and `deploy` takes
  `deploy-<serial>.json` and `deployed` takes `deployed-<serial>.json`, named for the release's
  serial (from 1, no leading zero), which is the body's `serial`, with `-<n>` (2 to 99) before
  `.json` for a later ask or outcome of the same release; and `outcome` takes
  `outcome-<id>.json`, named for the body's `id` (1 to 64 letters, digits, `-` or `_`; the run
  makes it `mail-<the Gmail message's id>`), so one reply is one name forever. `outcome` also
  takes the rest of the family of jobs events read from mail (MB2, C1940, the owner's words of
  2026-12-09 on paulgsc/some-ui#3789): `applied-<id>.json`, an application a board's
  confirmation email records, and `waiting-<id>.json`, a reply that waits on the owner but
  answers no application the pass can name, each named for the body's `id` as an outcome is;
  and `step-<id>.json` (MB2, JOBMAIL-ACT, the owner's words of 2026-12-10 on #3789), what the
  owner's mail showed of a next step left owed past its day, named for the body's `id`, which is
  `step-` and the reply's own id: one per step, not per message; and `booking-<id>.json` (MB2,
  paulgsc/some-ui#4550, C3086), what one message says of an appointment an ask led to, named for
  the body's `id`: `booking-`, the ask's id and the Gmail message's; and `going-on-<id>.json` (MB2,
  paulgsc/some-ui#4607, C3099), news that an application goes on, asking nothing, named for the body's `id`
  as an outcome is; `ties-<message id>.json` (MB2, paulgsc/some-ui#4720, C3178), what ties one email
  to others, named for the body's `id`: `ties-` and the Gmail message's; and `suggestion-<id>.json` (MB2, paulgsc/some-ui#4721, C3188), a job a board suggested by
  email, which the owner didn't apply to, named for the body's `id` as an outcome is. `brief` also takes `drive-takes-YYYYMMDDTHHMMSSZ.json`
  (MB2, the owner's route a on paulgsc/some-ui#2401), named for when the build-journal session
  listed Drive's takes folder, in UTC to the second, so each list goes under a new name.
  `brief` also takes `rust-week-YYYY-wNN.json` (MB2, RR12 paulgsc/some-ui#2687), a week of Rust
  Rounds named for the ISO week it opens, which is its `id`, and `rust-week-YYYY-wNN-rN.json`
  (MB2, RR34 paulgsc/some-ui#4056, C2564) for the week revised to fold a focus in, `N` from 2
  with no leading zero, the same week's `id`; home reads a revision once paulgsc/server's half
  of RR34 does (until then its pass counts one as a file that isn't a week), so the routine
  puts none before. `brief` also takes
  `rust-answer-YYYYMMDDTHHMMSSmmmZ.json` (MB2, C2564), the routine's answer to a Rust Rounds
  ask, named for the digits of the ask's stamp. `brief` also takes
  `rust-essay-YYYY-wNN.json` (MB2, RR16 paulgsc/some-ui#2691), the script of the essay that
  answers a week of Rust Rounds, named for that week, its `week.id`, and
  `rust-essay-YYYY-wNN-rN.json` for a correction, `N` from 2 with no leading zero.
  `brief` also takes `interview-week-step-<id>.json` (MB2, paulgsc/some-ui#3844, the owner's
  words of 2026-12-11), a mock interview session for a real step a reply asked of the owner,
  `some-ui.interview-week/3`, named for its `id`, `step-` and the reply's event id (1 to 64
  letters, digits, `-` or `_`), its questions' and cards' ids held as a week's are.
  `brief` also takes `job-brief-<id>.json` (MB2, JOBMAIL-STEP, the owner's words of 2026-12-09
  on paulgsc/some-ui#3789), the deck for a next step a reply asks of the owner,
  `some-ui.job-brief/4` (paulgsc/some-ui#4550: the exact request, with one short excerpt of the
  email and its attachments' names, C3081), `/3` (JOBMAIL-ACT: highlights, lowlights and how the step is done) or the
  earlier `/2`, named for the body's `outcomeId` (1 to 64 letters, digits, `-` or `_`),
  and `-rN` with `N` from 2 for a correction. The `job-prep-…` kind it once took is retired.
  `brief` also takes `interview-week-YYYY-wNN.json` (MB2, IW4 paulgsc/some-ui#2935), a week of
  mock interview named for the ISO week it opens, which is its `id`. Its questions' and cards'
  `id`s are what a take's ref names (`<week>:<question>`, `<week>:read:<card>`), so each must
  be a kebab slug of at most 64 characters, once each in its list, and no question may be
  named `read`. `brief` also takes `interview-essay-YYYY-wNN.json` (MB2, IW6
  paulgsc/some-ui#2937), the script of the essay that answers a week of mock interview, named
  as the Rust essay's is, with `-rN` for a correction.
  `brief` also takes `quickfire-set-YYYY-wNN-<topic>.json` (MB2, paulgsc/some-ui#4469), a
  week's Quickfire cards on one topic (`rust`, `typescript`, `react`, `nextjs` or `decisions`),
  named for its `id`, with `-2` to `-7` after the topic for a later round of the week
  (paulgsc/some-ui#4696), and `cards-essay-<key>.json`, a cards essay's cut
  list (`some-ui.cut-list/2`) as home renders one, named for its key: a slug and its
  stamp's day, which must be the body's `stamp.date`, at most 110 characters in all (home adds 18, and renders none over 128), with at least one of
  `shots`. The one that tells a week's Quickfire answers comes this way
  ([paulgsc/some-ui#4473](https://github.com/paulgsc/some-ui/issues/4473)), because it plays
  my own takes, which the public repository's `cards/` can't name.
  `brief` also takes `reading-<note>.json` (MB2, paulgsc/some-ui#4697), what the Quickfire
  routine made of one thing I said, with the reading I asked for in it, named for the voice
  note's id, a lower-case UUID as the phone makes it.
  `quickfire-key` takes `quickfire-key-YYYY-wNN-<topic>.json`, a set's answers, named for its
  `set`, a later round's number with it.
  Anything else, an audio file's name included, is `422`.
- **Content type** `application/json` (parameters such as `charset` are ignored), and the body
  must be UTF-8 JSON with no byte-order mark.
- **Schema**: the top-level `schema` must be `some-ui.job-digest/1`, `some-ui.job-decisions/1`,
  `some-ui.job-scouts/1`, `some-ui.routine-scene/1`, `some-ui.routine-drama/1`, `some-ui.routine-run/1`,
  `some-ui.routine-opened/1`, `some-ui.leetype-session/1`, `some-ui.leetype-log/1`, `some-ui.voice-transcript/1`, `some-ui.routine-index/1`, `some-ui.reflection/1`, `some-ui.drama-prompt/1`, `some-ui.episode-note/1`, `some-ui.take-pickup/1`, `some-ui.take-picked/1`, `some-ui.snips/1`, `some-ui.deploy-wanted/1`, `some-ui.deploy-applied/1`, `some-ui.job-outcome/1` or `some-ui.quickfire-key/1` to match the folder (and `some-ui.drive-takes/1` for a list of Drive's takes in `brief`, `some-ui.rust-week/2` (or the earlier `/1`) for a week of Rust Rounds, `some-ui.rust-essay/1` for an essay's script, `some-ui.interview-week/2` (or the earlier `/1`) for a week of mock interview, `some-ui.interview-week/3` for a real step's mock session, `some-ui.interview-essay/1` for an interview essay's script, `some-ui.quickfire-set/1` for a week's Quickfire cards, `some-ui.cut-list/2` for a cards essay, `some-ui.reading/1` for an answer to something said in Quickfire, `some-ui.job-brief/4` (or the earlier `/3` and `/2`) for a next step's brief, `some-ui.job-application/1`, `some-ui.job-waiting/1`, `some-ui.job-step/1`, `some-ui.job-booking/1`, `some-ui.job-going-on/1`, `some-ui.job-ties/1` and `some-ui.job-suggestion/1` for the rest of the family of jobs events read from mail in `outcome`, `some-ui.rust-ask/1` for a Rust Rounds ask and `some-ui.rust-paste/1` for the paste it is
  about in `prompt`, and `some-ui.rust-answer/1` for the routine's answer to an ask in `brief`). The Worker checks that and nothing deeper, except for a transcript, an index, a reflection, a prompt, a note on an episode, a take ready for pickup, an answer to one, a snip list, a deploy ask, a deploy record, an outcome read from a reply, an application read from a confirmation, a reply that waits, a list of Drive's takes, a Quickfire set and its key, a cards essay's stamp and `shots`, an answer to something said in Quickfire, a week's `id`, which must be the name's (below), an interview week's question and card ids, and a next step's brief's `outcomeId` (the name's), outcome and top-level keys; the readers validate the full shape.
- **A scene** is `{"schema":"some-ui.routine-scene/1","answers":"<reflection>","title":"<the
  scene folder's name>","decks":[<read-aloud deck>,<lens deck>]}`, each deck exactly as the
  phone's word set check takes it. **A drama** is `{"schema":"some-ui.routine-drama/1",
  "answers":"drama-<stamp>","tree":<the drama, as the phone's scene check takes it>}`. **A run**
  is `{"schema":"some-ui.routine-run/1","routine","startedAt","finishedAt",
  "outcome":"done"|"partly"|"stopped","found":{…},"added":[{"folder","name","title"}],
  "problems":["<a plain sentence>"]}`: what that run found, the files it put, and what it could
  not do. `routine` names the routine, as the file's name does, and decides what `found` counts:
  the reflections routine's (`{"reflections","prompts"}`, read by Topik's
  `adapter/routine-runs`) or the jobs routine's (`{"postings","scouts","decisions"}`, its
  `added` today's `brief`; `@some-ui/job-desk`'s `JobsRunSchema`, `ROUTINE.md` §9). The
  reflections routine's also carries `"voice":{"waiting","missed","unread"}`, what became of the
  voice notes in what it found, and `"spoken":{"answered","left"}`, what became of the reflections
  with nothing written (topik's `ROUTINE.md`, step 12), and, when there
  are any to name, `"answeredInDrive":{"asOf","bases"}`, the groups of home's index that
  answered Drive reflection files hold all of, which home then stops listing. Each reader
  leaves out the other routine's runs. **An opened
  filing** is `{"schema":"some-ui.routine-opened/1","opened":["scene/<name>","drama/<name>"],
  "at"}`: every lesson the phone had opened when it filed, and those the owner's other phones had, of
  the last 30 days' lessons, as home joins what each phone tells it
  (paulgsc/server `PUT /routine/opened`). **A LeetType session** is
  `{"schema":"some-ui.leetype-session/1","file":<the session file, as the phone's session-file
  check takes it>}`: the file itself has no `schema` key, so it travels wrapped. **A LeetType
  log** is `{"schema":"some-ui.leetype-log/1","session","file","events":[<every event of the
  session, as home holds it>]}`: the events in their home form (paulgsc/server
  `docs/identity.md` invariant 18), so no spoken answer's ticks, nothing said or typed, and no
  audio. **A transcript** is `{"schema":"some-ui.voice-transcript/1","note","of","ref","at",
  "text","language","model","heardAt","words","verdict"}`: the note's phone id (the id in its exported file name,
  `<base>_voice-<at>-<id>`, in a Jobs voice entry, and in a drama prompt's `notes` line), what
  it belongs to (`of` is `reflection` with `ref` its session, `jobs` with the pick or scout, `scene` with the drama prompt's
  stamp, `studio` with a Studio take's `<project>:<shot>:<take>`, or an idea answer's `idea:<idea>:<question>`, or `rust-round` with a Rust Rounds card's `<round>:<card>`, or `<round>:<card>:<note>` on a refine card, naming the earlier note, or `interview` with an interview week's `<week>:<question>`, or `<week>:read:<card>` for a teleprompter read, or `quickfire` with a Quickfire card's `<set>:<card>`), when it was recorded, what home heard, the language heard (Whisper's code, `en` or
  `ko`), the model that heard it, and when; and `words`, each word heard as
  `{"text","startMs","endMs","p","language"}`: its time in milliseconds from the note's start,
  how sure the model was of it, 0 to 1, and the language it was heard in (Whisper's code).
  `p` and `language` are left out where home has none for the word; a word's text has no
  length cap, since Whisper's word runs to the next space. `words` may be absent (a transcript
  filed before it was carried), holds at most 12,000 words, and takes no other key per word. `verdict`
  is what home made of the transcript (HEARD1, paulgsc/server#908), as
  `voice_repo::verdict::Verdict` serialises it: `{"kind","reasons","rule","signals"}`, `kind` one
  of `heard`, `garbled`, `nothing_said` or `failed`, `reasons` short words (`low_confidence`,
  `deadline`), `rule` the thresholds' name (`heard-1`), and `signals` `null` or the eleven
  numbers and languages it was judged on: `speechMs` whole milliseconds, each other number
  `null` where home kept none, the detected `language` `""` where it kept none, and
  `expectedLanguage` `null` for a kind said in no one language. Every key is required and no other is taken.
  `verdict` is `null` for a transcript kept before verdicts were, and may be absent. A note of any
  kind that home found silent (`nothing_said`) or never heard (`failed`) is filed with `text` `""`, `language`
  `null` and `words` empty, so the routine that waits for it stops (C2956); any other transcript
  needs text and a language. **A note said with Speak** (paulgsc/some-ui#4724) goes to `spoken` as
  `spoken-<note id>-<n>.json`, a transcript's shape with `of` `soundbite` and `ref` what was on the
  screen it was said on, its wing first (`jobs:company:<ask>`). One home found silent or couldn't hear is for
  nobody, so it isn't taken. It may carry `about`, what the owner said it is:
  `this`, what was on the screen, or `app`, the app itself; it is left out while they haven't
  said, and no other kind takes it. Its `ref` starts with the wing it was begun in; one begun in
  Jobs and talked on into Self or Clock names that first
  (`self:over:jobs:company:<ask>`), since what was said there is theirs too (C3206). One begun in `practice`, `studio`, `jobs` or `cast`
  is taken either way; one begun in `self`, `clock`, `start` or `settings` is taken only as `app`,
  and a `ref` that starts with none of these is refused, so what was said there stays home (C3205).
  What the owner says after home filed it goes again under the note's next `<n>`, the same words
  with the new `about`. One of `self`'s kind said to be `app` and then not is taken back the same
  way, as `this` with no words and a `null` verdict: the newest `<n>` is the one to go by.
  `src/__tests__/fixtures/home-mailbox-bodies.snapshot.json` holds
  one body of each shape home's mailbox pass puts, and every one must be taken (MB7). Unlike the other folders, the Worker holds this
  shape itself, because the one thing a transcript must never be is audio: a body with any
  other key is `422`, a name that does not carry the body's `note` is `422`, and so is a body
  that carries audio or names a Drive file, with the reason (`a transcript carries no audio` or
  `a transcript names no Drive file`). That catches an extra key that names audio, bytes or
  base64, or a Drive or file id; and, anywhere in the body's text as sent (a key given twice
  included), a `data:<type>/<subtype>` URI, a Drive link, or a run of 256 or more base64
  characters once line breaks are taken out, longer than any id a transcript holds and longer
  than any word of speech. It cannot catch audio spelled some other way (a `\u`-escaped
  `data:`, say), or a bare Drive id in any field, which looks like any other id. **An index**
  is home's bookkeeping for one routine, deterministic from what home holds (paulgsc/server
  `mailbox::index`, paulgsc/server#509): the same rows give the same bytes, and home keeps no
  copy. Home puts a new one only when something it counts arrives or a moment the index
  carries passes (for the Jobs index, an open pick lapsing): a new day alone moves nothing
  else, so a day with neither puts none. Its `routine` names the routine, as the file's
  name does: `jobs`, `reflections`, `call`, `rust`, `interview` or `quickfire`, or `phones` for the phones' note,
  which no routine reads. The Worker holds every index to its routine's keys and
  no other, a name that carries the body's `routine`, and no audio or Drive link, by the same
  tests as a transcript, each refusal with its reason (`an index carries no audio` or
  `an index names no Drive file`). The Jobs index is
  `{"schema":"some-ui.routine-index/1","routine":"jobs","day","validThrough","asOf","from","skipped","queue","new","notes","picked","applications","suggestions"}`:
  `day`, the day in America/Los_Angeles home computed it on; `validThrough`, the last day its
  queue holds with nothing new arriving (the day before the first open pick no decision answers
  would lapse), or `null` when no open pick can lapse, so it stands from `day` through
  `validThrough`; `asOf`, when home last took in something it
  counts, or `null`; `from`, every digest, decisions and scouts file it was computed from, by
  name, and which of those decisions and scouts files came from the routine's backfill rather
  than from the phone (`{"digests","decisions","scout","backfill"}`); `skipped`, those that do not read as their schema;
  `queue`, as `@some-ui/job-desk`'s `queueOf` and `freeSlots` give it on `day`
  (`{"open":[{"day","pickId","track","fingerprint","title","company","applyUrl"}],"lapsed":[…],"free":{"software","adjacent"}}`);
  `new`, each decisions and scouts file no digest names in `read`, with the entries in it that a
  file some digest read already carried (`{"decisions":[{"name","repeats"}],"scout":[{"name","answered"}]}`);
  `notes`, each voice note a file names that no digest lists in `notesDone`, with the phone's id
  for it and the name and SHA-256 of its newest transcript here (`[{"file","in","note","transcript"}]`);
  `picked`, every posting a digest picked or a decisions file names, by fingerprint;
  `suggestions` (paulgsc/some-ui#4721), each job a board suggested that the run has yet to settle,
  as its file gives it (`[{"id","company","title","location","pay","board","on"}]`, exactly those
  keys, each held as in the file); and
  `applications` (paulgsc/some-ui#4295), what I applied to lately and how each went, as home
  works it out from every decisions file it holds, so a routine doesn't need the files the
  mailbox has archived
  (`{"since","unread","picks","outcomes","answers","takenBack","calibration"}`). `since` is the
  first day its lists cover, 150 days back; `unread` names each decisions file shared since then
  that home couldn't count whole. From `since` on: each pick any file took
  (`{"day","pickId","fingerprint","decision","result","posting"}`: the decision that stands,
  the result its debrief gave or `null`, and its `{"company","title","location"}`, or `null`
  when home can't read its digest), each outcome I recorded and didn't take back
  (`{"id","fingerprint","event","on"}`, in the order I shared them, so of two on one day the
  later stands), and the answer that stands for each next step
  (`{"id","outcomeId","at","answer","on"}`). For good: `takenBack`, the id of each outcome read
  from mail that I took back. And `calibration`, how the scores did over the whole record, with
  no job named (`{"track","score","tenth","sent","heard"}`: of the applications whose `fit` or
  `odds` fell in that tenth, how many were sent, and how many had each outcome). `picks` is no list of every company I applied to: `picked`, above, names every one a digest picked or a decisions file named, for good, and the `outcome` folder's `applied-…` files the rest. The Worker
  holds each entry to exactly those keys, each id, name and posting's part to its shape (a part
  is one line of at most 300 characters, and a fingerprint is three of them) and every other word to a closed set, so the only text one takes is a posting's company, title and place, and no key in it is for a note, a reason or a debrief of mine (it reads the parsed body, so a key given twice counts by its last value; home writes each once). A home from before either sends an index without `applications`
  or `suggestions`, which the Worker takes.
  `packages/job-desk/ROUTINE.md` says how the morning run reads it, `packages/job-desk/MAIL.md`
  how the mail pass does, and the interview week's daily run reads its `applications`. The Worker holds it to a `day`
  that is a calendar day (`YYYY-MM-DD`, and `2026-02-30` is not one), a `validThrough` that is
  a calendar day no earlier than `day` or `null`, an `asOf` that is an instant or `null`,
  `from`, `queue` and `new` objects, and `skipped`, `notes` and `picked` lists. Nothing in it
  is audio or points at audio: notes are named by their file name and id, and transcripts by
  their name here.
  The reflections index is
  `{"schema":"some-ui.routine-index/1","routine":"reflections","asOf","validUntil","skipped","answered","words","recent","unopened","reflections","prompts"}`
  (paulgsc/server `mailbox::index::reflections`): `asOf`, when home last took in something
  it counts, or `null`; `validUntil`, the first moment still to come at which it would say
  something else with nothing new arriving (a group of reflections settling two hours after
  its newest, a voice note's two-day wait ending, a lesson leaving the unopened window), or
  `null` when none is, so it stands until then; `skipped`, the files it could not read as
  their schema; `answered`, the bases its scenes answer and the prompts its dramas answer
  (`{"scenes","dramas"}`); `words`, every word id its scenes' decks use with its dictionary
  form (`[{"id","lemma"}]`); `recent`, the latest three scenes, newest first
  (`[{"name","answers","title","level","genre"}]`); `unopened`, how many of the routine's
  lessons wait unopened and which, and the list of opened lessons it went by
  (`{"count","lessons","opened"}`); `reflections`, each group of reflections, written, spoken or both, no scene
  answers, newest first, with its notes (one with nothing written has `reflections` empty, and is
  listed once home heard words in one of them; paulgsc/some-ui#4415)
  (`[{"base","session","day","reflections","newestAt","settled","notes":[{"note","transcript"}],"voice":{"state","since","until"}}]`);
  and `prompts`, each drama prompt no drama answers, oldest first
  (`[{"name","prompt","notes":[{"file","note","transcript"}],"voice":{…}}]`).
  `packages/ui/topik/ROUTINE.md` says how the routine reads it. The Worker holds it to an
  `asOf` that is an instant or `null`, a `validUntil` that is an instant later than `asOf` or
  `null`, `answered` and `unopened` objects, and `skipped`, `words`, `recent`, `reflections`
  and `prompts` lists. It carries no reflection's, prompt's or transcript's words:
  reflections and prompts are named by their names here and ids, notes by their ids, and
  transcripts by their name here.
  The weekly call's index is
  `{"schema":"some-ui.routine-index/1","routine":"call","asOf","held":[{"from","to","sha256"}]}`
  (paulgsc/server `mailbox::index::call`, paulgsc/some-ui#2635): `asOf`, when home last took a
  week of the call from `paulgsc/testing`, and `held`, every week home holds, newest first, by its
  first and last day and the SHA-256 of the bytes home keeps. Home puts it only when it takes a
  new week, and none before it holds one. The call's routine reads it to let a week leave
  `paulgsc/testing` only once home holds that week, byte for byte
  (`packages/video-render/CALL-ROUTINE.md`, step 6), so the Worker holds it to more than its
  keys: an `asOf` that is an instant, and a `held` list whose every week has exactly `from`,
  `to` and `sha256`, two calendar days with `to` no earlier than `from`, a SHA-256 in lower-case
  hex, and a `from` no other week in the list has. It carries no week's words.
  The Rust Rounds index is
  `{"schema":"some-ui.routine-index/1","routine":"rust","asOf","weeks":[<record>…]}`
  (RR18, paulgsc/some-ui#2693; the owner's choice A, 2026-11-11): `weeks`, every week among the
  newest four home holds that is past its deadline, newest first, each exactly as
  `GET /rust-weeks/:id/record` gives it (paulgsc/server `handlers/rust_week_record.rs`), its
  final send (or `null` when nothing was sent by the deadline), each ticket answered or not with
  its take's note id and, from RR24 (#3248), each speak-to point answered by a take of its own
  (`points`), and the errors pasted that week; `asOf`, the latest moment among those
  weeks' deadlines and what reached home of them, or `null` with no week. The Monday routine
  writes each week's essay from this record, never from a draft
  (`packages/ui/rust-rounds/ROUTINE.md`). The Worker holds it to an `asOf` that is an instant
  or `null`, and a `weeks` list whose every week is an object with a `week` id like `2026-w46`
  that no other week in the list has, `closed` true, a `sent` that is `null` or an object
  whose `draft` is false, and `tickets` and `pastes` lists. A pasted error is the owner's own
  text: a linker's symbol in one can run past 256 base64-like characters, so the scan for
  encoded bytes reads the body less each paste's text where it stands as a `"text"` value, as
  `JSON.stringify` writes it (the same string under any other key, or written any other way,
  stays in and is scanned), and each paste's text
  is held instead to at most 20,000 characters (home's own cap) with no `data:` URI and no
  Drive link. It carries the pasted errors' text and the takes' note ids, never what was
  said: that is the `transcript` folder's.
  The interview week's index is
  `{"schema":"some-ui.routine-index/1","routine":"interview","asOf","weeks":[<record>…]}`
  (IW4, paulgsc/some-ui#2935): the same keys and the same choice of weeks, each exactly as
  `GET /interview-weeks/:id/record` gives it (paulgsc/server `routes/interview_weeks.rs`), its
  final send (or `null`), each question answered or not and each card read or not with its
  take's note id. The essay routine (IW6) writes from this record, never from a draft. The
  Worker holds it as it holds the Rust Rounds index, with `questions`, `cards`, `unanswered`
  and `unread` lists in place of `tickets` and `pastes`. It carries no text the owner typed, so
  the whole body is scanned for encoded bytes.
  Quickfire's index is
  `{"schema":"some-ui.routine-index/1","routine":"quickfire","asOf","sets":[<record>…]}`
  (paulgsc/some-ui#4472): `sets`, those among the newest home holds that are past their week or
  have a pick, each exactly as `GET /quickfire-sets/:id/record` gives it, with each card's picks and the note ids
  of what was said on it. The routine joins it with the set's key (`quickfire-key`) to write the
  week's essay, and writes a topic's next round once its last has a pick on every card
  (paulgsc/some-ui#4696). The Worker holds it to an `asOf` that is an instant or `null`, and a `sets` list
  whose every set has a `set` id no other in the list has, `closed` true or false, no key but `set`,
  `opens`, `due`, `closed` and `cards`, and `cards` that each have `picks` and `takes` lists. Home's
  record carries no answer; the Worker holds a set's own keys here, not its cards'.
  The phones' note is
  `{"schema":"some-ui.routine-index/1","routine":"phones","home","phones":[{"phone","build"}],"recordings":{"<kind>":{"held","waiting","refused"}}}`
  (paulgsc/some-ui#4345): `home`, the commit home runs; `phones`, each phone paired with home, by
  its number alone (1, 2 and so on, in order), and the commit its app was built from, or `null`
  when it hasn't said; and `recordings`, for each kind of voice note, how many home holds, how
  many still wait on a phone, and how many home refused and a phone still keeps, all phones
  together. No routine reads it: it is there so a session that can't reach home can see what the
  phones and home are running, and whether something is stuck. Home puts it when it changes.
  Versions and counts are all I agreed to, so the Worker refuses every other key at any depth, a
  phone's name, a day or a moment included. It holds each version to a commit's 40 hex digits (a
  phone's may be `null`), the phones to at most 32, each kind to those home keeps (a new kind
  needs a deploy here first), and each count to a whole number from 0. And since it keeps the
  bytes as sent, it takes them only as `JSON.stringify` writes that body, with no key given twice.
- **A Quickfire set** is `{"schema":"some-ui.quickfire-set/1","id","topic","by","opens","due","cards"}`,
  each card its `kind`, `id`, `question`, `choices` and, where it has them, `code`, `subject` and
  `level` (`packages/ui/interview-week/src/lib/quickfire`). It must never say which choice is
  right, so the Worker refuses any other key at any depth, a value that isn't text, a kind,
  subject, level, language or topic it doesn't know, an `opens` or
  `due` that is no instant, a `by` that is no routine's name (`claude-routine`), cards not numbered `q1` on, choices not
  lettered `A` on, no cards, and bytes other than `JSON.stringify` writes for the body (with no
  indent, or two spaces and a last newline), so no key is given twice. The words of a question, a
  choice or the code can't be checked for a hint. **A key** is
  `{"schema":"some-ui.quickfire-key/1","set","answers"}`, those three keys only, with at least one
  answer; the routine holds the rest. Either is refused for audio or a Drive link, by the
  transcript's tests.
- **An answer to something said in Quickfire** is
  `{"schema":"some-ui.reading/1","note","ref","at","outcome"}`: the voice note's id, which the
  name carries, what it was said for (a transcript's `ref`), and when it was answered. `outcome`
  is `written`, with `about` (a few words on what was asked for) and `page`; `refused`, one asked
  for that can't be made, with `about` and `why`; or `none`, none asked for, with none of the
  three. `page` is its `title`, `covers` and `blocks`, at least one, each a `kind` with that
  kind's texts, all of them: `heading`, `text`, `item` and `law` (`text`), `definition`
  (`term`, `text`), `code` (`language`, `text`, `outcome`, `output`) and `source` (`url`,
  `version`, `says`). `about`, `why`, `title` and `covers` are each one line of at most 200
  characters. The Worker refuses any other key, at any depth, half an emoji, bytes other than
  `JSON.stringify` writes for the body (as a Quickfire set's), and audio or a Drive link by the
  transcript's tests, so a program or its output with a `data:` address or 256 letters, digits
  or any of `+/=_-` in a row, line breaks aside, is refused too. It can't tell whether a line quotes what I said,
  which the routine leaves out. An answer is never corrected: one that misread me is put right
  by my saying it again, which is another note.
- **A written reflection** is `{"schema":"some-ui.reflection/1","reflection","session","at","text"}`:
  the phone's id for it (which the name carries), the session it is about (the phone's id for
  it, as a reflection transcript's `ref` names it), when it was written, and the typed line.
  That is the routine's minimum (paulgsc/some-ui#2174, decision D2): no answer to the one-tap
  questions, no time into the session, no session name, no audio. The Worker holds this shape
  itself, as it holds a transcript's: every key is required, any other key is `422`
  (`a reflection carries no audio: a spoken one goes as its transcript` when it names audio,
  `a reflection names no Drive file` when it names Drive), a name that does not carry the
  body's `reflection` is `422`, and so is a body whose text as sent carries a `data:` URI, a
  Drive link or a run of 256 or more base64 characters, by the transcript's tests.
- **A drama prompt** is `{"schema":"some-ui.drama-prompt/1","prompt","text"}`: the prompt's
  stamp (`drama-YYYYMMDDTHHMMSSmmmZ`, which the name carries) and the next scene's prompt as
  the phone wrote it, the markdown a Drive share carried as `drama-<stamp>.prompt.md`: the
  note for an agent, the line naming each scene note's id, and the tree prompt with its
  request and the last drama. That is the routine's minimum (paulgsc/some-ui#2174, decision
  D2): no audio and no Drive link. A scene note is named by its id only; what home heard in
  it is its `transcript`. The Worker holds this shape itself, as it holds a reflection's:
  every key is required, and any other key is `422`. One that names audio is refused with
  `a prompt carries no audio: its scene notes go as their transcripts`, and one that names
  Drive with `a prompt names no Drive file`. A name that does not carry the body's `prompt` is `422`, and so is a body whose text
  as sent carries a `data:` URI, a Drive link or a run of 256 or more base64 characters, by
  the transcript's tests. A prompt is about 40 KB today, most of it the tree prompt; home
  takes one of at most 256 KiB of text, so a file is well under the cap.
- **The paste a `try` ask is about** is `{"schema":"some-ui.rust-paste/1","prompt","ref","text"}`
  (C2564): the ask's stamp, which the name carries; the paste's line, `<week>:PASTE:<at>`; and
  its text as the phone kept it, 1 to 20 000 characters. A paste goes through the same audio
  check as every body, so one holding a run of 256 or more base64-like characters (a long
  hash, say) is refused as audio; the routine then reads the ask as waiting on its paste.
  Home puts it with the ask, so the
  routine reads a paste of a week still open, whose record `pnpm monday pull` doesn't have yet.
  Every key is required, and any other key is `422`, as is a name that does not carry
  `prompt` and a `prompt` that is no moment on the calendar.
- **The routine's answer to a Rust Rounds ask** is
  `{"schema":"some-ui.rust-answer/1","prompt","at","outcome","reply"?,"note"?}` (C2564): the ask's stamp,
  whose digits the name carries; when the routine answered; and what came of it, `folded` (a
  week revised, for `focus`), `listed` (commands to try, for `try`), `replied` (a reflection
  answered, for `reading`) or `refused` (an ask it
  refused as malformed or can give no answer to, so home stops starting it for one), with an optional `note` of one line, at most 200
  characters. `reply` is there exactly when the outcome is `replied` (C2755): 1 to 6
  paragraphs, each one line of text (no line break or tab, no space at either end), at most 4096
  bytes of UTF-8 in all. As in every body, a run of 256 or more base64-like characters is refused
  as audio, and a Drive link is refused. The Worker checks the
  answer alone, not which kind of ask it answers. The routine puts it last, once the ask is answered; home's pass lists `brief`
  every time, so it stops starting the routine for that ask (paulgsc/server#1584). Any other
  key is `422`, as is a `prompt` that is no moment on the calendar.
- **A Rust Rounds ask** is `{"schema":"some-ui.rust-ask/1","prompt","ask","due","ref"}`
  (C2561): its stamp (`rust-YYYYMMDDTHHMMSSmmmZ`, which the name carries), what it asks of the
  routine (`try`: commands to test each guess a chat brought back, RR36; `focus`: a focus to
  fold into the week, RR34; `reading`: a reply to a reflection said on a reading, RR40
  [paulgsc/some-ui#4156](https://github.com/paulgsc/some-ui/issues/4156)), when it is due (an instant: now, or the moment the owner chose),
  and `ref`, the id of the record home keeps that it is about (1 to 200 letters, digits or
  `_.:-`): for `try`, the paste that brought the chat's words back, `<week>:PASTE:<at>` as its
  take's ref names it (RR33's C2551); for `focus`, the focus take's; for `reading`, the reflection's,
  `<week>:<ticket>:reading:<n>:<at>`. It carries no copy of that record or of anything the owner said: the routine reads
  the record by its id. Every key is required, and any other key is `422`, as is a name that
  does not carry the body's `prompt`, a `due` before the stamp's moment or on a day the calendar
  lacks, and a `due` more than 28 days after the stamp's moment: home
  archives a `prompt` file 30 days after it is put, and the routine cannot ask one back, so an
  ask due later would leave before the routine saw it. Home puts it and archives it; the routine
  reads it and cannot ask it back, as for a drama prompt.
- **A note on an episode** is
  `{"schema":"some-ui.episode-note/1","note","feed","episode","atMs","categories","take","writtenAt"}`:
  the phone's id for the note (which the name carries), the feed (`call` or `playoff-delta`),
  the episode's key, the moment in it in whole milliseconds, what it is about (one or more of
  SFEED decision 7's set, final by decision 10, each once, in its order: `shallow`, `technical`,
  `missedIntuition`, `unsupported`, `tooLong`, `tooShort`, `textClipped`, `slideShakes`,
  `overlap`, `hardToRead`, `pacing`, `voice`, `musicLoud`, `subtitlesOff`), the spoken note's
  take id or `null`, and when it was written (paulgsc/some-ui#2745). What the owner said in a
  spoken note is that take's `transcript`, never this file. The Worker holds this shape
  itself, as it holds a reflection's: every key is required, and any other key is `422`. One
  that names audio is refused with `a note carries no audio: a spoken one goes as its take's
  transcript`, and one that names Drive with `a note names no Drive file`. A name that does not
  carry the body's `note` is `422`, and so is a body whose text as sent carries a `data:` URI, a
  Drive link or a run of 256 or more base64 characters, by the transcript's tests.
- **A take ready for pickup** is
  `{"schema":"some-ui.take-pickup/1","note","ref","heard","verdict","labels","readyAt","seq"}`
  (CONVEYOR3, #2875): the take's id (as its transcript's `note`), the shot it belongs to (as its
  transcript's `ref`, `<project>:<shot>:<take>`), what home heard in it (its newest transcript's
  text when home first files the pickup, so home files one only once it has heard the take),
  what home made of that hearing (`verdict`, as a transcript's, `null` for one heard before
  verdicts were), its labels as home keeps them
  from that move on (at most 8, each 1 to 32 printable characters with no space at either end,
  `[]` when it has none, never `null`), when it was moved to ready for pickup (the move's `at`, an instant) and that
  move's number on home (`seq`, from 1). A name holds one body for good, so home keeps the
  bytes it first put and sends those same bytes on any retry; a transcript heard later does
  not change a pickup already filed. Home puts one for each ready-for-pickup move, so the
  routine files only what the owner marked ready. The move's comment stays home, and so does
  the audio (owner, 2026-11-13, `docs/calls/C296.json`). The Worker holds this shape
  itself: every key is required, any other key (a `comment` included) is `422`, a name that does
  not carry the body's `note` and `seq` is `422`, and audio or a Drive file is refused by the
  transcript's tests, with `a take carries no audio: home keeps the audio` or `a take names no
  Drive file: home keeps the audio`.
- **An answer to a pickup** is
  `{"schema":"some-ui.take-picked/1","note","seq","issue"}`: the take and the move it answers,
  as the pickup's name carries them, and the issue the routine filed the take as,
  `<owner>/<repo>#<n>` as home's `POST /voice-notes/:id/station` reads one. Home records the
  take as picked up with that issue only while the take's newest move is still that `seq` at
  ready for pickup, and otherwise skips it, as it skips any stale move. The Worker holds it to
  those keys and no other, a name that carries the body's `note` and `seq`, and an `issue` of
  that form.
- **A snip list** is a capture's own `manifest.json`, as home fetched it with its bundle and
  without its whitespace, which home leaves out (the bundle writes it indented) (`docs/snips.md` at the repo's root, "The bundle"):
  `{"schema":"some-ui.snips/1","appVersion","commit","run","frozenAt","data":"sample","snips":[…],"unreached":[…]}`.
  Home puts one for each bundle it fetches, so the routine can name a snip by its `id` and
  `commit` in an essay (SNIPS2's fourth step, #3116), and it puts the newest captures too: of
  Snips Capture's five newest successful runs, on any branch, it lists one not yet listed in each
  pass that fetched nothing for an essay (`docs/calls/C2540.json`, paulgsc/server#1563). The same run's
  bundle fetched again is the same list, so it adds nothing. A run attempted again keeps its id;
  if its second attempt's list differs, the put is `409` and home keeps the first. A list is
  about 1 to 2 KB a snip without whitespace (a web snip names its parts' boxes), so the 1 MiB
  cap holds about 500 snips; a capture past that is refused (`413`), and home says so. A list carries records and never
  a picture (owner, 2026-11-17, #3114: "the routine never sees images, only metadata"), and
  the Worker holds that itself: only those keys, a name that carries the body's `commit` and
  the run its `run` names (`https://github.com/<owner>/<repo>/actions/runs/<id>`),
  `data` of `sample`, each snip once by its `id` with only its record's keys
  (`SnipRecordSchema` in `@some-ui/video-render`), and each `image` and `recording` only
  `{"name","kind","bytes","sha256"}`, the `image` a `png` and the `recording` an `mp4` or
  `webm`, each with its size and SHA-256. A key beyond those that names a picture, audio or bytes,
  in the list, a snip's record or a file, a `data:` URI or a run of 256 or more base64 characters anywhere is
  refused with `a snip list carries no picture: a capture makes it again`. The owner's marks on
  a snip are not in it: they are home's, kept by the snip's id (SNIPS3).
- **A deploy ask** is
  `{"schema":"some-ui.deploy-wanted/1","serial","commit","askedAt","by"}`: the release's serial
  (a whole number from 1, the name's), the paulgsc/server `main` commit that carries that
  `deploy/home/release.json` (40 lower-case hex digits), when it was asked (an instant) and who
  asked (1 to 64 letters, digits or `_.:-`). Every key is required and no other is taken, so an
  image, a digest or a command is `422` (`<key> is not part of a deploy ask`), and so is a body
  that carries a `data:` URI or a long base64 run (`a deploy ask names a release by its serial
  and commit, nothing else`). Home acts on it only as "The deploy relay" says.
- **A deploy record** is
  `{"schema":"some-ui.deploy-applied/1","serial","commit","at","outcome","reason"}`: the
  release the deploy tried (`main`'s current one, which for `refused` may not be the one an ask
  named), when the deploy ended, its `outcome` and, unless it is `ready`, why, in 1 to 500
  characters on one line with no space at either end. The outcome is `ready` (home serves it),
  `rolled-back` (it did not come up, and the release before it serves), `stuck` (it did not come
  up and nothing could be put back, so it needs the owner) or `refused` (nothing was replaced: an
  ask home did not act on, a pull or a set that failed). A `ready` record carries no `reason`. No other key is taken.
- **An outcome read from a reply** is
  `{"schema":"some-ui.job-outcome/1","id","fingerprint","outcome","on","sent","note"}`
  (`JobOutcomeSchema` in `@some-ui/job-desk`, which `src/outcome-shapes.ts` mirrors, since the
  Worker imports no workspace package): the event's id, which the name carries; the
  application's fingerprint, as the decisions file names it (three parts, each one line of at
  most 300 characters); one of the record's outcomes
  (`viewed`, `reply`, `screen`, `interview`, `offer`, `rejected`, `no-reply-30d`); the day the
  reply was sent in America/Los_Angeles and the instant in UTC; and a note of at most 200
  characters the run writes itself, which may be empty. No other key is taken, so the email's
  subject, text, sender and any person's name cannot ride along. The same reply read again is
  the same bytes, `200 unchanged`; read otherwise, `409`, and home keeps the first. One
  message is one event whatever its kind: the Worker keeps `outcome-`, `applied-`,
  `waiting-`, `going-on-` and `suggestion-` names apart, so a message put under two of them is two files here, and home
  refuses the second (`rewritten`), as it refuses an id it holds as another event; the mail
  pass never puts a message that has a file of any kind (`MAIL.md`), but for `ties-`, which is a
  second file of its message under an id of its own. The tests
  put job-desk's own `src/sample.outcome.json`.
- **An application read from a confirmation** is
  `{"schema":"some-ui.job-application/1","id","fingerprint","company","title","location","board","on","sent","note"}`
  (`JobApplicationSchema` in `@some-ui/job-desk`, mirrored in `src/outcome-shapes.ts`): the
  event's id, which the name carries; the posting's company, title and place as the
  confirmation names them, each 1 to 200 characters with no space at either end; their
  fingerprint, which must be job-desk's `fingerprint()` of the three (the Worker computes it
  again); the board (`indeed`, `linkedin`, `greenhouse`, `lever`, `ashby`, `workday` or
  `other`); the day and instant it was sent, as an outcome's; and the note `Applied, by email`.
  No other key is taken. The tests put job-desk's own `src/sample.application.json`.
- **A reply that waits** is
  `{"schema":"some-ui.job-waiting/1","id","company","outcome","on","sent","note"}`
  (`JobWaitingSchema` in `@some-ui/job-desk`, mirrored in `src/outcome-shapes.ts`): the event's
  id, which the name carries; the company, 1 to 200 characters; what it asks (`reply`,
  `screen`, `interview` or `offer`, never a rejection or a viewed); the day and instant it
  was sent; and a note of at most 200 characters. No title and no fingerprint: the pass could
  not name the application. The tests put job-desk's own `src/sample.waiting.json`.
- **A step settled from mail** is
  `{"schema":"some-ui.job-step/1","id","outcomeId","due","settled","on"?,"evidence"?}`
  (`JobStepSchema` in `@some-ui/job-desk`, mirrored in `src/outcome-shapes.ts`, JOBMAIL-ACT):
  `step-` and the reply's id, which the name carries; the reply's id; the day the step fell
  due; how it settled (`scheduled`, `done` or `lapsed`); what showed it (`booking` or `invite`
  for a scheduled step, `completed` for a done one, none for a lapse); and, on a scheduled step
  only, the day it is booked for. No word of any email.
- **A booking read from mail** is `{"schema":"some-ui.job-booking/1","id","outcomeId","sent","says","appointment"?}`
  (`JobBookingSchema` in `@some-ui/job-desk`, mirrored in `src/outcome-shapes.ts`,
  paulgsc/some-ui#4550): `booking-`, the ask's id and the message's, which the name carries; the
  ask's id; when Gmail received the message (its `internalDate`, to the second); and `booked` with its `appointment` (`at`, `mode`, `join`
  and `place`, each there, and null when not known or else as job-desk's `AppointmentSchema` takes it:
  a day with its time, a window's end and its IANA zone; `video`, `phone` or `in-person`; an `https` link;
  one line of at most 200 characters) or `cancelled` without one. One message, one
  file: the newest by `sent` stands. Of the email it holds the place's words and the joining link alone.
- **News that an application goes on** is `{"schema":"some-ui.job-going-on/1","id","fingerprint","on","sent"}`
  (`JobGoingOnSchema` in `@some-ui/job-desk`, mirrored in `src/outcome-shapes.ts`,
  paulgsc/some-ui#4607): the event's id, which the name carries; the application's fingerprint; and
  the day and instant it was sent, each as an outcome's. No word of the email. The tests put
  job-desk's own `src/sample.going-on.json`.
- **What ties an email to others** is
  `{"schema":"some-ui.job-ties/1","id","on","sent","role","cleaned","sender","ties"}` (`JobTiesSchema` in
  `@some-ui/job-desk`, mirrored in `src/outcome-shapes.ts`, paulgsc/some-ui#4720): `ties-` and the message's id,
  which the name carries; the day and instant it was sent; the job it names, 1 to 200 characters, or
  null; `cleaned`, 1, how each value was cleaned before its code was made; `sender`, null or the domain's
  code (`site`) and whether the domain reads like the company's name (`isLikeName`); and at most 12 `ties`,
  each a kind (`thread`, `meeting`, `link` or `posting`) and its `code`. A code is the first 16 hex digits
  of a SHA-256. Written as `JSON.stringify` writes it, each key once (on one line with
  no newline at its end, or indented by two spaces with one), so nothing rides in beside what it
  reads as. Of the email it holds the job's name alone; what a code doesn't hide, `C3179` says. Home doesn't take
  this kind yet, and refuses one for good, so the routine writes none until a home that does is released and a phone that reads it is installed, and stops while an older home runs. The tests put job-desk's own `src/sample.ties.json`.
- **A job a board suggested** is
  `{"schema":"some-ui.job-suggestion/1","id","company","title","location","pay","board","on","sent"}`
  (`JobSuggestionSchema` in `@some-ui/job-desk`, mirrored in `src/outcome-shapes.ts`,
  paulgsc/some-ui#4721): `mail-` and the Gmail message's id, then `-a2` to `-a9` for the email's others,
  which the name carries; the job's company, title and place
  as the email names them, and the board, each as an application's; its pay, `null` or sums and what
  they are for alone (`$120K–$150K a year`, `$60/hr`), by one closed pattern; and the day and instant it was
  sent. It is taken only as `JSON.stringify` writes it, since a key given twice would keep a value no check read. No link and no other word of the email. The tests put job-desk's own `src/sample.suggestion.json`.
- **A list of the takes Drive holds** is
  `{"schema":"some-ui.drive-takes/1","at","takes":[{"sha256"}]}`: when the build-journal
  session listed Drive's Build Journal takes folder (an instant, which the name carries to the
  second in UTC), and the SHA-256 of each recording it found there, in lower-case hex, each
  once, at most 10,000. That is all home needs to match a take it holds (paulgsc/server keeps
  each Studio take's SHA-256, ST25): no audio, no Drive file name, id or link, and no take's
  name or scene (owner, route a on paulgsc/some-ui#2401: "go with route a"). Home gets no
  Drive credential. An empty `takes` says Drive holds none. The Worker holds this shape itself,
  as it holds a reflection's: every key is required, any other key is `422` (`a list of takes
  carries no audio: Drive and home keep it` when it names audio or bytes, `a list of takes
  names no Drive file or link` when it names Drive or a file id), a take with any key but
  `sha256` is `422`, and so is a body whose text as sent carries a `data:` URI, a Drive link or
  a run of 256 or more base64 characters, by the transcript's tests, or that gives any key twice
  (`each key is given once`: `JSON.parse` keeps a repeated key's last value, so a first one, a
  Drive id say, would be kept unread). A list is about 78 bytes a take, so 10,000 takes stay
  under the cap.
- **Size**: at most 1,048,576 bytes. A declared `Content-Length` over that is refused before
  the body is read, and a body that declares nothing is cut off as it passes the cap. Real
  files are under 20 KB, except LeetType session files: Thread 1's first file is 30 KB
  for two rounds, and the ten-round draft was 140 KB. A Jobs index grows with what it names
  for good (`from` and `picked`: a file name or a fingerprint, tens of bytes, for every file
  and pick), so a few hundred bytes a day; its `applications` holds 150 days of them, at about
  300 bytes a pick and 150 an outcome or answer, and beyond that an id for each mail
  outcome I took back and at most forty rows of counts; only the latest is kept, and home puts none over
  the cap. A reflections index grows with the bases answered (tens of bytes each) and the
  distinct word ids the decks use (about 35 bytes each, a few new ones per scene), so about
  1 KB a day; the rest of it is bounded by what still waits. The call index grows by about
  100 bytes a week. The Rust Rounds index holds at most four weeks, a few KB each; a pasted
  error can add up to about 80 KB, and home drops the oldest weeks to stay under the cap.

## Limits

This runs on the Workers Free plan and D1 Free plan. Past a daily limit the plan fails the
operation; it does not bill (see MB4).

- Workers Free: 100,000 requests a day, 10 ms of CPU per request.
- D1 Free: 500 MB a database, 100,000 rows written and 5 million read a day, 2,000,000 bytes
  a row, 50 queries per invocation. Each request here uses at most five (an archive or a put
  back runs its statements as one batch, then reads why it changed nothing, when it did not). A receipt uses three,
  one more for every further 50 files live in `spoken`, and one for each earlier version of the note not read.
  Archiving keeps the database to the files of the last few months; at a few KB a day it
  would take decades to fill without it.
- Past a D1 daily limit its queries fail until 00:00 UTC; the Worker answers `503` for
  that time. The 07:52 Pacific run is far from that reset.
- D1 hands a BLOB back as an array of byte values, so reading a body near the 1 MiB cap costs
  CPU. I have not measured whether it fits in 10 ms; files are far below it in practice
  (the sizes are under "What a put must satisfy").

- The bell (above) is a SQLite-backed Durable Object, the only kind Workers Free takes, and
  it stores nothing. Durable Objects Free: 100,000 requests and 13,000 GB-s of duration a
  day. A connection is one Worker request and one Durable Object request; home's `ping` is
  answered without waking it, so it bills neither; a ring is one Durable Object request, and
  sending it is free. Measured on 2026-11-10 from the live database: 87 files reached a
  folder that rings in the 19 days from 2026-10-22, about 5 a day and 12 on the busiest, and
  no ask was open. With a few connections a day that is tens of requests against 100,000,
  and the bell is awake for milliseconds each time.

A missing or wrong token is answered before any query runs, so a request without a token does
not spend D1 quota. Opening the bell runs no query at all.

## Gray-area invariants

Each is written for review, one hunk at a time (`REVIEW.md`; `CLAUDE.md`, "Gray-area
invariants"). One line of each is in the doc comment of the module that holds its fact: MB2's
in `src/roles.ts`, `src/authenticate.ts`, `src/folders.ts`, `src/stays.ts`, `src/receipts.ts`, `src/shapes.ts`, `src/spoken-shapes.ts`, `src/deploy-shapes.ts`, `src/routes.ts` and
`src/core.ts`; MB3's in `src/authenticate.ts`; MB4's in `src/core.ts`; MB5's in `src/store.ts`
and `src/archiving.ts`; MB6's in `src/ring.ts` and `src/core.ts`; MB7's in `src/shapes.ts` and
`src/index-shapes.ts`. The sections below say how each was checked when this workspace landed.

**MB1 (retired): An item never changes, and leaves `item` only into `archived`.**

- _Claim:_ in `apps/mailbox`, no source file or migration updates or replaces an `item` row;
  the only statement that deletes one is the archive's, which names only items whose row
  `archived` already holds with the SHA-256 the request named in `If-Match`; and an archived
  name never takes other bytes. The adapter writes `item` with an `INSERT … ON CONFLICT
  (folder, name) DO NOTHING` (a put adds nothing under an archived name, in the same
  statement) and that `DELETE`. `item` carries three triggers: `BEFORE UPDATE` aborts;
  `item_leaves_only_into_archived` aborts a `DELETE` unless `archived` holds a row with the
  item's `seq`, folder, name and SHA-256; `item_keeps_an_archived_name` aborts an `INSERT`
  of other bytes under an archived name. `archived` and `restored` carry triggers that abort
  every `UPDATE` and `DELETE`. The only other delete is of an answered ask in `wanted`, and
  the only insert into `archived` is the archive's.
- _Falsified by_ a hunk that drops, renames or weakens any of those triggers (a later
  migration that drops a trigger or one of the tables included, other than `0003_folders.sql`'s
  rebuild, which recreates them); that deletes or moves the
  migrations that create them, or changes `migrations_dir` in `wrangler.jsonc` so they no
  longer apply; that adds an `UPDATE`, `INSERT OR REPLACE`, `REPLACE INTO` or
  `ON CONFLICT … DO UPDATE` against `item`, `archived` or `restored`, a `DELETE` other than
  the two in `store.ts`, or an `INSERT INTO archived` other than `ARCHIVE_SQL`, anywhere in
  `src/` or `migrations/`; that changes `put`'s `INSERT_SQL` away from `DO NOTHING` or drops
  its `NOT EXISTS (… archived …)` condition; that drops the `sha256 = ?3` condition from
  `ARCHIVE_SQL` or `DROP_BYTES_SQL`, drops the latter's `seq IN (SELECT seq FROM archived …)`,
  or runs the two outside one batch; that lets `archive` in `core.ts` pass anything but the
  `If-Match` hash as that SHA-256; that rebuilds `item` again other than as `0003_folders.sql`
  does (every row and seq copied, the sequence carried past every archived seq, all three
  triggers recreated in the same migration); or that deletes or loosens the trigger cases, the
  rebuild test or the scan in `__tests__/store.test.ts`.
- _Scope:_ `apps/mailbox`.
- _Why not enforced:_ the triggers and `store.test.ts` enforce `UPDATE` and `DELETE` (each case
  fails if its trigger is removed). They do **not** enforce `INSERT OR REPLACE`: SQLite runs the
  delete trigger for the row a `REPLACE` removes only when `recursive_triggers` is on, and it is
  off by default. I checked this on SQLite 3.49.1 through sql.js: `INSERT OR REPLACE` replaced
  the row (seq 1 became 2, the hash changed) and neither trigger fired. I have not checked
  D1 itself. So in the database the `REPLACE` half rests on this falsifier. In the code, a
  test in `store.test.ts` scans the comment-stripped `src/*.ts` and every migration for those
  statements and for a dropped trigger; it cannot see SQL built at run time or typed into
  Cloudflare's dashboard, and a type cannot see SQL at all. Closing it in the database would take a `BEFORE INSERT`
  guard on every held name and a `put` that reads before it writes, which changes the table's
  design (`item_keeps_an_archived_name` guards archived names only). The owner
  chose to leave the gap (2026-10-21) rather than add that guard, so a hunk that adds a
  `REPLACE` is what a reviewer is watching for, and it is a violation if one lands.
- _Checked at landing:_ the only SQL in `src/` is the one `INSERT … DO NOTHING` and four
  `SELECT`s in `store.ts`; the words UPDATE, DELETE and REPLACE appear there only in comments.
  _Checked at the 2026-10-23 amendment (archiving, the owner's decision):_ `store.ts` has two
  `DELETE`s (the archive's on `item`, and an answered ask on `wanted`), no `UPDATE` or
  `REPLACE`, one `INSERT INTO archived` (`ARCHIVE_SQL`), and every `INSERT` is `DO NOTHING`
  or a plain insert into `restored`; each of the seven triggers has a case in
  `store.test.ts` that fails without it. _Checked at the rebuild (`0003_folders.sql`,
  2026-10-23):_ after every migration `item` has the same three triggers; the rebuild test
  keeps every row and seq and carries the sequence past archived seqs, with items live, with
  none live, and on a table never used; and workerd's D1 (`wrangler d1 migrations apply
  --local`) applied it with the same result. Remote D1 was not tried: if it refuses the
  `sqlite_sequence` update, the migration rolls back whole and nothing changes.
- _Retired:_ 2026-10-31, when the owner decided home's index is a view, not a record
  ([paulgsc/server#509](https://github.com/paulgsc/server/issues/509#issuecomment-6547096403)):
  an index now leaves `item` with no `archived` row once a newer one of its routine is live,
  so "only into `archived`" no longer holds. MB5 (below) carries the claim with that
  exception; everything MB1's checks found above still holds outside the `index` folder.

**MB5: An item never changes, and leaves `item` only into `archived`, or, in a view folder (home's index), once a newer one of its kind is live.**

- _Claim:_ in `apps/mailbox`, no source file or migration updates or replaces an `item` row;
  the only statements that delete one are the archive's, which names only items whose row
  `archived` already holds with the SHA-256 the request named in `If-Match`, and a view
  put's, which drops only the items of the put's folder and kind older than the newest
  (`DROP_OLDER_OF_KIND_SQL`, in the same batch as the put, for a folder `superseded` in `STAYS` only: today
  `index` alone, whose kind is its routine); and an archived name never takes
  other bytes. When an item may be archived is not part of this: from 30 days live, or once every
  run it is for has a row in `receipt` for its `seq` (`READ_AT`). The adapter writes `item` with an `INSERT … ON CONFLICT
  (folder, name) DO NOTHING` (a put adds nothing under an archived name, in the same
  statement) and those `DELETE`s. `item` carries three triggers: `BEFORE UPDATE` aborts;
  `item_leaves_only_into_archived` aborts a `DELETE` unless `archived` holds a row with the
  item's `seq`, folder, name and SHA-256, or the item is in `index` and a greater-named
  `index` item of the same routine (the name less its last 24 characters) is live;
  `item_keeps_an_archived_name` aborts an `INSERT`
  of other bytes under an archived name. `archived`, `restored` and `receipt` carry triggers that abort
  every `UPDATE` and `DELETE`. The only other delete is of an answered ask in `wanted`, and
  the only insert into `archived` is the archive's.
- _Falsified by_ a hunk that drops, renames or weakens any of those triggers (a later
  migration that drops a trigger or one of the tables included, other than `0003_folders.sql`'s
  rebuild, which recreates them, `0004_index_view.sql`, which recreates
  `item_leaves_only_into_archived` with the index's exception alone, and
  `0005_site_assets_view.sql`, which recreated it with the index's and the site's pictures'
  exceptions alone, and `0006_drop_site_assets_view.sql`, which recreates it with the index's
  exception alone again); that widens that exception past its folder or past items a newer one of
  the same kind outranks, or changes `DROP_OLDER_OF_KIND_SQL` likewise, runs it outside the
  put's batch, makes another folder `superseded` in `STAYS` or changes a stamp length there so it no longer matches
  the trigger's; that deletes or moves the
  migrations that create them, or changes `migrations_dir` in `wrangler.jsonc` so they no
  longer apply; that adds an `UPDATE`, `INSERT OR REPLACE`, `REPLACE INTO` or
  `ON CONFLICT … DO UPDATE` against `item`, `archived`, `restored` or `receipt`, a `DELETE` other than
  the three in `store.ts`, or an `INSERT INTO archived` other than `ARCHIVE_SQL`, anywhere in
  `src/` or `migrations/`; that changes `put`'s `INSERT_SQL` away from `DO NOTHING` or drops
  its `NOT EXISTS (… archived …)` condition; that drops the `sha256 = ?3` condition from
  `ARCHIVE_SQL` or `DROP_BYTES_SQL`, drops the latter's `seq IN (SELECT seq FROM archived …)`,
  or runs the two outside one batch; that lets `archive` in `archiving.ts` pass anything but the
  `If-Match` hash as that SHA-256; that rebuilds `item` again other than as `0003_folders.sql`
  does (every row and seq copied, the sequence carried past every archived seq, all three
  triggers recreated in the same migration); or that deletes or loosens the trigger cases, the
  rebuild test or the scan in `__tests__/store.test.ts`.
- _Scope:_ `apps/mailbox`.
- _Why not enforced:_ the triggers and `store.test.ts` enforce `UPDATE` and `DELETE` (each case
  fails if its trigger is removed). They do **not** enforce `INSERT OR REPLACE`: SQLite runs the
  delete trigger for the row a `REPLACE` removes only when `recursive_triggers` is on, and it is
  off by default. I checked this on SQLite 3.49.1 through sql.js: `INSERT OR REPLACE` replaced
  the row (seq 1 became 2, the hash changed) and neither trigger fired. I have not checked
  D1 itself. So in the database the `REPLACE` half rests on this falsifier. In the code, a
  test in `store.test.ts` scans the comment-stripped `src/*.ts` and every migration for those
  statements and for a dropped trigger; it cannot see SQL built at run time or typed into
  Cloudflare's dashboard, and a type cannot see SQL at all. Closing it in the database would take a `BEFORE INSERT`
  guard on every held name and a `put` that reads before it writes, which changes the table's
  design (`item_keeps_an_archived_name` guards archived names only). The owner
  chose to leave the gap (2026-10-21) rather than add that guard, so a hunk that adds a
  `REPLACE` is what a reviewer is watching for, and it is a violation if one lands.
- _Checked at landing (`0004_index_view.sql`, 2026-10-31, the owner's decision that the index
  is a view, not a record, [paulgsc/server#509](https://github.com/paulgsc/server/issues/509#issuecomment-6547096403)):_
  `store.ts` has three `DELETE`s (the archive's and `DROP_OLDER_INDEXES_SQL` on `item`, and an
  answered ask on `wanted`) and still no `UPDATE` or `REPLACE`; `DROP_OLDER_INDEXES_SQL`
  returns the names it drops, so a put learns it was superseded from its own batch; after
  every migration `item` has the same three triggers; `store.test.ts` has a trigger case that
  lets an index go only while a newer one of its routine is live, and runs the index put
  against the in-memory store and the adapter alike. The rest is as MB1's last check found it.
  _Checked at the site's pictures amendment (`0005_site_assets_view.sql`, C1071, the owner's
  "yes" on [#3415](https://github.com/paulgsc/some-ui/issues/3415) that home sends pictures of
  its dashboards to GitHub for the public site):_ `store.ts` still has three `DELETE`s, the
  index's now `DROP_OLDER_OF_KIND_SQL`, bound to the folder and its stamp length from `VIEWS`
  (`index` 24, `site-assets` 23), and run only when `isView(folder)`; the new trigger keeps the
  index's clause word for word and adds the pictures' with 23; `store.test.ts` has a trigger
  case that lets a picture go only while a newer one of its kind is live in `site-assets`
  (the same name in `brief` does not count), and runs the picture put against both stores.
  _Checked at the site's pictures' removal (`0006_drop_site_assets_view.sql`, the owner's
  comment on [#3401](https://github.com/paulgsc/some-ui/issues/3401), 2026-11-23, that a GitHub
  job draws the site's pictures from mock telemetry; it moves C1071):_ `VIEWS` holds `index`
  alone (24), and `store.ts` still has three `DELETE`s; 0006 recreates the trigger with the
  index's clause word for word as 0004 and 0005 have it and no other; after every migration
  `item` has the same three triggers; `store.test.ts`'s trigger case shows a `site-assets` item
  no longer leaves while a newer one of its kind is live, as a `brief` one never did, and its
  scan exempts 0006's drop as it does 0004's and 0005's.
  _Checked at the receipts' amendment (`0007_receipt.sql`, C3223; the owner's words of
  2027-01-01, above, "Archiving"):_ 0007 creates `receipt` and its two triggers and names no other
  table; `store.test.ts` applies it over a database with live, archived, restored and wanted
  rows and finds every row and the seven triggers before it as they were, and each of `item`'s three
  still aborting; `store.ts` still has three `DELETE`s; the archive still moves the row, names
  the bytes' SHA-256 and runs in one batch, and only its age condition gained the receipts; and
  `VIEWS` is now `STAYS`' `superseded` entry, `index` alone with 24.

**MB2: Roles.**

- _Claim:_ the `ROLES` table in `src/roles.ts` is the only place a token is mapped to what it
  may do, `listen` is `true` for `home` and only `home` (the bell, MBP1,
  [#2142](https://github.com/paulgsc/some-ui/issues/2142): "the bell is `home`'s only"), and
  it holds exactly three roles: `routine` (get every folder, put `brief`, `scene`,
  `drama`, `run`, `leetype`, `picked`, `deploy`, `outcome` and `quickfire-key`, ask every folder but `index`, `reflection`, `prompt`,
  `feedback`, `pickup`, `snips`, `deploy`, `deployed` and `outcome`, sign `spoken`), `home`
  (get `brief`, `scene`, `drama`, `run`, `leetype`, `picked`, `outcome` and `deploy`, put `decisions`, `scout`, `opened`,
  `leetype-log`, `transcript`, `spoken`, `index`, `reflection`, `prompt`, `feedback`, `pickup`, `snips` and `deployed`) and `archive` (get every folder, a key in
  `quickfire-key` only once its week is over (`isKeyOpen`), move every folder but `index`, `snips`,
  `deploy` and `deployed`). The owner's decisions: the roles and their first folders, 2026-10-23, and `scene` and `drama` the same day; `run` and
  `opened` 2026-10-24; `leetype` and `leetype-log` 2026-10-24 too; `transcript` 2026-10-25;
  `index` 2026-10-31, paulgsc/server#509, and kept out of `ask` and `move` the same day, since
  it is a view and not a record; `reflection` 2026-10-26, paulgsc/some-ui#2174 decision D2, and
  kept out of `ask` so home lists nothing of it while nothing is due; `prompt` the same day
  and decision, paulgsc/some-ui#2179, kept out of `ask` for the same reason; `feedback`
  2026-11-07, SFEED decision 6 on paulgsc/some-ui#2670, "home writes down what I say … the
  existing daily reflections routine files each as a pending issue", kept out of `ask` for the
  same reason; `pickup` and `picked` 2026-11-13, CONVEYOR3 #2875, the owner's decision that a take ready for pickup goes to the mailbox with its labels and its comment stays home (`C296`), `pickup` kept out of `ask` for the same reason; `snips` 2026-11-21, SNIPS2 #3116, the owner's
  decision of 2026-11-17 on #3114 that home publishes each snip's metadata, never an image, to the
  mailbox for the routine, kept out of `ask` and `move` by the owner's ruling of 2026-11-21 that
  home keeps no copy of what a capture can make again, `C946`; `site-assets` and the `pages` role
  2026-11-22, the owner's "yes" on #3415 that home sends pictures of its dashboards to GitHub for
  the public site, kept out of `ALL`, `ask` and `move` because the pictures are a view, C1071,
  and both removed 2026-11-23 when the owner moved that story, #3401, so a GitHub job draws the
  pictures from mock telemetry); `deploy` and `deployed` 2026-12-05, #3677, `C1701` (above, "The
  deploy relay"), kept out of `ask`, `move` and `HOME_READS`); `outcome` 2026-12-08, JOBMAIL
  #3789, the owner's story that the jobs run reads their email and records each reply as the
  job's status, kept out of `ask` because an outcome archived is one home holds, `C1894`; `quickfire-key`
  2026-12-29, #4469, the owner's words of 2026-12-28 that the phone "doesn't tell you whether it
  was right or not", in `RECORDS` and never in `HOME_READS`, so the `home` token reads no
  answer and `archive` none while its week runs, `C3031`; `spoken` 2027-01-01, #4724, the notes
  the owner's "yes, send the words" let go (`C3205`), in a folder of their own so that each can leave
  once it is read (`C3223`, `C3224`), and the routine alone signs that it has, each run for itself and only for the live copy of a file that is for it).
  The routine's `brief` also takes its one-time backfill: a Jobs decisions or
  scouts file under its Drive name, only as the phone names one (`sharedDay`: a real calendar
  day, a decisions share number from 2 to 99, a scouts stamp at a real time) and only for a
  day from 2026-10-17, when the phone could first share one, through 2026-11-03, the day
  before the phone files every Jobs file home (`FOLDERS`' `backfill`, `FIRST_SHARED`,
  `DRIVE_ONLY_ENDED`; widened from the day the mailbox opened by the owner's decision on
  paulgsc/some-ui#2393, https://github.com/paulgsc/some-ui/issues/2393#issuecomment-6552332294), so the files it can add there are a closed set. `brief` also takes the build-journal session's list
  of the takes Drive holds (`FOLDERS`' `also`, `drive-takes-…`, `driveTakesRefusal`; the
  owner's route a, 2026-10-31,
  [paulgsc/some-ui#2401](https://github.com/paulgsc/some-ui/issues/2401#issuecomment-6549482554)),
  which only the routine role puts and home reads with the digests, and, the same way, a week of
  Rust Rounds (`rust-week-…`, `rustWeekRefusal`; the owner's RR12,
  [paulgsc/some-ui#2687](https://github.com/paulgsc/some-ui/issues/2687): "the routine puts a
  week, and home reads it"), and an essay's script (`rust-essay-…`, `essayRefusal`;
  [the owner's answer on paulgsc/some-ui#2684](https://github.com/paulgsc/some-ui/issues/2684#issuecomment-6714043601): "the routine puts it in a mailbox folder …, home reads and keeps it"), and a week of mock interview (`interview-week-…`, `interviewWeekRefusal`; the owner's
  IW4, [paulgsc/some-ui#2935](https://github.com/paulgsc/some-ui/issues/2935): "brief rules
  for `brief/interview-week-<id>.json` next to `rustWeekRefusal`"), and an interview essay's
  script (`interview-essay-…`, `essayRefusal`; IW6,
  [paulgsc/some-ui#2937](https://github.com/paulgsc/some-ui/issues/2937)), and a real step's
  mock interview session (`interview-week-step-…`, `stepSessionRefusal`; the owner's words of
  2026-12-11 on [paulgsc/some-ui#3844](https://github.com/paulgsc/some-ui/issues/3844): "when
  there's an actual real live pending interview … let's actually create a mock phone screen
  interview sessions specifically for that company"), and a next step's
  brief (`job-brief-…`, `jobBriefRefusal`; JOBMAIL-STEP, the owner's words of 2026-12-09 on
  [paulgsc/some-ui#3789](https://github.com/paulgsc/some-ui/issues/3789): "the routine that finds
  that job already has done that preparation and has already set up those cards"), and a week's
  Quickfire cards (`quickfire-set-…`, `quickfireSetRefusal`) and the essay that tells their
  answers (`cards-essay-…`, `cardsEssayRefusal`), both on the owner's words of 2026-12-28 on
  [paulgsc/some-ui#4469](https://github.com/paulgsc/some-ui/issues/4469): "routine generates the
  questions" and "at the end of the week, it's folded into its own video essay", and what the
  same routine made of something said there (`reading-…`, `readingRefusal`; the owner's words of
  2026-12-31 on [paulgsc/some-ui#4697](https://github.com/paulgsc/some-ui/issues/4697): "I might
  want to get a reading for something, so it generates that, and I can see"). `prompt`
  also takes a Rust Rounds ask (`rust-…prompt.json`, `rustAskRefusal` in `ask-shapes.ts`; the
  owner's words on [paulgsc/some-ui#4058](https://github.com/paulgsc/some-ui/issues/4058): "I
  need to be able to immediately trigger that routine from Rust Rounds so there isn't much
  latency", and `C2561`, which the owner agreed to on 2026-12-20, answering ask
  [paulgsc/some-ui#4093](https://github.com/paulgsc/some-ui/issues/4093): "Yeah, for all the
  decisions, go with the natural recommendation"; recorded on
  [paulgsc/some-ui#2231](https://github.com/paulgsc/some-ui/issues/2231#issuecomment-7893158408)),
  which only home puts and the routine reads, as a drama prompt; and, beside it, the paste a
  `try` ask is about (`rust-…paste.json`, `rustPasteRefusal` in `ask-companions.ts`), which home
  puts with the ask; and `brief` takes the routine's answer to an ask (`rust-answer-…`,
  `rustAnswerRefusal`) and a week revised to fold a focus in (`rust-week-…-rN`,
  `rustWeekRefusal`), both put by the routine and read by home (RR34, C2564; the owner's answer
  of 2026-12-20 to the three members together, "yes to all and the audio is already there no",
  recorded on
  [paulgsc/some-ui#2231](https://github.com/paulgsc/some-ui/issues/2231#issuecomment-7895635816)); and an ask may be `reading` and its answer `replied`, with the
  `reply` (RR40, C2755; the owner's words of 2026-12-22 on
  [paulgsc/some-ui#4156](https://github.com/paulgsc/some-ui/issues/4156): "if there is any
  reflections in a given day within the week, home says this, and the mailbox hears it, and the
  routine is able to pick it up"). Every request passes `authenticate` and then one of `serve`'s
  `may(grant.get | put | ask | sign | move)` checks before anything reaches the store, and
  `GET /v1/bell` passes `authenticate` and `listen`'s `grant.listen` check before anything
  reaches the bell.
- _Falsified by_ a hunk that adds, removes or renames a role; adds a folder to, or removes one
  from, any role's `get`, `put`, `ask`, `sign` or `move` list, by its entry in `STAYS` too (`HOME_READS` and `deploy` are home's `get`); sets
  `listen` to `true` for any role but `home`, or loosens or removes `listen`'s `grant.listen`
  check, or lets `handle` reach `deps.bell` other than through `listen` and `ring`; changes which secret a role reads, or
  lets `authenticate` read another secret or accept an unset, empty or shared one; edits,
  loosens or removes a `may` check in `serve`, or changes which right a listing or method is
  checked against; lets `handle` reach `serve` or the store without a grant; adds a method to
  a route in `METHODS`; renames, moves or deletes the `ROLES` table; or adds a `backfill`
  folder to any folder, loosens `SHARED_NAMES` or `sharedDay`, moves `FIRST_SHARED` or
  `DRIVE_ONLY_ENDED`, or lets `kindOf` take a backfill name `sharedDay` does not read or for a
  day outside them; or adds a kind to any folder's `also`, loosens the `drive-takes` name or
  `driveTakesRefusal` (a key beyond `schema`, `at` and `takes`, or beyond `sha256` per take),
  loosens the `rust-week` name or `rustWeekRefusal`, loosens the `rust-essay` or `interview-essay` name or
  `essayRefusal`, loosens `NOTE_OF`, `SPOKEN_WINGS`, `spokenRefusal` or `isTakenBack` (`spoken-shapes.ts`: a
  wing moved to `routine`, a note taken whose `ref` names no wing or that home heard nothing in, or words in one taken back), loosens the `pickup` name or `pickupRefusal` (a key beyond `schema`,
  `note`, `ref`, `heard`, `labels`, `readyAt` and `seq`, a `comment` included, against `C296`),
  loosens the `picked` name or `pickedRefusal` (a key beyond `schema`, `note`, `seq` and
  `issue`), loosens the `snips` name or `snipsRefusal` (a key beyond the manifest's, a
  record's or a file's own, a name that does not carry `commit` and the run, or a `data` other than
  `sample`), or adds `snips` to `RECORDS`, `ASKED` or the archive role's `move`, loosens the `deploy` or
  `deployed` name or `deployWantedRefusal` or `deployAppliedRefusal` (`deploy-shapes.ts`: a key
  beyond `schema`, `serial`, `commit`, `askedAt` and `by` in an ask, or beyond `schema`,
  `serial`, `commit`, `at`, `outcome` and `reason` in a record, a serial the name does not
  carry, or an outcome beyond `ready`, `rolled-back`, `stuck` and `refused`), loosens the
  `outcome` name or `outcomeRefusal` (`outcome-shapes.ts`: a key beyond `schema`, `id`,
  `fingerprint`, `outcome`, `on`, `sent` and `note`, a name that does not carry `id`, an id, `on` or `sent` looser than job-desk's, a fingerprint that is not three parts, each one line of at most 300 characters, an outcome beyond job-desk's `OUTCOMES`, or a note past 200 characters), loosens the
  `applied` name or `applicationRefusal` (a key beyond `schema`, `id`, `fingerprint`, `company`,
  `title`, `location`, `board`, `on`, `sent` and `note`, a fingerprint that is not the three
  parts' own, a board beyond job-desk's `BOARDS`, a part past 200 characters or held looser
  than `isLine`, or a note other than `Applied, by email`), loosens the `waiting` name or
  `waitingRefusal` (a key beyond `schema`, `id`, `company`, `outcome`, `on`, `sent` and
  `note`, an outcome beyond `reply`, `screen`, `interview` and `offer`, a company held looser
  than `isLine` or past 200 characters, or a note past 200 characters), loosens the `step` name
  or `stepRefusal` (a key beyond `schema`, `id`, `outcomeId`, `due`, `settled`, `on` and
  `evidence`, an id other than `step-` and the `outcomeId`, a name that does not carry it, a
  `settled` beyond `scheduled`, `done` and `lapsed`, evidence beyond each one's, or an `on` on
  anything but a scheduled step), loosens the `booking` name or `bookingRefusal` (a key beyond
  `schema`, `id`, `outcomeId`, `sent`, `says` and `appointment`, an id that does not start with
  `booking-` and the `outcomeId`, a name that does not carry it, a `sent` that is no instant in UTC to the
  whole second, a `says` beyond `booked` and `cancelled`, or an `appointment` beyond `at`, `mode`, `join` and `place`, on a cancelled one, or with a value looser
  than job-desk's), loosens the `going-on` name or `goingOnRefusal` (a key beyond `schema`, `id`,
  `fingerprint`, `on` and `sent`, or a fingerprint held looser than an outcome's), loosens the `ties` name or
  `tiesRefusal` (a key beyond `schema`, `id`, `on`, `sent`, `role`, `cleaned`, `sender` and `ties`, or beyond
  `site` and `isLikeName`, or `is` and `code`, within them, a code that is not 16 lower-case hex digits, a kind beyond
  `thread`, `meeting`, `link` and `posting`, more than 12 ties, a `cleaned` other than 1, or a role held looser than
  `isLine` or past 200 characters, or text that `isPlainlyWritten` refuses), loosens the
  `suggestion` name, `suggestionRefusal` or `suggestionsRefusal` (a key beyond `schema`, `id`, `company`,
  `title`, `location`, `pay`, `board`, `on` and `sent`, or in the index any beyond those without `schema`
  and `sent`, a part looser than an application's, an id looser than `mail-` and a message's, a body not written as `JSON.stringify` writes it, or a `pay` that takes a word beyond its pattern's), loosens
  `stampRefusal` (an id, a name that does not carry it, an `on` or a `sent` looser than
  job-desk's, for any that uses it), or adds `deploy` or
  `deployed` to `RECORDS`, `ASKED`, `HOME_READS` or the archive role's `move`, loosens the `interview-week` name, `interviewWeekRefusal` or `takeIdsRefusal`, loosens the `interview-week-step` name or `stepSessionRefusal` (an id other than `step-` and 1 to 64 letters, digits, `-` or `_`, a name that does not carry it, or a schema beyond `some-ui.interview-week/3`),
  loosens the `rust-…prompt.json` name or `rustAskRefusal` (a key beyond `schema`, `prompt`,
  `ask`, `due` and `ref`, a name that does not carry `prompt`, an `ask` beyond `try`,
  `focus` and `reading`, a `due` before the stamp's moment, more than 28 days after it or on a day the
  calendar lacks, or a `ref` looser than
  `NOTE_REF`), loosens the `rust-…paste.json` name or `rustPasteRefusal` (a key beyond
  `schema`, `prompt`, `ref` and `text`, a name that does not carry `prompt`, a `prompt` that is no
  moment on the calendar, a `ref` that is not a
  paste's line (a week's id, `:PASTE:` once, and an instant), or a `text` empty or past 20 000 characters), loosens the `rust-answer-…` name or
  `rustAnswerRefusal` (a key beyond `schema`, `prompt`, `at`, `outcome`, `reply` and `note`, a `prompt`
  the name does not carry or that is no moment on the calendar, an `at` that is not an instant, an `outcome` beyond `folded`, `listed`, `replied` and `refused`, a `reply` with any other outcome than `replied`, past 6 paragraphs or 4096 bytes or with a paragraph looser than `isLine`, or a `note`
  looser than `isLine` or past 200 characters), loosens the `rust-week` name's `-rN` (an `N`
  below 2 or with a leading zero) or lets a revision carry another week's `id`,
  loosens the `job-brief` name or `jobBriefRefusal` (`brief-shapes.ts`: a key beyond
  `some-ui.job-brief/3`'s and `/2`'s, a schema beyond those two, an `outcomeId` the name does not carry or looser than job-desk's
  `EventIdSchema`, an `outcome` beyond `reply`, `screen`, `interview` and `offer`, or an empty
  or missing `cards`), or takes a `job-prep` name again,
  loosens the `quickfire-set` name or `quickfireSetRefusal` (`quickfire-shapes.ts`: a word beyond its closed sets, an `opens`, `due` or `by` looser than an instant or a routine's name, a card's or choice's id
  out of order, a key beyond the set's, a card's, its code's or a choice's own, anything but text in one that isn't a list
  or the code, bytes other than `JSON.stringify`'s, or an id the name does not carry), loosens the `cards-essay` name or `cardsEssayRefusal` (a stamp of another day than the
  name's, or no shots), loosens the `reading` name or `readingRefusal` (`reading-shapes.ts`: a key, an outcome or a
  block's kind beyond its own, a `note` the name does not carry, half an emoji, bytes other than `JSON.stringify`'s, or `about`, `why`, `title` or
  `covers` looser than `isLine` or past 200 characters), loosens the `quickfire-key` name or
  `quickfireKeyRefusal`, adds `quickfire-key` to `HOME_READS` or any list of the
  `home` role, or removes `serve`'s `isKeyOpen` check, lets it pass another role or opens a key
  before its week is over,
  or removes `kindOf`'s reading of `also`; or removes or bypasses the `kindOf` check or the
  `kind.refuses` call in `bodyOf` (`body.ts`), the `kindOf` check in `read` (`items.ts`) or in
  `restore` and `ask` (`archiving.ts`), or takes `write`'s putter from anything but
  `grant.role`; or lets `sign` (`receipts.ts`) write a receipt for a run the file's `readers` don't name,
  for a `seq` other than the live copy's, with fewer `readers` than the file has, or before the same run's
  for an earlier file that `isOlder` finds, or narrows `isOlder`, or loosens `READ_AT` in `store.ts`; or takes a run off what `spokenReaders` names; or loosens `shapeRefusal`, `carriesRefusal`, `isPlainlyWritten` or `isLine` (its `EDGE_SPACE`, `CONTROL` or count, which job-desk's `AppliedPartSchema` matches) (`shape-checks.ts`), or an
  index routine's rules (`index-shapes.ts`); when the PR description does not name the owner's
  decision to do so.
- _Scope:_ `apps/mailbox/src`: `roles.ts` (`ROLES`, `HOME_READS`, `ASKED`), `authenticate.ts`,
  `core.ts` (`serve`, `listen`, `handle`), `routes.ts` (`METHODS`), `ring.ts` (`ring`),
  `folders.ts` (`FOLDERS`, `kindOf`, `sharedDay`), `stays.ts` (`STAYS`), `receipts.ts` (`sign`), `shapes.ts`, `spoken-shapes.ts`, `deploy-shapes.ts`, `outcome-shapes.ts`, `quickfire-shapes.ts` and `reading-shapes.ts` (each kind's refusal),
  `index-shapes.ts`, `shape-checks.ts`, `body.ts` (`bodyOf`), `items.ts` (`read`, `write`)
  and `archiving.ts` (`archive`, `restore`, `ask`); and `wrangler.jsonc`.
- _Why not enforced:_ `__tests__/core.test.ts` pins today's matrix (every role against every
  folder and method), but a hunk that changes the table and the test together passes it. A test
  cannot know the owner agreed.
- _Checked at landing:_ `ROLES` has two entries; no code outside `authenticate` reads a token;
  `serve` has one `grant.get` check and one `grant.put` check, each returning `403`; `handle`
  calls `serve` only with a non-null grant. _Checked at the 2026-10-23 amendment:_ `ROLES`
  has three entries; every branch of `serve` that reaches the store passes a `may` check that
  returns `403`; `core.test.ts` pins every role against every collection. _Checked at the scene and
  drama amendment (2026-10-23):_ `ROLES` has three entries; `core.test.ts` pins `scene` and
  `drama` for every role: the routine puts, reads, lists archived and asks, home reads and
  may not put, and only the archive role archives. _Checked at the run amendment
  (2026-10-24, the owner's ask that the routine say when it ran and what it added):_ `ROLES`
  has three entries; `core.test.ts` pins `run` as it pins `scene` and `drama`. _Checked at the
  opened amendment (2026-10-24, the owner's choice that the routine keep three lessons ready):_
  `ROLES` has three entries; `core.test.ts` pins `opened`: home puts it and may not read it, the
  routine reads it and may not put it, and archive moves it. _Checked at the LeetType amendment
  (2026-10-24, the owner's choice that LeetType's session files and logs go through the
  mailbox, both folders):_ `ROLES` has three entries; `core.test.ts` pins `leetype` (the
  routine puts it, home reads it and may not put it) and `leetype-log` (home puts it and may
  not read it, the routine reads it and may not put it), and archive moves both. _Checked at
  the transcript amendment (2026-10-25, the owner's choice that home hears the voice notes and
  hands the routines text, paulgsc/server#460):_ `ROLES` has three entries; `core.test.ts` pins
  `transcript`: home puts it and may not read it, the routine reads it and may not put it, and
  archive moves it. _Checked at the index and backfill amendment (2026-10-31, the owner's HF7,
  paulgsc/server#509, "after each mailbox pass, home puts an index file per routine to the
  mailbox", and the decision on its asks,
  [paulgsc/server#509](https://github.com/paulgsc/server/issues/509#issuecomment-6547096403): "yes on 1 and 2, and
  let's go with the recommended option A for 3"):_ `ROLES` has three entries; `core.test.ts`
  pins `index`: home puts it and may not read it, and the routine reads it and may not put
  it; the routine's `ask` and the archive role's `move` are `RECORDS`, every folder but
  `index`, and `core.test.ts` pins that no role archives `index`, lists it as archived or
  asked for, or asks for it; `brief`'s `backfill` is the `decisions` and `scout` folders'
  own rules, taken only for a name `sharedDay` reads as a day from `FIRST_SHARED`
  (2026-10-17) to before `MAILBOX_OPENED` (2026-10-23), and `core.test.ts` pins the first
  and last days taken and the days either side, impossible dates and times, share numbers
  the phone never writes, the schemas, and that only the routine puts one. _Checked at the
  backfill widening (2026-11-01, paulgsc/some-ui#2393, "yes on 2393, widen the
  backfill"):_ `kindOf` refuses a day `>= DRIVE_ONLY_ENDED` (2026-11-04), which replaces
  `MAILBOX_OPENED`, and `core.test.ts` pins 2026-10-16 and 2026-10-17 and 2026-11-03 and
  2026-11-04, for decisions and scouts. _Checked at the
  reflection amendment (the owner's decision D2 on paulgsc/some-ui#2174, 2026-10-26: written
  reflections reach the routine by the mailbox as the routine's minimum, as spoken
  transcripts do; paulgsc/some-ui#2178):_ `ROLES` has three entries; `core.test.ts` pins
  `reflection`: home puts it and may not read it, the routine reads it and may neither put
  it, list it as archived nor ask it back (`ASKED`, every record but `reflection`), and the
  archive role reads and moves it. _Checked at the drama prompt amendment (the same decision
  D2: drama prompts go to the mailbox as the routine's minimum; paulgsc/some-ui#2179):_
  `ROLES` has three entries; `core.test.ts` pins `prompt` as it pins `reflection`: home puts
  it and may not read it, the routine reads it and may neither put it, list it as archived
  nor ask it back (`ASKED`, every record but `reflection` and `prompt`), and the archive role
  reads and moves it. _Checked at the Drive takes amendment (the owner's route a on
  paulgsc/some-ui#2401, 2026-10-31: "go with route a, I'll re-save the skill",
  [the decision](https://github.com/paulgsc/some-ui/issues/2401#issuecomment-6549482554)):_
  `ROLES` has three entries and is unchanged; `brief`'s `also` holds one kind, the
  `drive-takes` list, which `kindOf` takes only under its own name and holds to its own
  schema and `driveTakesRefusal`; `core.test.ts` pins that the routine puts one, home reads it
  and may not put it, and that a body naming audio, bytes, a Drive file, id or link, a take's
  name, or any key but `schema`, `at` and `takes` (`sha256` per take) is refused. _Checked at
  the Rust Rounds week amendment (the owner's RR12, paulgsc/some-ui#2687, 2026-11-07):_ `ROLES` is unchanged; `brief`'s `also`
  holds two kinds, the second the `rust-week` week, taken only as `rust-week-YYYY-wNN.json` and
  held to `some-ui.rust-week/1` and `rustWeekRefusal` (an ISO week `id`, the name's);
  `core.test.ts` pins that the routine puts one and home reads it in the `brief` listing (home
  may put nothing in `brief`, pinned for the folder), and that a misnamed week, a non-week `id`
  and another schema are refused. _Checked at the feedback amendment (SFEED decision 6 on
  paulgsc/some-ui#2670, 2026-11-07: notes on an episode are kept on home and filed by the
  reflections routine; paulgsc/some-ui#2745):_ `ROLES` has three entries; `core.test.ts` pins
  `feedback` as it pins `reflection`: home puts it and may not read it, the routine reads it
  and may neither put it, list it as archived nor ask it back (`ASKED`, every record but
  `reflection`, `prompt` and `feedback`), and the archive role reads and moves it. _Checked at
  the bell amendment (MBP1, [#2142](https://github.com/paulgsc/some-ui/issues/2142), the
  owner's choice of push on 2026-10-26, "the bell is `home`'s only"):_ `ROLES` has three
  entries and only `home`'s `listen` is `true`; home's `get` is `HOME_READS`, unchanged;
  `handle` reaches the bell only through `listen`, after `authenticate` and the
  `grant.listen` check, and through `ring`, after a put or an ask its own `may` check
  allowed; `core.test.ts` pins that no token and a wrong one are `401` and touch nothing, and
  that the routine and archive tokens are `403`. _Checked at the Rust Rounds essay amendment
  (RR16, paulgsc/some-ui#2691; [the owner's answer on paulgsc/some-ui#2684](https://github.com/paulgsc/some-ui/issues/2684#issuecomment-6714043601), 2026-11-07, "on home and the mailbox only"):_ `ROLES`
  is unchanged; `brief`'s `also` holds three kinds, the third the essay's script, taken only as
  `rust-essay-YYYY-wNN.json` or `-rN.json` with `N` from 2, and held to `some-ui.rust-essay/1`
  and `rustEssayRefusal` (an ISO week in `week.id`, the name's); `core.test.ts` pins that the
  routine puts one, that it rings `brief`, that home reads it in the listing and may not put it,
  that `-r2` and `-r10` are taken and `-r0`, `-r1`, `-r02` and a bare `-r` are not, and that a
  misnamed essay, a non-week `week.id` and another schema are refused. _Checked at the
  conveyor amendment (CONVEYOR3, paulgsc/some-ui#2875; the owner's decision of 2026-11-13,
  recorded as `C296`: a take ready for pickup goes to the mailbox with its labels, and its
  comment stays home):_ `ROLES` has three entries; `core.test.ts` pins `pickup` as it pins
  `feedback` (home puts it and may not read it, the routine reads it and may neither put it,
  list it as archived nor ask it back) and `picked` as the routine's answer (the routine puts
  it, which rings `picked`, home reads it and may not put it); `HOME_READS`, which is
  `RINGS`, now holds `picked`, and the archive role reads and moves both. _Checked at the interview
  week amendment (IW4, [paulgsc/some-ui#2935](https://github.com/paulgsc/some-ui/issues/2935),
  the owner's "brief rules for `brief/interview-week-<id>.json` next to `rustWeekRefusal`"):_
  `ROLES` is unchanged; `brief`'s `also` holds four kinds, the fourth the interview week, taken
  only as `interview-week-YYYY-wNN.json` and held to `some-ui.interview-week/2` (or `/1`, the weeks before IW8) and
  `interviewWeekRefusal` (an ISO week `id`, the name's, and each question's and card's `id` a
  kebab slug of at most 64 characters, once each, no question named `read`); `core.test.ts`
  pins that the routine puts one and home reads it, and that a misnamed week, a non-week `id`, a
  question named `read`, an id that is no slug or is used twice, a missing list and another
  schema are refused. _Checked at the interview essay amendment (IW6,
  [paulgsc/some-ui#2937](https://github.com/paulgsc/some-ui/issues/2937), the owner's story:
  the interview essay goes to home as the Rust essay does, and the owner's go of 2026-11-16 on
  [paulgsc/some-ui#2931](https://github.com/paulgsc/some-ui/issues/2931#issuecomment-6918049168)):_
  `ROLES` is unchanged; `brief`'s `also` holds five kinds, the fifth the interview essay's
  script, taken only as `interview-essay-YYYY-wNN.json` or `-rN.json` with `N` from 2, and held
  to `some-ui.interview-essay/1` and `essayRefusal("interview-essay")`, the Rust essay's check
  over its own name (an ISO week in `week.id`, the name's); `core.test.ts` pins that the routine
  puts one and home reads it, and that a misnamed essay and a non-week `week.id` are refused.
  _Checked at the snips amendment (SNIPS2, [paulgsc/some-ui#3116](https://github.com/paulgsc/some-ui/issues/3116);
  the owner's decision of 2026-11-17 on [paulgsc/some-ui#3114](https://github.com/paulgsc/some-ui/issues/3114),
  "the routine never sees images, only metadata", and the ruling of 2026-11-21 that home keeps
  no copy of what a capture can make again; `C946`):_ `ROLES` has three entries; `snips` is in
  home's `put` and in `ALL`, so every role reads it but home, and is in none of `RECORDS`,
  `ASKED` or `HOME_READS`, so nothing archives it, lists it as archived, asks it back or rings
  for it; `core.test.ts` pins that home puts a list once and the same bytes again add nothing,
  that the routine and the archive role read it and may not put it, that no role archives it,
  lists it as archived or asks it back, that the name carries the commit and the run, that a
  manifest as the bundle writes it is taken, and that a body with
  a picture, a key beyond a record's or a file's own, or `data` other than `sample` is refused.
  _Checked at the site's pictures amendment (C1071; the owner's answer "yes" on
  [#3415](https://github.com/paulgsc/some-ui/issues/3415), 2026-11-22, that home photographs its
  dashboards and sends them to GitHub for the public site):_ `ROLES` has four entries, the
  fourth `pages`, reading `PAGES_TOKEN`, with `get` `["site-assets"]` and nothing else, and
  `listen` `false`; `site-assets` is in home's `put` and in none of `ALL`, `RECORDS`, `ASKED`
  or `HOME_READS`, so only `pages` reads it and nothing archives it, asks it back or rings for
  it; `write` refuses `pages` as it refuses `archive`; `core.test.ts` pins that home puts a
  picture and `pages` reads it back byte for byte, that `pages` reads no other folder and puts
  nothing, that the routine and the archive role neither read nor put one, and that a picture
  whose name, content type or first bytes disagree, or that is over its 768 KiB cap
  (`PICTURE_MAX_BYTES`, refused before more is read), is refused and one at the cap is taken;
  that home reads none back; that no role archives a picture, lists it as archived or asks it
  back; and that the pages role's bell is `403`.
  _Checked at the site's pictures' removal (the owner's comment on
  [#3401](https://github.com/paulgsc/some-ui/issues/3401), 2026-11-23; it moves C1071):_ `ROLES`
  has three entries again, `routine`, `home` and `archive`; `Tokens`, `Role` and the Worker's
  `Env` name no `pages` or `PAGES_TOKEN`; `Folder` has no `site-assets`, and `FOLDERS` no
  picture rules, so every put is JSON under its schema; `core.test.ts`'s token cases list the
  three secrets, and its picture cases are gone with the folder.
  _Checked at the split by job (the owner's C1660, 2026-11-29, that every god file splits):_
  `ROLES` moved out of `core.ts` into `roles.ts` with the same three grants and every list
  unchanged, now keyed by `Role`, so a role with no grant does not compile; `authenticate`
  (`authenticate.ts`) reads only `ROLES`' `token`s, in the same order; `serve` and `listen`
  stayed in `core.ts` with the same `may` and `grant.listen` checks; `METHODS` moved to
  `routes.ts` unchanged; `FOLDERS`, `kindOf`, `sharedDay`, `FIRST_SHARED` and `DRIVE_ONLY_ENDED`
  moved to `folders.ts` unchanged, `FOLDERS` now keyed by `Folder`, so a folder with no rules does
  not compile; each kind's refusal moved to `shapes.ts` (home's index's to `index-shapes.ts`)
  unchanged; `core.test.ts` passes unchanged but for its imports.
  _Checked at the deploy relay amendment (2026-12-05, #3677, `C1701`):_ `ROLES` has three
  entries; the routine puts `deploy` and home may not, home puts `deployed` and the routine may
  not, home reads `deploy` and not `deployed`, the archive role reads both and moves neither,
  and no role lists either as archived or asks one back; `RINGS` is unchanged;
  `core.test.ts`' "the deploy relay" pins each of those and every refusal.
  _Checked at the outcome amendment (2026-12-08, JOBMAIL #3789, `C1894`):_ `ROLES` has three
  entries; the routine puts `outcome` and home and the archive role may not, home reads it and
  a put rings it (`HOME_READS`), the archive role moves it (`RECORDS`), and the routine neither
  lists it as archived nor asks it back (`ASKED`); `core.test.ts`' "an outcome read from a
  reply" pins each of those, job-desk's sample taken, a re-put `200` and a changed one `409`,
  and every refusal. _Checked at the job brief amendment (2026-12-09, JOBMAIL-BRIEF #3789,
  `C1970`; the owner's words of 2026-12-09 on #3789, quoted in the claim):_ `ROLES` is unchanged;
  `brief`'s `also` holds seven kinds, the sixth and seventh the job brief and its prep plan,
  taken only as `job-brief-<id>.json` or `job-prep-<id>.json` (`-rN` with `N` from 2) and held to
  `some-ui.job-brief/1` and `jobBriefRefusal` (the name's kind and `outcomeId`, a step that
  waits, no key beyond the kind's, a non-empty list of cards or steps); `core.test.ts`' "a job
  brief and its prep plan ride brief" pins that the routine puts both, job-desk's samples taken,
  a correction under `-r2`, a re-put `200`, home reads them and may not put them, and every
  refusal. _Checked at the next-step brief amendment (2026-12-09, JOBMAIL-STEP #3789; the
  owner's words of 2026-12-09 on #3789, quoted in the claim):_ `ROLES` is unchanged; `brief`'s
  `also` holds six kinds, the sixth the next step's brief, taken only as `job-brief-<id>.json`
  (`-rN` with `N` from 2) and held to `some-ui.job-brief/2` and `jobBriefRefusal` (the name's
  `outcomeId`, an outcome that waits, no key beyond the schema's, a non-empty list of cards); the
  `job-prep-…` kind is gone, since its pass never ran and the mailbox held none; `core.test.ts`'
  "a next step's brief rides brief" pins that the mail pass puts one, job-desk's sample taken, a
  correction under `-r2`, a re-put `200`, home reads it and may not put it, a `job-prep-…` name
  and a `/1` body are refused, and every refusal. _Checked at the next step's act amendment
  (2026-12-10, JOBMAIL-ACT #3789; the owner's words of 2026-12-10 on #3789):_ `ROLES` is
  unchanged; `brief`'s next-step brief takes `some-ui.job-brief/3` or `/2` and nothing else,
  under the same name and `jobBriefRefusal`; `outcome`'s `also` holds three kinds, the third a
  step settled from mail, taken only as `step-<id>.json` and held to `some-ui.job-step/1` and
  `stepRefusal`; `core.test.ts`' "a next step's brief rides brief" pins a `/2` still taken, and
  "a step settled from mail rides outcome" pins each settlement taken and every refusal.
  _Checked at the real step's session amendment (2026-12-11, paulgsc/some-ui#3844; the owner's
  words of 2026-12-11 on #3844):_ `ROLES` is unchanged; `brief`'s `also` gains one kind, a
  real step's mock session, taken only as `interview-week-step-<id>.json`, held to
  `some-ui.interview-week/3` and `stepSessionRefusal` (its id the name's, its ids as a week's
  through `takeIdsRefusal`); `core.test.ts`' "a real step's mock interview session rides
  brief" pins one taken and each refusal.
  _Checked at the exact request's amendment (2026-12-29, paulgsc/some-ui#4550; the owner's
  choice that one short exact excerpt and the attachments' names are kept, `C3081`):_ `ROLES`
  is unchanged; `brief`'s next-step brief also takes `some-ui.job-brief/4`, under the same name
  and `jobBriefRefusal`, so a Drive link or a long code in its excerpt or page is refused as
  anywhere; `outcome`'s `also` holds a fourth kind, a booking read from mail, taken only as
  `booking-<id>.json` and held to `some-ui.job-booking/1` and `bookingRefusal` (`C3086`);
  `core.test.ts` puts job-desk's samples of both and pins each refusal.
  _Checked at the going-on amendment (2026-12-30, paulgsc/some-ui#4607; asked on #4638 "May the mail
  check keep that an employer said your application goes ahead?", with yes recommended, the owner
  answered "go with your reccs"):_ `ROLES` is unchanged; `outcome`'s `also` holds a fifth kind, news
  that an application goes on, taken only as `going-on-<id>.json` and held to `some-ui.job-going-on/1`
  and `goingOnRefusal` (`C3099`): which application and the day, and no word of the email;
  `core.test.ts` puts job-desk's sample and pins each refusal.
  _Checked at the ties amendment (2026-12-31, paulgsc/some-ui#4720; asked "can the mail check keep a scrambled
  code for each job email's thread, meeting link and company address, plus the job title, on your home server
  and in your private Jobs mailbox?", the owner answered "yes it can, and also, let's do this"):_ `ROLES` is
  unchanged; `outcome`'s `also` holds a sixth kind, what ties an email to others, taken only as
  `ties-<message id>.json` and held to `some-ui.job-ties/1` and `tiesRefusal` (`C3178`): codes and the job's name; `core.test.ts` puts job-desk's sample and pins each refusal.
  _Checked at the suggested job's amendment (2026-12-31, paulgsc/some-ui#4721, `C3188`: asked "Want me
  to let your online mailbox carry the company, title, place, pay range, job board and email date for
  each suggested job?", the owner answered "yes for the questions"; the email's id and the time it was
  sent, which the file holds too, were told to them afterwards):_ `ROLES` is unchanged;
  `outcome`'s `also` holds a seventh kind, a job a board suggested, taken only as `suggestion-<id>.json`
  and held to `some-ui.job-suggestion/1` and `suggestionRefusal`, and a jobs index may carry
  `suggestions`, each entry held to exactly its keys: the job as the email names it, no link and no
  other word; `core.test.ts` puts job-desk's sample and pins each refusal.
  _Checked at the applications amendment (2026-12-23, `C2932`: asked "Is it OK to have your
  server keep that 150-day list of jobs you applied to on Cloudflare, so the daily mail check
  keeps working?", the owner answered "Yes, it's okay for both", this and a second question):_
  a jobs index may carry `applications` (`C2933`), whose every entry is held to exactly its
  keys, its ids and names to their shapes and its other words to closed sets; no role, folder or other index changed; and `core.test.ts` pins that
  a note, a reason, a debrief, a link or a score on a pick is refused.
  _Checked at the phones' note amendment (2026-12-24, `C2998`, paulgsc/some-ui#4345: asked "Is it OK for
  your home to keep each phone's current version, and to post that small status note (versions
  and counts only) to the online mailbox so I can check things myself?", the owner answered "yes,
  home can keep each phone's version and share the counts"):_ `ROLES` is unchanged; `index` takes
  one more routine, `phones`, whose every key is a version or a count (`phonesShape`); and
  `core.test.ts`' "the phones' note" pins one taken and each refusal.
  _Checked at the Quickfire amendment (2026-12-29, `C3028` and `C3031`, which moves it, paulgsc/some-ui#4469; the owner's
  words of 2026-12-28, quoted in the claim):_ `ROLES` has three entries; `quickfire-key` is in the
  routine's `put` and in `RECORDS`, and in no list of the `home` role, and `serve` refuses the
  archive role's read of a key until `isKeyOpen`; `brief`'s `also` gains a
  set and a cards essay's cut list; and `core.test.ts`' "Quickfire (MB2)" pins that the `home` token
  lists, reads, puts, archives and asks for none, that the `archive` token reads one only from the
  Monday after its week and then archives it, that home reads a set and an essay, and
  that a set carrying an answer is refused. `index` takes one more routine, `quickfire`
  (`quickfireShape`), `transcript` one more `of`, and the phones' note one more kind of recording,
  each on the same words: the picks and what was said are what the essay is written from.
  _Checked at the daily rounds' amendment (paulgsc/some-ui#4696; the owner's words of 2026-12-31 there: "whatever
  is sent to home, the routine polls daily, and … if I've answered … the questions, it generates
  5 new questions"):_ `ROLES` is unchanged; a set's and a key's name take a round, 2 to 7, held to
  the body's id as before; Quickfire's index takes a set whose week isn't over, with `closed` said;
  and `core.test.ts`' "Quickfire (MB2)" pins that a later round's key opens only with its week.
  _Checked at the reading amendment (2026-12-31, paulgsc/some-ui#4697, the owner's words quoted in
  the claim):_ `ROLES` is unchanged; `brief`'s `also` gains the answer to something said in
  Quickfire; and `core.test.ts`' "A reading (MB2, #4697)" pins that the routine puts one of each
  outcome, that home reads it and puts none, and each refusal.
  _Checked at the spoken notes' amendment (paulgsc/some-ui#4724, C3205; the owner's words of
  2026-12-31 there: "I can speak any moment, and it becomes a note that annotates any of the
  screens … Maybe not necessarily part of the job routine, but part of a routine related to
  jobs"):_ `ROLES` is unchanged; `transcript` takes one more `of`, and only from the wings named
  above; and `core.test.ts`' "takes a note said with Speak by its wing" pins each taken and each
  refusal.
  _Checked at the spoken notes' own folder (paulgsc/some-ui#4724, C3224; C3205's words, not
  widened):_ `spoken` is in home's `put`, the routine's `get`, `ask` and `sign`, and the archive
  role's `get` and `move`; `transcript` takes no `soundbite` and no `about` again; `sign` is the
  routine's alone, and `core.test.ts`' "only the routine signs" pins it. `RECORDS` and the list of
  every folder come from `STAYS` now, with the same folders and `spoken`.

**MB3: No token reaches the repo or a log.**

- _Claim:_ tokens exist only as Worker secrets; nothing committed holds one, and the single
  `console` call logs an error's message, never a request, a header or a body.
- _Falsified by_ a hunk that writes a token-like value into `wrangler.jsonc` (a `vars` entry,
  say) or any committed file; that adds a test fixture that looks like a real token (the tests'
  are `test-…`); that lets what `report` logs come from a request, a header or a body in a way
  the rule below cannot see (reassigning its parameter before the call, or a second function
  named `report`); that removes `.dev.vars` from this workspace's `.gitignore`, or deletes or
  moves that file; or that turns `log-guard/console-reports-message-only` off or narrows it, in
  this workspace's `oxlint.config.ts` or in `logGuardConfig`
  (`packages/eslint/src/configs/log-guard.config.ts`).
- _Scope:_ `apps/mailbox`.
- _Why not enforced:_ the logging half is a lint rule. `log-guard/console-reports-message-only`
  (`logGuardConfig` in `@some-ui/eslint-kit`, on in this workspace's `oxlint.config.ts`) fails any
  use of `console`, bare or read or destructured from `globalThis`, outside a function named
  `report`, and any argument of its call other than a string or the error's `message`;
  `no-console` still asks for a visible disable at the call. What stays a reading: whether a
  string committed anywhere is a real token (no secret scanner runs over this workspace), and
  whether an error's message can carry one.
- _Checked at landing:_ one `console` call (`src/index.ts`, `report`, the error's `message`);
  no `vars` in `wrangler.jsonc`; no token-shaped string in the workspace. _Checked when the rule
  landed (2026-10-25, #2042):_ `src/` passes it; `report` logging `String(error)` fails it.

**MB6: A ring carries only a folder name.**

- _Claim:_ the only message the bell sends home is `ringMessage(folder)` in `src/ring.ts`,
  `{"ring":"<folder>"}`, for a folder in `RINGING`; nothing of an item (its name, bytes,
  SHA-256, size, putter or time) reaches a ring.
- _Falsified by_ a hunk that adds a key or a value to what `ringMessage` returns, or makes it
  take anything but a `Folder`; that adds a `send` on a socket in `src/bell.ts` or
  `src/listeners.ts` other than `ringAll`'s of `ringMessage`, gives a `close` there a reason
  other than a fixed word, or changes the `PONG` auto-response to carry anything but a fixed
  word; that lets `ringAll` send for a folder
  outside `RINGING`, or widens `RINGING` past `RINGS` and `ASKED`; that changes `BellPort`'s
  `ring` or the `Bell` object's `ring` to take anything but a folder; or that deletes
  or loosens the ring cases in `__tests__/core.test.ts` or `__tests__/listeners.test.ts`.
- _Scope:_ `apps/mailbox/src` (`ring.ts`, `roles.ts` (`ASKED` and `HOME_READS`, which
  `RINGING` is built from), `core.ts`, `items.ts`, `archiving.ts`, `receipts.ts`, `bell.ts`, `listeners.ts`,
  `index.ts`).
- _Why not enforced:_ the types hold half of it: `ring` and `ringMessage` take a `Folder`, so
  a name or a body cannot be passed where a folder goes, and the tests pin the message
  exactly. A hunk that changes the message and its test together passes both, and a socket
  `send` elsewhere is plain code no rule tells apart from `ringAll`'s, so whether a new one
  leaks an item needs a person.
- _Checked at landing:_ `ringMessage` is `JSON.stringify({ ring: folder })`; the one `send`
  is `ringAll`'s, of `ringMessage`; `RINGING` is `RINGS` and `ASKED`; `core.test.ts` pins
  `{"ring":"brief"}` byte for byte and `listeners.test.ts` that `index` reaches no one; under
  `wrangler dev` a `home` socket got exactly `{"ring":"brief"}` after a routine put to
  `brief` and nothing after home's put to `decisions`. _Checked at the split by job (C1660):_
  `ringMessage`, `RINGS`, `RINGING`, `PING`, `PONG`, `REPLACED`, `BellPort` and the best-effort
  `ring` moved unchanged to `ring.ts`; the only callers of `ring` are `write` (`items.ts`) and
  `ask` (`archiving.ts`), as before; `bell.ts` and `listeners.ts` import from `ring.ts`.
  _Checked at the receipts (C3225):_ `sign` (`receipts.ts`) is a third caller, with its folder
  alone, and `spoken` is in `RINGING` by `ASKED`.

**MB4 (not reviewable): The Cloudflare account has no payment method.** It is account state, so
no diff can show it. It is listed so a reviewer knows the cost model rests on it. With a card
on file, Workers or D1 use past the free limits can bill instead of failing. Confirming it is
step 1 of the deploy below.

## Deploy

There is no deploy workflow. Run the commands from the repo root: `pnpm --filter
@some-ui/mailbox exec wrangler …` runs this workspace's pinned wrangler inside `apps/mailbox`,
where `wrangler.jsonc` is (run `pnpm install` once first). A bare `npx wrangler` from the root
finds no config, so everything after step 2 needs it.

**Who runs it.** Setting it up (steps 1, 2 and 4) is the owner's: the account, the database and
the secrets. Updating it (below) can be done by a Claude cloud session in the owner's
environment, which carries `CLOUDFLARE_API_TOKEN` (a token with D1 Edit and Workers Scripts
Edit on the one account) and `CLOUDFLARE_ACCOUNT_ID`. So a session that merges a change to
this workspace runs the update itself rather than handing it to the owner. Such a session:

- checks first that both are set without printing them (`[ -n "$CLOUDFLARE_API_TOKEN" ]`), then
  runs `pnpm --filter @some-ui/mailbox exec wrangler whoami`;
- never runs `wrangler secret`, and never prints a token;
- after deploying, checks that each folder the routine reads answers `200` and prints only
  the status codes (`GET $JOBS_MAILBOX_URL/v1/<folder>/items?limit=1` with
  `JOBS_MAILBOX_TOKEN`).

`.claude/settings.json` lets `wrangler deploy` run without a prompt; `migrations apply` still
asks.

1. Create a Cloudflare account. **Add no payment method**, and confirm Billing lists none (MB4).
2. `npx wrangler login`, then `npx wrangler d1 create some-ui-mailbox`. Put the printed
   `database_id` into `wrangler.jsonc`. It is not a secret. Keep the binding named `DB`:
   wrangler's suggested snippet calls it `some_ui_mailbox`, which the Worker does not read.
3. `pnpm --filter @some-ui/mailbox exec wrangler d1 migrations apply some-ui-mailbox --remote`.
4. Make three long random tokens, for example `openssl rand -base64 32` three times, and run
   `pnpm --filter @some-ui/mailbox exec wrangler secret put ROUTINE_TOKEN` and the same with
   `HOME_TOKEN` and `ARCHIVE_TOKEN`. An `ARCHIVE_TOKEN` left unset only means nothing is
   archived.
5. `pnpm --filter @some-ui/mailbox exec wrangler deploy`, and note the URL,
   `https://some-ui-mailbox.<subdomain>.workers.dev`.
6. Smoke test with the routine's token:

   ```sh
   curl -i -X PUT -H "Authorization: Bearer $ROUTINE" -H "Content-Type: application/json" \
     --data '{"schema":"some-ui.job-digest/1"}' $URL/v1/brief/items/digest-2000-01-01.json   # 201
   ```

   Repeat it for `200 unchanged`. Send other bytes under that name for `409`. The item stays
   for good, which is fine: it is dated 2000.

### Updating a deployed mailbox

Run step 3 again, then step 5, from `origin/main`: `migrations apply` runs only the
migrations it has not applied, and a migration that fails is rolled back whole. Apply a new
migration before deploying the code that needs it: `0004_index_view.sql` (the index keeps only
the latest) must be in before the Worker whose index put drops the one before, or that put
fails with `503` until it is. `0005_site_assets_view.sql` added the site's pictures' case to
that trigger, and `0006_drop_site_assets_view.sql` takes it out again with the folder (#3401):
home never put a picture, so either order of 0006 and the Worker without `site-assets` is
safe. If `PAGES_TOKEN` was ever put, `wrangler secret delete PAGES_TOKEN` removes it, and
`MAILBOX_PAGES_TOKEN` can go from GitHub's Actions secrets; nothing reads either now.
`0007_receipt.sql` (who has read a file) must be in before the Worker of the same change: that
Worker reads `receipt` whenever it archives, in any folder, so without it every archive is a
`503` and home's archiving waits. An older Worker never looks at the table, so the migration is safe
ahead of it, and going back is too until something is in `spoken`.
For archiving (`0002_archive.sql`), also put `ARCHIVE_TOKEN` (step 4) and give the
same value to home as `MAILBOX_ARCHIVE_TOKEN`.

Deploy the Worker with Quickfire's kinds before home's half of them (paulgsc/some-ui#4472), and
once that half runs, roll it forward, never back: an older Worker answers `404` to
`quickfire-key`'s listings, which home's pass reads, and its asks and archiving stop there. The same holds once
the first Quickfire set, cards essay or `reading-…` is in `brief` (paulgsc/some-ui#4469): roll forward,
never back to a Worker from before those kinds: it would still list the file but answer `404` to
its read, and home's reading of new files would stop there, before the folders after
`brief`.

A week's later rounds (paulgsc/some-ui#4696) go in this order: the Worker that takes them; then
the home that reads them, which lists a set still open in Quickfire's index, and an older Worker
refuses that index; then the first round's files, since an older home refuses a round and never
reads it again. After that, roll forward, never back.

The bell's Durable Object (`Bell`) is not a D1 migration: `wrangler deploy` creates its class
itself, from `wrangler.jsonc`'s `migrations` (`v1`, `new_sqlite_classes`). Until home listens,
the bell rings no one and the poll carries everything, as before.

## Working on it

```sh
pnpm --filter @some-ui/mailbox lint        # oxlint, tsc
pnpm --filter @some-ui/mailbox test
pnpm --filter @some-ui/mailbox knip
pnpm --filter @some-ui/mailbox deploy:dry  # bundles the Worker; needs no account
```

- The request-to-answer logic has no I/O; everything comes in as `Deps` (`src/deps.ts`).
  `src/core.ts`'s `handle` authenticates a request (`src/authenticate.ts`, over `src/roles.ts`'s
  `ROLES`) and sends it through its route (`src/routes.ts`) to a listing (`src/listing.ts`), a
  live item's read or put (`src/items.ts`), a run's word that it has read one (`src/receipts.ts`), or
  an archive, put back or ask (`src/archiving.ts`). When each folder's files leave is `src/stays.ts`'.
  A put's body is read and checked in `src/body.ts`, against its folder's rules
  (`src/folders.ts`) and its kind's shape (`src/shapes.ts`, `src/spoken-shapes.ts`, `src/index-shapes.ts`, each built
  from `src/shape-checks.ts`). `src/ring.ts` is the bell's protocol; `src/answer.ts`,
  `src/digest.ts` and `src/unreachable.ts` are small helpers.
- `src/store.ts` is the storage port and the D1 adapter; `src/listeners.ts` is the bell's rules
  over the hibernation API's sockets and `src/bell.ts` the Durable Object that binds them;
  `src/index.ts` only wires the bindings in.
- `core.test.ts` runs all of `handle` against an in-memory store. `store.test.ts` applies the
  real migration to real SQLite (sql.js) and runs one set of cases against the in-memory store
  and the D1 adapter, so the stand-in cannot drift from the real one.
- The tests use sql.js rather than `@cloudflare/vitest-pool-workers`: that pool needs
  `vitest ^4.1`, and this repo runs vitest 5.
