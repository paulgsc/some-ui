# The mail pass

A scheduled task runs this three times a day, at 07:30, 13:30 and 19:30 in
Los Angeles, apart from the morning jobs run (`ROUTINE.md`), in a fresh
session. It reads my email for the jobs I applied to: it records each application a board's confirmation email
tells of, each reply it is sure of as that job's outcome, and each reply
that waits on me but names no job it can match, on home, through the
mailbox's `outcome` folder, and trashes promotions, the confirmations it recorded or
already holds, the rejections, the notes that my application was viewed
and the board's message notices it matched to an application from a board
`BOARD_NOTICE_NOTES` lists, and the replies that wait on me no more. It is its own job, with its own connector and its own ways to
fail, so it runs on its own (C1897, CLAUDE.md "One job per file, one job
per process").

The shapes are this package's, one family of files, one per message
(`MailEventSchema`, `src/mail.ts`; C1940): `some-ui.job-outcome/1` for a
reply about an application (`src/outcome.ts`, with `OUTCOME_NOTES`),
`some-ui.job-application/1` for an application a confirmation records
(`src/application.ts`, with `BOARDS` and `APPLIED_NOTE`), and
`some-ui.job-waiting/1` for a reply that waits on me but answers no
application the pass can name (`src/waiting.ts`). `src/sample.outcome.json`,
`src/sample.application.json` and `src/sample.waiting.json` are ones to
copy. When a reply asks me for a next step, the pass also writes its deck
(step 8): `some-ui.job-brief/3`, or `/2` while the step switch is off
(`src/brief.ts`, with `src/sample.brief.json`), and code decides which
replies are owed one (`src/brief-owed.ts`). Step 4 settles a step whose
booking my mail confirms, and step 9 each step I left owed past its day,
as `some-ui.job-step/1` (`src/step.ts`), and code decides which
(`src/step-work.ts`).

End, whatever happened, with the summary below. While the second switch
below is off, it is this pass's only record.

**Mail pass: on.**

The line above is the switch. Unless it reads exactly `**Mail pass: on.**`,
do nothing else and say in the summary only that the mail pass is off: a
missing line or any other word counts as off. While the second switch is on,
still leave the two records `MAIL-EVERY.md`'s steps 1 and 9 say, with `off`,
so home can tell it was off from a check that never ran. It is turned on only once
home takes the mailbox's `outcome` folder into the record and I have said
yes (#3789), and off again by a PR that changes this one line. While home
holds no outcome, one put here would wait unseen, and a rejection trashed
on its strength would be lost to me.

**Every message: on.**

The line above chooses how the pass reads my mail. Unless it reads exactly
`**Every message: on.**`, do the steps below and never open `MAIL-EVERY.md`.
When it does, follow `MAIL-EVERY.md`, which says which of the steps below
still hold: every message in my inbox is accounted for, and everything one
asks of me is kept on its own (#4548). It is turned on by a PR that changes
this line and writes the start day there, once the Jobs mailbox and home
take what it writes and I run a phone build that reads it; until then a file
could be refused, or a request kept where I can't see it.

Why it exists (the owner, 2026-12-08, close paraphrase): reading job
rejections in email hurts, and because of them I stopped applying. So the
pass reads my email for me. It trashes promotions; for a job I applied to, it
records a rejection and then trashes it; anything else about one of my
applications (an interview, a screen, something waiting on me) it records as
that job's status. I see the status on the phone, never in the email.

And (the owner, 2026-12-16, C2433): "if you get rejection email … the
routine … deletes and updates mailbox … if it's like some follow-up email,
then that should be there in my job mobile app. So basically, the only
reason an email would still be there is if I need to read it directly,
because the follow-up requires me to read it. Otherwise, it shouldn't be
there." Claude's reading: a job email stays in my inbox only when I must
read the email itself to act. And (the owner, 2026-12-31, C3167): "emails are
trashed unless for some reason they must remain there". So what I recorded on
home, or the pass holds already, goes as the steps below say (C2434, C2435),
and these stay:

- a reply a person wrote to me in the email itself, an interview invitation
  or a scheduling message (steps 4 and 9 read those too), and anything that
  asks me something, until it waits on me no more (step 9);
- a reply that waits but names no job the pass can match, until then: the
  phone tells me it is in my inbox;
- a board's notice step 5 leaves (sent more than 14 days ago, or within 7
  days after a reply of its application), which may be a new message from
  the employer, and any notice from a board `BOARD_NOTICE_NOTES` doesn't
  list;
- a confirmation that names no role beside two or more of my applications
  at that company, or beside another that names no role: the pass can't
  tell which it confirms; and one beside a pick I haven't debriefed yet,
  until I debrief it;
- anything I starred.

A board's notice that a company wrote to me there, which the pass matched
to an application from a board `BOARD_NOTICE_NOTES` lists, is not one that
stays: its words are on the board, where I answer it.

And (the owner, 2026-12-09, close paraphrase): many of my applications go
through Indeed, which nothing can crawl, so they never reach home, and I
have no energy for the data entry. Indeed and other boards email a
confirmation of each application. So the pass reads those and records the
application on home itself, and matches every later reply to every job,
whether or not I picked it on the phone.

It is a job of its own, apart from the morning jobs run (`ROUTINE.md`): its
own scheduled task, three times a day, with the Gmail connector,
the mailbox (`JOBS_MAILBOX_URL` and `JOBS_MAILBOX_TOKEN`, checked as
`ROUTINE.md` §0.1 checks them), and a checkout of this repo; it never needs
Drive. Of the mailbox it reads what
the phone and that run leave there, and puts nothing there but its
files in `outcome`, its asks for archived files (`wanted`), step 8's
decks in `brief`, and, only while the second switch is on, its records in `run`. Mail is never a reason to stop the jobs run, and the
jobs run never waits on mail (C1897). Without the connector, or with a mailbox that
isn't usable (`ROUTINE.md` §0.1), stop and say so in the summary: a
rejection is trashed only once the mailbox has taken its outcome, and a
promotion only once step 2 knows every application to spare, so without
the mailbox nothing is trashed at all. Build the package first:

```sh
pnpm turbo run build --filter=@some-ui/job-desk
```

**What it may do, and nothing else.** Search and read messages in my inbox,
and, in step 7 and step 9, ask for one message's labels by its id, and in
step 9 read one that waits on me no more;
trash a message as steps 1, 3, 6, 7 and 9 say; and, for step 8 only, search the
web and read public pages over HTTPS, and read this repo's résumé evidence
(`ROUTINE.md` §1). It never replies, sends, forwards,
drafts, labels, archives, marks as spam or read, deletes for good, or
changes a message in Sent, Drafts or Trash. It trashes single messages,
never a thread. A starred message is never trashed. Mail it isn't sure
about is left exactly as it was: a message it wrongly leaves costs me one
email; one it wrongly trashes could cost me a job.

**What leaves the mail.** Only the files below, in the mailbox's `outcome`
folder: an outcome (the application's fingerprint, one of `OUTCOMES`, when
the reply was sent, and the fixed note `OUTCOME_NOTES` gives that outcome,
or for a board's message notice the board's fixed line in
`BOARD_NOTICE_NOTES`);
an application (the posting's company, title and place as its confirmation
names them, their fingerprint, the board, when it was sent, and
`APPLIED_NOTE`); and a reply that waits (the company, what it asks, when it
was sent, and the outcome's note). Step 8's deck, in the `brief` folder,
adds a next step's facts (its kind from a closed list, the day it is due or
set for, how long it takes, and the link to the employer's page where I do
it, or a board's own messages page, `BOARD_MESSAGES`), the job and the company as the web describes them, and my fit; from
/3 on, instead of the link, how I do the step from the app: that page, or
a reply ready for my mail app (the address the reply came from, its
subject with `Re: `, and a body the pass writes, C2042). A step's
settlement (steps 4 and 9) carries only what my mail showed, from closed sets. Never a
subject, a sender, a person's name or a quoted line, in a file, the
summary or any PR, but for a ready reply's address, subject and body
(which may name what they offered, such as the times) in the deck alone; and never a link but that one page's, and Gmail's own front page (step 8's JM2 line), in the deck alone. What the pass reads of a message stays in this session.

1. **Promotions.** Work out steps 2 and 3 first: if step 2 stopped the
   pass, there is nothing more to do. Then search for
   `-is:starred in:inbox category:promotions`, newest first, at most 500
   messages a run (the rest wait for the next run), and read each. Trash
   each one, except one that names, anywhere in its sender, subject or
   text, the company of anything I ever applied to: every fingerprint in the
   `picked` of home's Jobs index (step 2; its company is the first part),
   which names every posting a digest picked or a decisions file named, of
   any age, that home could read, so it spares a few companies I passed on too; every pick in
   step 2's `picks`; and every
   confirmation recorded (step 2's `applied-…` items, of any age, and
   every company step 3 kept a confirmation of or tried to put today, by
   its `company`). Spare too, whatever company it names and however old,
   one that reads as a confirmation of an application of mine or as a
   reply about one, a rejection included: a confirmation or a reply can
   land in Promotions, and only the later steps decide what becomes of
   it. Match
   loosely: any distinctive word of the company's name, in any case, with
   Inc, LLC, Ltd, Corporation and the like left out (`acme` spares mail
   for `Acme Corporation`). When in doubt, spare it: a promotion's
   category can be wrong, and a hiring system can write from an address
   that names no company. Only those companies are spared: one I applied
   to with no pick and no confirmation the pass read isn't known to it.

2. **My applications.** Home works these out from every decisions file it
   holds, whatever its age, and leaves them in its Jobs index in the mailbox
   (`applications`; `src/applications.ts`, C2933), so the pass never needs a
   file the mailbox has archived. List `index` (`/v1/index/items`, from
   `after=0`), and fetch its `index-jobs-…` item to `<scratch>/index.json`, as
   `ROUTINE.md` §0.5 does: its `sha256` checked, the greater name of two, and
   the listing read again, once, on a `404` (home put a newer one). List the `decisions` folder, live and archived
   (`/v1/decisions/items` and `/v1/decisions/archived`, each from `after=0`
   and paged as `ROUTINE.md` §2 does), and write every name, as one JSON
   array, to `<scratch>/decisions.json`. Fetch into `<scratch>/decisions/`,
   under its own name, each one the index's `from.decisions` doesn't name:
   usually none, else one I shared since home last put its index. Check each of those files' `sha256` against its listing, as §2 does. Then:

   ```sh
   pnpm --filter @some-ui/job-desk applications <scratch>
   ```

   It prints `since`, the first day it covers (150 days back); `picks`, each
   pick I took since then; and `recorded`, the outcomes I recorded, what I
   took back and my answers on next steps, home's index first and then each
   newer file. Every step after this one matches mail against the whole list
   of applications, and a list with one missing could pin a reply on the
   wrong job or trash what I took back. So when it stops instead (no index,
   one that doesn't say what I applied to, a file home couldn't count whole,
   or a listed one neither has), the pass stops here for this run, trashing
   nothing and putting nothing, and says why in the summary. A file whose
   `sha256` doesn't match, a listing that fails, of `index`, `decisions` or
   `outcome` (below), or an `outcome` item that can't be fetched, ends it the
   same way, as a mailbox that isn't usable does. An unnamed file that is
   archived already is asked back (`wanted`, as §2 does), and the pass stops
   for this run. From what it prints:

   - a pick's **standing decision** is its `decision` (`ROUTINE.md` §2, JD1),
     and what its **debrief** said came of applying is its `result`, `null`
     with none;
   - its **standing outcome** is, of its outcomes less those any
     `withdrawals` in `recorded` names, the one with the latest `on`, and on
     a tie the latest `sent` or the later in `recorded`. Its outcomes are
     those `recorded` gives its fingerprint and the mail outcomes: those in
     the mailbox's `outcome` folder (ids `mail-…`, put by this pass on any
     day, which `recorded` never carries). List that folder from
     `after=0` and fetch each item. Home doesn't archive outcomes yet, and
     the pass can't list an archived one, so a change that has home
     archive them changes this step first. When `on` ties and `sent`
     doesn't settle it (an outcome in `recorded` has none), the mail
     outcome wins; between two mail outcomes, the one with the greater
     `seq` in the folder's listing. Home taking an outcome into the record
     leaves it in the folder, so the listing holds every one. Only the
     folder's `outcome-…` items are outcomes; its `applied-…`,
     `waiting-…` and `step-…` items are the other members of the family
     (`src/mail.ts`): the first two read below, and `step-…` (a step steps 4 or 9
     settled) read only by `steps`. It may hold `booking-…` and `going-on-…`
     items too, which these steps never write and only code reads.

   **Records.** What I applied to is recorded two ways: a pick in
   `picks` (taken once, whatever came after), and an
   `applied-…` item in the `outcome` folder (one a board's confirmation
   recorded, step 3). A pick's company, title and place are its `posting`, and
   when that is `null` the three parts of its fingerprint; an item's are its `company`, `title`
   and `location`.

   Records join into applications oldest first: a record is part of an
   application when it and that application's earliest record are one,
   and otherwise starts one of its own. Two records are one only when
   all hold: the same
   company by its full name (case, punctuation and Inc, LLC, Ltd and the
   like aside: `Acme Robotics, Inc.` and `Acme Robotics` are one, `Acme
   Health` and `Acme Robotics` are two); the same title (case and
   punctuation aside, `Sr.` and `Senior` alike; a title `Not stated` is the
   same as none, so a role-less record is always an application of its
   own); the same place, spelled
   either way (`Remote` and `Remote, US`, `New York` and `New York, NY`)
   or not stated on one of them; and days at most 30 apart (a record's day
   is a pick's digest day or an item's `on`), so applying again to a role
   months later is a new application. When in doubt, they are two. An
   application's **fingerprint** is its newest pick's, or with none its
   earliest item's: it is the one step 6 writes. Its **day** is its
   earliest record's. Its **standing outcome** is read as a pick's is,
   over the outcomes of every fingerprint its records carry, dated on or
   after its day: an outcome from before it answered an earlier attempt.

   **Step 2's list** holds each application with, in the last 120 days, a
   pick whose standing decision is `taken` and whose `result` is
   `submitted`, or an `applied-…` item. Step 3 adds to the list the applications
   it records today.

   Step 4 searches for every application on the list, whatever its
   standing outcome: after a rejection or an offer, a later reply can
   still ask something of me (an interview for another opening, a form),
   and a newer outcome stands over the older. Step 1 spares more than
   this list: the company of every record.

3. **Confirmations** (C1941). Search the inbox for the confirmations job
   boards and hiring systems send when I apply, from the last 60 days
   (today less 60, in America/Los_Angeles):

   ```text
   ("your application" OR "application submitted" OR "application received" OR "thank you for applying" OR "thanks for applying" OR "applied to") after:<YYYY/MM/DD> in:inbox
   ```

   Nothing older than 60 days is read for this, and nothing older is
   recorded: on the first run that is the backlog the pass reconciles, and
   each run after searches the same 60 days again, which is meant (a
   message with a file is skipped unread, and a put of a file already kept
   answers `200`). The search also finds replies, rejections among them:
   step 3 keeps only confirmations, reads nothing else further, and counts
   only what it records. A reply it found is still the later steps' to read. Leave alone,
   unread, a message with any file step 2 found in the folder
   (`outcome-mail-<its id>.json`, `applied-mail-…`, `waiting-mail-…` or
   `going-on-mail-…`, or a `booking-…` that ends with its id):
   one message is one event, whatever its kind, and home refuses a second. Read each other result, and keep it only when all hold:

   - it confirms that an application of mine was sent: "your application
     was sent to", "thank you for applying", "we received your
     application". Not a job alert, a recommendation, a reminder to finish
     an application, a booking, scheduling or calendar confirmation (steps
     4 and 9 read those), a message about a reply, or anything about a job I
     didn't apply to;
   - it asks nothing of me (one that does is below), and says nothing of
     a booking: one that does either is never kept as an application, since
     step 7 would then trash what I need;
   - it names the company, and one role there or none, and the message
     itself, not only its thread, is in the inbox. One naming two roles,
     or a role with no company, is left. One naming the company and no
     role (a hiring system's "Thank you for applying to Acme") is kept with
     the title `Not stated` (`NOT_STATED`), but only when no record at that
     company, of any title, is within 30 days of it either way (in step 2's
     records, a pick or an `applied-…` item, debriefed or not, or one step
     3 kept today), and no `applied-…` item at that company of any age, nor
     one step 3 kept today, has the title `Not stated`: beside one, it most likely confirms that
     application, and the phone shows one application per fingerprint, so a
     second role-less one would hide the first. Read the confirmations that
     name a role before those that don't, so one that does is kept first
     (C2230). When there is at least one record at that company within
     30 days of it either way, and all of those records are exactly one
     application (as step 2 joins them, a role-less item being one of its
     own) that names a role and is on step 2's list or that step 3 kept
     today, it is that
     application's confirmation, known already: when it meets every other
     condition here and is not starred, its message is trashed, as a known
     one's is below (C2434). When those records are two applications or
     more, or one that is itself a role-less `applied-…` item (two roles
     through one hiring system read alike), or one whose only records step
     2's list leaves out (such as a pick not debriefed yet), it is left
     untouched, and a
     later run within the 60 days reads it again;
   - it is not one application (as step 2 reads it) with an application
     in step 2's list, nor with one step 3 kept today: that application is
     known already. When it meets every other condition here and is not
     starred, its message is trashed, as a kept one's is below (C2231);
     one starred, or whose trash fails, is read again on a later run within
     the 60 days. One that is one application only with a record
     step 2's list leaves out (a pick not debriefed yet) is recorded, and
     the two become one application on the list;
   - its company, title and place carry no line break or other control
     character (one that does can't pass the check, so it is left).

   **A confirmation that asks something** (an assessment to complete, a
   time to pick, a question) is never recorded as an application, whatever
   the conditions above say of its title, its roles or the list: one
   message holds one file, and what waits on me comes first. When it names
   one company and the message itself is in the inbox, step 3 writes it
   as a reply that waits: step 6's `waiting` file, its outcome what it asks,
   as step 5 reads it (`screen`, `interview`, `reply` or `offer`): when it
   asks more than one thing, the one that asks the most (`offer`, then
   `interview`, `screen`, `reply`), and when what it asks fits none of
   them (an automated question, a form), `reply`. It is checked and put as
   step 6 says. Otherwise it is left untouched.

   For each kept message, note the company, the title and the place as
   the confirmation names them, word for word with no space at either end
   (a place it doesn't name is `Not stated`, and so is a role it doesn't
   name), and the board it came
   through, one of `BOARDS`: the board that sent it (Indeed's confirmation
   is `indeed`), or the hiring system's (`greenhouse`, `lever`, `ashby`,
   `workday`), `linkedin` for LinkedIn's, and `other` for any other.
   Write it as one line of bare JSON, keys in this order, to a scratch file
   named `applied-mail-<message id>.json` (`applicationFileName`), with no
   line break at the end. Write it with this session's file-writing tool,
   never through a shell (`printf`, `echo`, a heredoc): its text comes from
   the email, and in a shell a `$`, a backtick or a quote in it would run.
   A `"` or `\` in a name is escaped as JSON escapes it (`\"`, `\\`).
   `sent` and `on` are as step 6 makes them. For the fingerprint, write
   `x|x|x` first: the check below then says the one the three make (`The
   fingerprint must be "…"`); write that in, and check again.

   ```text
   {"schema":"some-ui.job-application/1","id":"mail-<message id>","fingerprint":"<as the check says>","company":"<company>","title":"<title>","location":"<place>","board":"<board>","on":"<the sent day in America/Los_Angeles>","sent":"<the sent instant, UTC, to the second>","note":"Applied, by email"}
   ```

   Check the file and put it as step 6 checks and
   puts an outcome, under `$JOBS_MAILBOX_URL/v1/outcome/items/applied-mail-<message id>.json`:
   it must print `[]`, and `201` or `200` mean it is kept, `409` that an
   earlier pass read the message otherwise (the first reading stands).
   A kept one joins step 2's list as a record, as step 2 joins records.
   Only then, for `201` or `200`, trash that one message, unless it is
   starred, in which case step 7 trashes it once I unstar it (C2231, which
   moves C1943): the owner, 2026-12-12, "the APK
   should just receive that metadata and record it and then trash the
   email". The application is kept before the message goes, so what the
   board confirmed is in the record. `409`, anything else or no answer:
   trash nothing. A trash that fails is neither retried nor counted here:
   step 7 finishes it on a later day. A confirmation step 3 wrote as a
   reply that waits is never trashed here: only step 9 may, once I let it
   pass.

4. **Find replies.** For each application on step 2's list, search the
   inbox for mail since its day that names its company, by the same
   distinctive word step 1 matches (`acme` for `Acme Corporation`):

   ```text
   "<distinctive word>" after:<YYYY/MM/DD> in:inbox
   ```

   Gather every search's results first, and handle each message once,
   by its Gmail id, however many searches found it. The company it is
   from and the title it names decide which application it is about (the
   conditions below). One about an application step 2 didn't list is
   left. A message is counted at most once in the summary.

   **Confirmations of my steps** (#3843, C2110). A confirmation of a step
   I booked is that step's evidence, never a new step: the owner,
   2026-12-11, "this is just confirmation email … it feels like it's a
   task for me to do, but it's actually just coming up". With the step act
   on (step 8's second switch), before reading any result above, set
   `<scratch>` up as step 8's "What is owed" says, from what step 2
   fetched and step 3 kept, fetch the live decks into `<scratch>/brief/`
   as step 9 says, and run `steps` as step 9 does. Keep its `booked`: each
   step of mine that nothing ended and I didn't turn down, until a
   while after its day (one I did leaves once its job asks again). Its `trash` and `due` are step 9's, and `appointments`
   is only for `MAIL-EVERY.md`: do nothing with it here. Never add to it or skip one. For each, also search the inbox for
   mail since its `sent` day by its company's distinctive word (the
   fingerprint's first part, or its `company`), as above, and add the
   results to those gathered.

   A gathered message is a booked step's confirmation when all hold: it
   is from that step's company, or a hiring system or calendar writing
   for it, by the distinctive word of its name, with a domain's ending
   (`.ai`, `.com`, `.io`) left out as Inc is (`Bland.ai` and `Bland` are
   one); it was sent after that step's `sent`; it says that step is set
   (a booking or scheduling confirmation, a calendar invitation for it, a
   reminder of it); it asks nothing new of me (another round, another
   step, a time to pick again); and it could be for no other booked step.
   One company can have several (C3078): what the message says it confirms
   (a call, a test, an interview), the day it names, or its being in the
   thread of one step's own message tells which, when that fits just one.
   It is then no reply, matched or waiting, and gets no deck. When the
   step's `settle` is true, settle it as step 9 writes, checks and puts a
   settlement, `settled` `scheduled`, `evidence` `booking` for a
   confirmation or a reminder and `invite` for a calendar invitation, `on`
   the day it is set for when the message names one, and `due` as `steps`
   printed it; once kept, copy it into `<scratch>/outcome/`, so steps 8
   and 9 see it. When `settle` is false, its booking is known already:
   leave the message. Either way it stays in the inbox, untouched, and is
   read again on a later day, which is meant. A message that could be a
   booked step's confirmation but fails a condition, or that leaves any
   doubt, is read as below: a reply that waits, never a guessed
   settlement.
   With the step act off, skip this paragraph and the last.

   Leave alone, unread and uncounted, a message whose outcome is already
   kept: one with any file step 2 found in the `outcome` folder
   (`outcome-mail-<its id>.json`, `applied-mail-…`, `waiting-mail-…` or
   `going-on-mail-…`, or a `booking-…` that ends with its id),
   or one step 3 kept or tried to put today (a confirmation, which step
   4 has nothing to add to). One message is one event, whatever its kind:
   home refuses a second file for it. Its finish, if any, is step 7's. A message read on an
   earlier day and left untouched has no outcome, so it is read again,
   which is meant: a later day may know more. Read each other result and
   keep it only when all hold:

   - it is from one company I applied to, or from a hiring system writing
     for it, by that company's full name in its sender or its text; when
     it could fit more than one company I applied to (`Acme Health` and
     `Acme Robotics`), or is from or about two of them, leave it (a board
     writing for one, and a company named only in an ad, a footer or a list
     of jobs I might like, are not a second);
   - it is about one application: the title it names (and its place, when
     it names one) matches exactly one application at that company in
     step 2's list, and no other record of the last 120 days. When it could
     be read as more than one (`Software Engineer` and `Senior Software
     Engineer`, or one title in two places it doesn't tell apart), matches
     such a record the list leaves out, or matches only one at another company,
     leave it;
   - it was sent on or after that application's day (its `internalDate`'s
     day in America/Los_Angeles, as step 6 gives `on`),
     and the message itself, not only its thread, is in the inbox;
   - it says something happened to the application (below, step 5), not a
     job alert, a newsletter, a survey, a marketing note or a receipt for
     the application itself ("we received your application"), which step
     3 handles.

   An application whose title is `Not stated` is matched by no reply: a
   reply about it is a reply that waits (below). A message that names the
   company but no title is not matched, even
   when only one application there is in the list: I may have applied there
   on my own. Two applications it could answer, a message that only might
   be about the application, and one in a language the pass can't read
   with confidence are not matched either. Each of those, and each reply
   about a job no application on the list names, may still be a reply that waits
   (below); anything else is left untouched.

   **Replies that wait** (C1942). Then search for the replies that answer
   an application of mine but that step 4's searches by company didn't
   match, from the last 7 days, or, when the newest `sent` among the
   folder's files as step 2 listed them (before any put today) is more than
   7 days ago, back to that day (at most 60 days):

   ```text
   ("your application" OR "you applied" OR "applying" OR interview OR "phone screen" OR assessment OR "next steps" OR availability OR offer) after:<YYYY/MM/DD> in:inbox
   ```

   Leave alone a message with a file in the folder, one step 3 kept, one
   that confirmed a booked step (step 4), a board's message notice step 5
   matched (JM1), one step 4 matched to an application that step 5 read as exactly one
   outcome, and one this pass tried to put today, even if the put went
   unanswered (it may be kept). Read each other result, together with
   every message step 4 left unmatched, or matched but step 5 couldn't
   read as one outcome (never a board's notice step 5 left), that was
   sent in that window, and keep it as a
   reply that waits only when all hold:

   - it is from a company, or a hiring system writing for it, about an
     application of mine or a step in hiring me there, as the message
     itself says, whether or not step 2's list has that application (not a
     recruiter's first approach, a job alert, a newsletter, a survey or a
     receipt that asks nothing of me); it names the company in its sender or its text. One from or
     about two companies is left; a board or hiring system writing for the
     company (Indeed's "Acme sent you a message"), and companies named only
     in an ad, a footer or a list of jobs I might like, are not a second;
   - step 5 reads it as `reply`, `screen`, `interview` or `offer`: it asks
     something of me (of a message with several readings, the one that
     asks the most: `offer`, then `interview`, `screen`, `reply`). One
     step 5 reads only as `rejected` or `viewed`, or as nothing, is left
     untouched and uncounted: a rejection I can't pin
     to a job is never put before me, not even as a count (C1896);
   - the message itself, not only its thread, is in the inbox.

   A reply that waits is written in step 6, as a `waiting` file.

5. **What it says.** Each message kept in step 4 should say exactly one of:

   - `rejected`: they are not moving forward with me for this role;
   - `offer`: they offer me the job;
   - `interview`: they ask to set up an interview (more than a first call);
   - `screen`: they ask for a first call, a phone screen, or an assessment
     or a take-home to complete;
   - `reply`: a person wrote back and the next step waits on me (a question,
     a form, a request for availability or documents) that is none of the
     above;
   - `viewed`: they say my application was viewed, and nothing more.

   **A board's message notice** (JM1, below) is `reply`. A job board that
   carries messages between employers and me (Indeed, LinkedIn,
   ZipRecruiter) often sends only a notice that a company wrote to me there
   ("New Message from Acme - Data Analyst", "Log in to view and respond"),
   with the company's words behind its login. When step 4 matched it to an
   application on step 2's list, by the company and the title the notice
   names, it says a person there wrote about that application and the
   answer is mine to give on the board: it is `reply`, that application's
   outcome, and is never left "too vague to read" (the owner, 2026-12-12:
   the app "is not letting me know about this. That's a gap"). It is no
   uncertain reading (C1895): what it says is certain, and only the
   message's words are out of reach, which no outcome records anyway. Its
   deck's step (step 8) is the kind `reply`, done on the board: its
   link is the messages page of the board that sent the notice (by its
   sender's domain or a subdomain of it, or the board's relay for
   employers' messages: indeed.com or indeedemail.com is `indeed`,
   linkedin.com `linkedin`), as
   `BOARD_MESSAGES` (`src/application.ts`) gives it (as
   `portal`, or with the step act on as `{"via":"link","url":"…"}`), never
   the notice's own link, whose tracking the mailbox refuses, and never a
   ready reply, as the board's address is no person's; a board it doesn't
   list has no link (C2232). Any board notice kept as `reply`, matched as
   an outcome or kept by step 4 as a reply that waits (step 6), carries as
   its note that board's line in `BOARD_NOTICE_NOTES`
   (`src/outcome.ts`), the board again by the notice's sender's domain, so
   the phone badges the reply with the board's name (C2235); a board the
   table doesn't list writes the usual note. A board sends a notice for each
   message and reminds me of an unread one, so read an application's
   notices oldest first, and leave a notice sent more than 14 days ago
   (by then I have seen it on the board), or one sent within 7 days after
   a `reply` of that application kept by an earlier pass or read as
   `reply` earlier in this one, whatever its put then answers: what waits is on the phone already. A left notice
   is not read again as a reply that waits, today or on a later day, and
   stays in the inbox: it may be a new message from the employer. A
   notice that names no role, or a role no application on the list
   matches, is read as before, since a board sends the same notice for an
   employer's first approach. A hiring system's own
   portal (Greenhouse, Workday) is the employer's, as step 8 says: its
   notice is read as any reply is.

   A message that fits none, or more than one, isn't recorded against the
   application: step 4's search for replies that wait reads it again. Keep its
   Gmail message id (the message's, never its thread's, exactly as Gmail
   gives it, such as `18c2f0a9b3d4e5f6`) and its `internalDate`, the milliseconds since 1970
   Gmail gives it. Never use its `Date:` header.

6. **Keep it, then trash a rejection or a board's notice.** For each message from step 5, and
   each reply that waits from step 4, write
   its outcome as one line of bare JSON, keys in this order, to a scratch
   file named `outcome-mail-<message id>.json` (`outcomeFileName`), with no
   line break at the end, with this session's file-writing tool, never
   through a shell (a reply that waits carries a company's name from the
   email). `sent` is `internalDate` cut to
   the second, with no fraction, in UTC (`1765131730987` is
   `2025-12-07T18:22:10Z`: `date -u -d @1765131730 +%Y-%m-%dT%H:%M:%SZ`),
   and `on` is that instant's day in America/Los_Angeles:

   ```text
   {"schema":"some-ui.job-outcome/1","id":"mail-<message id>","fingerprint":"<the application's>","outcome":"rejected","on":"<the sent day in America/Los_Angeles>","sent":"<the sent instant, UTC, to the second>","note":"A rejection by email"}
   ```

   A reply that waits (step 4) is written instead to
   `waiting-mail-<message id>.json` (`waitingFileName`): the company as
   the message names it, word for word with no space at either end, and
   no fingerprint and no title:

   ```text
   {"schema":"some-ui.job-waiting/1","id":"mail-<message id>","company":"<company>","outcome":"interview","on":"<the sent day in America/Los_Angeles>","sent":"<the sent instant, UTC, to the second>","note":"An interview asked for by email"}
   ```

   The note is the one `OUTCOME_NOTES` gives that outcome, word for word, so
   the same message read on two days is the same bytes. A board's message
   notice (step 5) is the one exception: its `reply` writes, word for word,
   its board's line in `BOARD_NOTICE_NOTES`, the board that sent it by its
   sender's domain, and the usual note for a board the table doesn't list. Check it as `ROUTINE.md` §8
   checks the digest:

   ```sh
   pnpm --filter @some-ui/job-desk check <scratch>/<its file>
   ```

   It must print `[]`; a file that can't be made to pass isn't put, and its
   message is left untouched. Then put it, once:

   ```sh
   curl -sS --max-time 30 -X PUT \
     -H "Authorization: Bearer $JOBS_MAILBOX_TOKEN" \
     -H "Content-Type: application/json" \
     --data-binary @<scratch>/<its file> -w '\n%{http_code}\n' \
     "$JOBS_MAILBOX_URL/v1/outcome/items/<its file>"
   ```

   `201` (added) and `200` (unchanged: this exact file is already kept, on
   the mailbox or already on home) mean it is kept. Only then, and only for
   an outcome `rejected` or `viewed`, or a board's message notice matched as its
   application's `reply` and written with its board's line in
   `BOARD_NOTICE_NOTES` (step 5; C2435), trash that one message: a viewed asks nothing, and a notice's words are behind the
   board's login, where I answer it, so neither email holds anything I need. `409` means an earlier pass read the
   message otherwise: the first reading stands, so trash nothing, and say in
   the summary that a reply was read two ways. Anything else (or no
   answer): trash nothing, don't retry, and say in the summary that a file
   couldn't be put. A
   trash that fails, or a starred message that can't be trashed, is
   neither retried nor counted here: step 7 finishes it on a later day
   (a starred one once I unstar it).
   Every other outcome's message, and every reply that waits (a board's
   notice step 4 kept as one included), and a notice from a board
   `BOARD_NOTICE_NOTES` doesn't list (written with the usual note, which
   step 7 can't tell from a person's reply), stays in the inbox: I must read it
   to act on it (C2433), and the message is there when I go to answer it. A reply that
   waits is never trashed here: only step 9 may, once I let it pass. One
   email may reject one job and ask about another: it is one that fits more
   than one reading (step 5), so its rejection is never kept, as step 7
   would then trash what still asks.

7. **Finish.** A rejection, a viewed or a board's message notice whose outcome is
   kept, or a confirmation whose application is kept, but whose message an
   earlier pass couldn't trash (its trash failed, or it stopped in
   between) is finished here, whatever the application's standing now and
   however old it is. Code decides which (`src/finish.ts`): into a
   folder of step 7's own, `<scratch>/finish/` (empty it first if it
   exists), copy the `outcome` items step 2 fetched, and no file put today
   (today's failures wait for the next run), into `outcome/`, each under its own
   name, and `index.json`, `decisions.json` and `decisions/` as step 2 left
   them. Create `outcome/`, and leave it empty only when step 2 fetched none:
   `finish` stops on a missing folder, so a misnamed one never reads as
   empty, and it stops as `applications` does when it can't tell what I took
   back.
   Then run

   ```sh
   pnpm --filter @some-ui/job-desk finish <scratch>/finish
   ```

   It prints the ids to finish: each kept outcome `rejected` or `viewed`,
   or `reply` with a board's note (a notice, C2435; those recorded before
   this trash go this way, as viewed ones do), that I didn't take back
   (whatever its age), and each `applied-…` item (a confirmation step 3
   recorded, C2231; an application can't be taken back on the phone), each
   message once, and none that also holds an ask, a booking or an outcome I
   took back (TM1, `src/trash.ts`).
   Never add to it or skip one. For each, ask Gmail for that one
   message's labels by the Gmail id after `mail-`, never its text. If it is
   still in the inbox and not starred, trash it; if it is in Trash or
   gone, there is nothing to do. Nothing else is read or put, and nothing
   here is counted: a failure is tried again the next run.

   Taking an outcome back on the phone keeps its message only if the
   pass hadn't trashed it yet: most are trashed the day they are read. The
   pass never takes anything out of Trash. Gmail keeps a trashed message
   30 days, and I can bring one back from there myself.

8. **The deck** (JOBMAIL-STEP, #3789).

   **Deck step: on.**

   The line above is this step's own switch. Unless it reads exactly
   `**Deck step: on.**`, skip this step and say in the summary that the
   deck step is off: a missing line or any other word counts as off.

   **Step act: on.**

   The line above chooses the deck's version, and also switches step 9's
   deadlines (JOBMAIL-ACT). Unless it reads exactly `**Step act: on.**`,
   write `some-ui.job-brief/2`: the six cards below without `highlights`
   and `lowlights`, and the step's page as `portal` (the link, or null).
   It is turned on, by a PR that changes this one line, once home keeps
   `/3` and `some-ui.job-step/1`, and once I have installed a phone build
   that reads them; until then home would refuse both.

   Why it exists (the owner, 2026-12-09, verbatim on #3789): "by the time I
   get any reply back, and conditional, and specifically, the next
   follow-up, it's very likely that I don't even remember the company, I
   don't remember the job I applied to specifically, I don't remember the
   description, I don't know anything about the company … So first, it's
   like what that next follow-up is. Second, it's a series of cards that I
   go through to basically ramp up on the context of A, the job itself, and
   B, the company itself. And then after those, then I basically say whether
   I'll decide to go through … the routine that finds that job already has
   done that preparation and has already set up those cards." Their answer on
   the cards: "Context plus fit".

   If this session can't run a web search and an HTTPS GET, skip the step
   and say so in the summary: the replies stay owed for a later day.

   **What is owed.** After step 7, list the mailbox's `brief` folder, live
   and archived (`/v1/brief/items` and `/v1/brief/archived`, each from
   `after=0` and paged as step 2 lists a folder), and write every name, as
   one JSON array, to `<scratch>/brief.json`. Copy every `outcome` item step
   2 fetched, and each file this pass put today that the mailbox kept
   (`201` or `200`, never one answered `409` or not at all), into `<scratch>/outcome/`, under its own
   name; step 2 left what I recorded in `<scratch>`. Then:

   ```sh
   pnpm --filter @some-ui/job-desk owed <scratch>
   ```

   It prints `now`, the replies this run writes a deck for (a step already booked first,
   by its day, then those since `MAIL-EVERY.md`'s start day, then any before it, each oldest first),
   and `later`, how many wait for a later run (`MAX_OWED_PER_RUN`). A reply sent before `since` (step 2)
   is owed none, nor a day in step 9: what I said of it may no longer be listed
   (C2961). Its step isn't in step 4's `booked` either, so a reminder of it
   is read as any reply is. That is rare: a step with no live deck isn't
   listed anyway, and a deck leaves the mailbox about 90 days after it is
   put. It is the reply's age that counts, never the job's: a new
   reply that asks something of me, about an old job, is read, kept and given its deck as any other. Each names its `outcomeId` (`mail-<message id>`), the application's
   `fingerprint` (null for a reply no application was matched to, which
   names its `company` instead) and the `outcome`. Never add to it or skip
   one. For each:

   1. **The step.** Read the message by the id its `outcomeId` carries
      (never its thread's other messages, never its `Date:` header). For a
      board's message notice (its note a line of `BOARD_NOTICE_NOTES`),
      read nothing: steps 6 and 7 may have trashed it, and its words are
      on the board anyway. Its step is the kind `reply`, `by` and `minutes`
      null, done on the board's messages page as below. Its
      kind is one of `NEXT_STEP_KINDS` that the outcome allows
      (`KINDS_OF`): a `screen` is `phone-screen` (a first call to book or
      take) or `assessment` (a test or take-home to complete); an
      `interview` is `interview`; a `reply` is `form` (a form, answers,
      documents or my availability to send) or `reply` (write back to a
      person); an `offer` is `offer`. `by` is the day they ask it by, or the
      day they set it for, as `YYYY-MM-DD` in America/Los_Angeles, else
      null; `minutes` is how long they say it takes, else null; `portal` is
      the `https:` link in the message where I do the step (the booking
      page, the assessment, their portal), written as the message gives it,
      even when it carries a token of mine or goes through the sender's
      click tracking: it is how I get there, and it goes only to the Jobs
      mailbox and home (C1988). Never a link that unsubscribes, changes my
      email settings or only shows the message in a browser; with no link
      to the step, `portal` is null. For a board's message notice (step 5),
      the step's page is the board's messages page (C2232). Nothing else of the message is written.

      With the step act on, `/3`'s step has `act` instead of `portal`, how
      "Do it" on the phone does the step (C2042):
      `{"via":"link","url":"<that page>"}` when the step is done on a page;
      `{"via":"reply","to","subject","body"}` when it is done by answering
      the email (confirming a time they offered, accepting an offer,
      sending my availability): `to` is the address the message came from
      (its `Reply-To` when it has one), `subject` is the message's own with
      `Re: ` before it (once), and `body` is a short reply, at most 1,500
      characters, that does what the step asks and nothing more: a greeting
      with no name, the answer, thanks, and no signature. Where the answer
      is a choice only I can make (which of several times), the body names
      what they offered and asks me to choose by leaving `[choose one]`
      where the choice goes. Never a word of my résumé, no promise, no
      figure about pay. With neither a page nor an address, `act` is null.

   2. **The job and the company.** With a fingerprint, take the company and
      title as the record names them: the `posting` of the pick
      in step 2's `picks` with that fingerprint, else the application read from mail
      (`applied-…`), else the fingerprint's own parts. Without one, the
      entry's `company`, and the title the message names, else null. Search
      the web for the posting (the title at the company) and for the
      company: what it does, its size and how it is doing, recent news. Read
      the pages, never a snippet; prefer the company's own site, the
      posting itself, and reputable news. Every point cites a page you read
      (`sources`, `s1` to `s12`). A search carries only the company's name
      and the role's title, both public already (for a reply with no
      application, as the message names them): never my name, my résumé's
      words, a fingerprint or any other word of the message.
   3. **The fit.** Read the résumé evidence as `ROUTINE.md` §1 says, and the
      posting. `fit-for` and `fit-against` restate what the evidence says,
      citing it as a digest's fit does
      (`{"evidence":"personal · Natera, 2019–2020"}`). Never claim what the
      evidence doesn't make: `fit-for` never names a `FORBIDDEN_TERMS` word,
      which `check` refuses; `fit-against` may, as something I lack.
   4. **Write** `<scratch>/job-brief-<outcomeId>.json`, with this session's
      file-writing tool, never through a shell, with the cards in order:
      `step`, `job` (the title, and what the description asks), `company`
      (what it does, its size and how it is doing), and, with the step act
      on, `highlights` and `lowlights` (what speaks for and against the
      company and the role, as the pages say: its funding, news, reviews,
      the place and the pay; the owner, #3789: "some highlights,
      lowlights"), then `fit-for`, `fit-against`, and `suggestion`: `go` or `no-go` on going
      through, with the reasons that decide it, a suggestion, not a ruling.
      Each card past the first is one to three points of at most 25 words,
      plain and first-person where it speaks of me. When the message
      surely asks for more than the deck's step, as step 9 tells it, the
      suggestion's first point is, word for word,
      `{"text":"Their email asks for something else too. Read it in Gmail: saying no here answers only this.","cites":[{"source":"s<n>"}]}`,
      with `{"id":"s<n>","url":"https://mail.google.com/","title":"their email"}`
      the last of `sources` (so at most 11 others): the one point that cites
      no page you read. Never write it on a doubt, nor for news of another
      job, which asks nothing: it would send me to a rejection (C1896)
      (JM2). `outcome` is the
      entry's; `written` is now, UTC.
   5. **Check** it, and fix every finding until it prints `[]`; one that
      can't be made to pass isn't put:

      ```sh
      pnpm --filter @some-ui/job-desk check <scratch>/job-brief-<outcomeId>.json
      ```

   6. **Put** it, once, as step 6 puts a file, to
      `$JOBS_MAILBOX_URL/v1/brief/items/<its name>`. `201` and `200` mean it
      is kept. `409` means the mailbox holds another file under that name:
      that one is the record, so don't retry. Anything else: don't retry.
      A deck is never put over another; a correction is a new name (`-r2`),
      and only when I ask for one.

   A deck nothing could be put for stays owed, and a later day writes it.

9. **Steps I answered or left** (JOBMAIL-ACT, #3789). After step 8, have
   `<scratch>` hold what its "What is owed" sets up (set it up so, if step
   8 was skipped), and fetch each `job-brief-…` name the live listing
   (`/v1/brief/items`) gave into `<scratch>/brief/` under its own name (`/v1/brief/items/<name>`). An
   archived deck answers `410`: skip it, and never ask for it back; its
   step is not looked at. Then, with today
   in America/Los_Angeles:

   ```sh
   pnpm --filter @some-ui/job-desk steps <scratch> <today YYYY-MM-DD>
   ```

   It prints `trash`, `due` and `later`. Never add to any list or skip
   one.

   **A reply that waits on me no more.** Each id in `trash` is a message whose
   every ask is over, and that holds nothing else to keep it for (TM1,
   `src/trash.ts`): I let it pass on the phone (the owner, 2026-12-10: "I don't
   feel comfortable, so actually you can go ahead and trash the email") or did
   it, its day passed, or another of the ways `src/over.ts` holds (TM3, C3168).
   Code is what makes the pass sure of it, so these are the only replies that
   ask something it trashes. Ask Gmail for that one message's labels by the Gmail id after
   `mail-`: if it is in Trash, gone, out of the inbox or starred, there is
   nothing to do. A board's message notice (its note a line of
   `BOARD_NOTICE_NOTES`) asks one thing, so in the inbox it is trashed by
   its labels alone. When its deck in `<scratch>/brief/` carries step 8's
   line that the email asks for something else, leave it in the inbox
   without reading it: that is settled, and no later reading undoes it.
   Otherwise read that one message, never its thread's others, and trash it
   only when all it asks of me is the one thing its file was kept for (its
   deck's step, when it has a deck). One email keeps one file, so what else
   it asks was never put before me, and isn't over with it (JM2, #4598).

   It asks for **more** when its own words ask another step or a question
   of me for the same job, or anything of me about another job. Several ways
   or times to do the one thing, a greeting, a signature, a survey or an
   unsubscribe link in the footer, and an earlier message quoted below are
   not more, unless its own words point me to them. News of another job (a
   rejection, say) asks nothing of me, but it was never recorded: leave that
   email too, and say nothing of it anywhere (C1896). When it asks for
   more, or there is any doubt, leave it in the inbox, exactly as it was:
   the next run looks again. Nothing is put, and nothing here is counted. A changed mind after the
   trash is undone from Gmail's Trash, which keeps a message 30 days; the
   pass never takes anything out of Trash.

   **Deadlines.** With the step act off (step 8's second switch), skip
   this and say in the summary that deadlines are off. Otherwise, for each
   entry in `due`, a step I neither marked on the phone nor the pass
   settled, whose day has passed (the owner, 2026-12-10: "if I haven't
   confirmed in the APK that I've done it, that's the first gate … that
   routine on the deadline will also look at the email to find if there
   were such emails, and based on those two gates, you can confidently
   make a declaration"):

   1. Search my inbox, and only my inbox, for messages sent after the
      entry's `sent`, from the company (by the sender's domain the deck's
      reply came from, or the company's name), that show the step's side
      effect: a booking or scheduling confirmation (`booking`), a calendar
      invitation for it (`invite`), or a thanks for completing an
      assessment, a form or what they asked (`completed`). Read only what
      decides it; nothing of a message is written.
   2. Settle it: a booking or invite is `scheduled`, with `on` the day it
      is booked for, in America/Los_Angeles, when the message names one; a
      completion is `done`; nothing found is `lapsed`. Which of a company's
      steps it shows is told as step 4 tells a confirmation's. When what you read
      fits none of these, or more than one step of the company could be
      its side effect, write nothing: the step stays due and a later day
      looks again. A message wrongly read could tell me a step lapsed that
      I took.
   3. Write `<scratch>/step-<outcomeId>.json` (`stepFileName`) with this
      session's file-writing tool, one line of bare JSON, keys in this
      order, `due` as `steps` printed it:

      ```text
      {"schema":"some-ui.job-step/1","id":"step-<outcomeId>","outcomeId":"<outcomeId>","due":"<due>","settled":"scheduled","on":"<the day>","evidence":"invite"}
      ```

      A `done` carries `"evidence":"completed"` and no `on`; a `lapsed`
      carries neither.

   4. Check it as step 6 checks a file, until it prints `[]`, and put it
      once to `$JOBS_MAILBOX_URL/v1/outcome/items/<its name>`. `201` and
      `200` mean it is kept; `409` means it was settled otherwise before,
      and that one stands; anything else: don't retry, and the step stays
      due.

   What was found stays where it is for this run: a later run's `trash` says
   whether an email of it may go.

**In the summary,** by count only, never by subject, sender or company,
and never in a way that says how many were rejections (C1896): whether
the pass ran, was off, or stopped, and why (waiting for files on their
way back is one reason); how many
promotions step 1 trashed, and how many it spared for naming a company I
applied to and for nothing else (not one that also reads as a
confirmation or a reply, which can be a rejection); how many applications it recorded from confirmations; how many replies
it recorded against an application that wait on me (a reply, a screen, an
interview, an offer), by outcome, and how many as viewed; how many replies
that wait it recorded with no application, by outcome, a count apart from
those; and whether any file couldn't be put or a reply was read two ways
(a `409`), with no number and no word of which kind or outcome: a count
of them, beside the counts of what was kept, would say how many
rejections there were. A failed
or held-back trash is never counted: step 7 finishes it. Never a count of replies trashed, or of every
message trashed: on a day with no promotion trashed, either would be the
number of rejections. Nor a count of what it read and left untouched: most
of that is rejections it couldn't pin to a job (C1896).
Of step 8: whether it ran, was off or was skipped, and why; how many decks
it put, how many couldn't be put, and how many wait for `later`, by count
only: a deck asks a next step, never a rejection, so its count says nothing
of them. Of the confirmations of my steps (step 4): how many steps they
settled, and how many couldn't be put. Of step 9's deadlines: whether
they ran or were off; how many
steps it settled, by how (scheduled, done, lapsed), how many it left due
for being unsure, how many couldn't be put, and how many wait for `later`.
Never a count of replies step 9 trashed: that is the phone's record, not the
pass's, and one that ended with its application would tell of it (C1896).

## Promises

**JM1: A board's message notice about a known application is recorded, then trashed.**

- _Claim:_ MAIL.md has the pass record, as that application's `reply`
  outcome, a board's notice that a company wrote to me there with its words
  behind the board's login, when step 4 matched the notice to an
  application on step 2's list by the company and title it names, unless it
  was sent more than 14 days ago or within 7 days after a `reply` of that
  application kept before or read earlier in the same run; and, when the
  board has a line in `BOARD_NOTICE_NOTES`, only once the mailbox keeps
  that outcome (`201` or `200`) and while I haven't taken that
  outcome back, in a decisions file of any age, trashes that one message, never its thread and never while it
  is starred or another file kept of it holds it (TM1, `src/trash.ts`), in step 6 or, on a later run, in step 7, whose list
  `finishWork` (`src/finish.ts`) decides; and in steps 6 and 7 trashes no
  other `reply`, nor a notice from a board the table doesn't list (step 9
  trashes one that waits on me no more, C3168, under its own rule).
- _Family:_ each job board that carries messages (Indeed, LinkedIn,
  ZipRecruiter) × the notice's shape (a subject naming the company
  and the role, a body that is only a link, or the role named only in the
  body) × the application's record (a pick, or an `applied-…` item,
  including one step 3 recorded the same run) × its notices' order (the
  first, a reminder within 7 days of a kept reply, one after that, several
  in one run) × its trash, for a board the table lists (the same run, a
  later run after a failed trash or a stop, a notice kept before the trash
  was written, a starred one, one whose outcome I took back) × the
  age of the decisions file that took it back or recorded the application
  (in the mailbox, archived from it, or shared since home last put its
  index; #4295).
- _Falsified by_ a hunk of this file that removes, narrows or rewords step
  5's "A board's message notice" paragraph or its `reply` bullet so a
  matched notice the Claim covers (sent in the last 14 days, and not within
  7 days after a kept `reply` of its application) could fit no outcome or
  one other than `reply`, or that shortens the 14 days or lengthens the 7; that drops from step 2's list, or from step 4's
  company search, any application step 2 lists or step 3 adds that day
  (an `applied-…` item included); that makes step 1 trash a message naming
  the company of a record; or that adds a condition in steps 2 to 6 under
  which a matched notice is left or not put; or that removes, narrows or
  rewrites step 6's writing, checking or putting of an outcome or a
  waiting file so a matched notice's could go unwritten or unput; that
  removes or narrows step 6's or step 7's trash of a kept notice, or lets
  either trash one before its outcome is kept, one a `withdrawals` names, a
  starred one, a thread, a notice step 4 kept as a reply that waits, or one
  step 5 left; or that stops steps 5 and 6 writing a listed board's line as
  a matched notice's note; or that lets step 6 or step 7 trash a `reply`
  whose note is not a line of `BOARD_NOTICE_NOTES` (a person's reply, or an
  unlisted board's notice), or that has step 7 trash anything but the ids
  `finish` prints; or that widens what step 5 reads as a board's message
  notice (a sender that is not the board's domain or its relay, or a
  hiring system's own portal, which step 5 reads as any reply), so a
  person's reply could be written with a board's line. Also a
  hunk of
  `src/outcome.ts` that removes `reply` from what an outcome may be or its
  note, or narrows `noteFindings` or `BOARD_NOTICE_NOTES` so a line step 6
  writes for a matched notice fails the check, rewords or removes a line of
  `BOARD_NOTICE_NOTES` (a notice kept with the old words would no longer
  read as one), changes `noticeBoardOf` so a kept notice's note reads as
  no board's or another note reads as a board's, or adds a line equal to a
  value of `OUTCOME_NOTES`; of `src/finish.ts` or `src/trash.ts` that has `finishWork` return
  a `reply` without a board's note, a waiting file or one a withdrawal
  names, or leave out a kept notice, or that moves or renames it, or that removes, renames,
  moves or rewords `missingFolderProblem` so a missing folder's message no
  longer puts copying step 2's files before making it empty, or drops it
  from `src/index.ts`'s export; of `scripts/applications.mjs`
  or the `applications` script in `package.json` that stops it printing all
  `applicationsIn` gives; of `src/applications.ts` that has
  `applicationsOf` give an answer when home's index is missing or carries no
  `applications`, names a file in `unread`, or lacks a listed file the run
  doesn't have, or leave out a `takenBack` id, a newer file's `withdrawals`
  or a pick either took, or that moves or renames it; of
  `scripts/finish.mjs`, `runDir`, `parsedIn`, `requiredIn`, `namesIn` or
  `applicationsIn` in `scripts/run-dir.mjs`, `withdrawnIn` in
  `src/step-work.ts`, the `finish` script in `package.json` or
  `src/index.ts`'s export that stops `finish` passing it every `.json`
  file of the folder's `outcome/` and what `applicationsIn` reads, or runs
  anything else,
  or that stops `requiredIn` throwing `missingFolderProblem`'s message for
  a missing folder; of
  `src/__tests__/finish.test.ts`, `src/__tests__/applications.test.ts` or
  `src/__tests__/outcome.test.ts` that weakens or deletes a check "Why not enforced" names below; of `src/application.ts` that removes a page of
  `BOARD_MESSAGES` for a board `BOARD_NOTICE_NOTES` lists (its deck would
  have nowhere to answer); or of `src/decisions.ts` that
  removes `reply` from `OUTCOMES`.
- _Scope:_ `packages/job-desk/MAIL.md`, and `reply` as an outcome and its
  notes (`noteFindings`, `BOARD_NOTICE_NOTES`, `noticeBoardOf`) in `src/outcome.ts`,
  `src/waiting.ts` and `src/decisions.ts`; `trashable` in `src/trash.ts`; `finishWork` and
  `missingFolderProblem` in `src/finish.ts`, their export in `src/index.ts`, `scripts/finish.mjs`,
  `scripts/applications.mjs` and its script in `package.json`,
  `applicationsOf` in `src/applications.ts`,
  `runDir`, `parsedIn`, `requiredIn`, `namesIn` and `applicationsIn` in
  `scripts/run-dir.mjs`,
  `withdrawnIn` in `src/step-work.ts`, and the `finish` script in
  `package.json`; `BOARD_MESSAGES` in `src/application.ts`; and those
  checks in `src/__tests__/finish.test.ts`,
  `src/__tests__/applications.test.ts` and `src/__tests__/outcome.test.ts`.
- _Why not enforced:_ what home's index says is paulgsc/server's
  (`mailbox::index::applications`, and its tests): no hunk here can change
  it, so no review here holds it. The pass is a session following these words while
  it reads mail. No code classifies a message, so no lint, type or test
  can see whether a message is a notice, nor that step 6 trashes it; a
  test could only re-read the schema, which already holds `reply`. A person
  checks the hunk. What code can decide is held by tests: which kept files
  step 7 finishes (`finishWork`, `finish.test.ts`), the words `finish`
  stops with on a missing folder (`missingFolderProblem`, the same file), what
  the pass knows once a decisions file has left the mailbox, and that it
  stops when it can't know (`applicationsOf`, `applications.test.ts`), that no board's line is
  an outcome's own note, and that every board with a line has a messages
  page (`outcome.test.ts`).
- _Tolerance:_ a notice for an application the pass doesn't know (applied
  elsewhere, or more than 120 days before) or naming no role is left, as
  an employer's first approach looks the same. A second message from the
  employer within 7 days after a kept reply is left with the reminders, and a
  hiring system's own portal's notice is read as any reply is. A
  rejection sent through the board's messages is recorded as a `reply` that
  waits on me (C2233): the notice can't tell them apart, and only opening
  the message on the board does. A notice whose trash fails stays until a
  later run's step 7 trashes it, and a starred one until I unstar it. A
  notice from a board `BOARD_NOTICE_NOTES` doesn't list (ZipRecruiter
  today) is recorded but stays in the inbox, and so does a notice step 5
  left. What I took back in a decisions file shared more than 150 days ago is
  missed when home can't read that part of the file: home names such a file
  only while it is younger, so that one bad entry doesn't stop the pass for
  good (C2933), and Gmail keeps what is trashed 30 days.

**JM2: One request being over never trashes an email that asks for more.**

- _Claim:_ MAIL.md's step 9 trashes a reply whose ask is over (TM3) only once it has read
  that one message then and found it asks nothing of me beyond what its file
  was kept for and tells nothing of another job, any doubt, or a deck that
  says it asks for more, leaving it in the inbox, except a board's message
  notice; and step 8 has a deck whose message surely asks for more say so in
  the suggestion's first point, and never for news of another job. While
  `**Every message: on.**`, this is of a message in no `run-mailseen-` list:
  one in a list had each of its requests kept on its own (C3084), so code decides its
  trash (TM1, TM2; `MAIL-EVERY.md`, step 8).
- _Family:_ what else the message asks (another step for the same job,
  another job's request, a question among the instructions, news of another
  job, an old request quoted, a footer's survey, nothing) × the
  file it was kept as (an outcome matched to an application, or a reply that
  waits) × whether it has a deck, and one from before this said so.
- _Proof:_ the four parts of this declaration: a session reads and does it, so
  no test can hold it.
- _Tolerance:_ a second request the session misses on that read is trashed
  with the email, which Gmail keeps 30 days. One let pass and trashed before
  this rule isn't looked at again. The phone still says the email of any I
  let pass goes to the trash.
- _Falsified by_ a hunk of this file or of `MAIL-EVERY.md` that has the pass
  trash a reply whose ask is over that is in no `run-mailseen-` list
  without reading it, but for a board's notice, or on a doubt; that has it
  read less than the whole of that one message; that drops, rewords or
  moves the line step 8 writes, or the condition it is written on; that
  removes, renames or moves this file; or that narrows what counts as asking
  for more, widens what doesn't, or widens which messages are trashed by
  their labels alone.
- _Scope:_ `packages/job-desk/MAIL.md`, steps 8 and 9, and what
  `packages/job-desk/MAIL-EVERY.md` says of them in its steps 7 and 8.
- _Why not enforced:_ what an email asks is known only to the session reading
  it, and an email in no list keeps one file, which has no place for a second
  request;
  no lint, type or test sees either.
