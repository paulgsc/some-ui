# The mail check, every message

What the mail pass (`MAIL.md`) does instead once its **Every message** switch
reads `on`: every message that reaches my inbox from the start day on is
accounted for, and each thing one asks of me is kept on its own (#4548). Until
then nothing here is followed.

`MAIL.md` still holds what this file doesn't change: its switches and their
stops, what the pass may do, what may leave the mail, steps 1 and 2, how a
file is written, checked and put (step 6), how the deck's research is done
(step 8), and its promises. This file replaces steps 3 to 7 and 9, and the
summary. Where the two differ, this one stands.

Beside what `MAIL.md` says may leave the mail, this adds when a step of mine
is, how and where we meet and the link that joins it, and that an application
goes on (step 5), each job a board suggests (step 5), the ids of the messages read (step 6), the last day
of an ask I couldn't be shown (step 5), codes that say
which emails go together and the job an email names (step 6), and the exact words
that ask one request, with its attachments' names (step 7).

**Start day: 2026-12-31.**

The PR that turns the switch on writes the day here, as `YYYY-MM-DD`: the day,
in America/Los_Angeles, that the last check that read mail the old way
finished, and never a later one, or the mail that came after it would be read
by neither. What both read is known by its files and kept once. Mail from
before it is not reviewed again, but once, by the line below. Unless the line holds a day, the switch counts
as off.

**Older mail from: off.**

The checks before the start day read my mail too, by other rules, and left
some job mail they could have kept. While the line above holds a day, as
`**Older mail from: YYYY-MM-DD.**`, mail sent from that day on and before the start
day is read once by these rules ("Older mail", after step 7; C3220), a few
emails a run and only once every new one is read. Any other word is off, and
that part is skipped. It is turned on by a PR that writes there the day the mail
pass first ran, **not before 2027-01-08**: until then home could tell my
phone that a reply waits, of one that is over. And only once a run has read
new mail whole by itself. It is turned off by another once a run says that
the older mail is all read, or to stop it: what was kept stays kept.

**Where finished mail goes** (C3217): job mail leaves the inbox for a hidden
Gmail label, `Jobs kept` (step 8), where a later run can still find it.
Wherever this file or `MAIL.md` says that a job email is trashed, this check
moves it there instead. Only a promotion of step 1 goes straight to Trash, and
never one about a job: an id the commands of step 8 print, and a confirmation,
is job mail whatever its Gmail category, and a promotion from a job board or a
hiring system, or that suggests a job, is never trashed (#4721). So beside what `MAIL.md` says the pass may do, it
may list Gmail's labels, make that one, and move a message of step 8 from the
inbox to it, and, while **Empty the kept label** is on, search that label and trash from
it what step 8 says. It gives and takes no other label.

**Empty the kept label: off.**

Unless that line reads exactly `**Empty the kept label: on.**`, nothing leaves
`Jobs kept`, and the part of step 8 about it is skipped.

**Suggested jobs: off.**

Boards also email me jobs I never applied to. The line above is the switch for
keeping them (**Suggested jobs**, #4721). Unless it reads exactly `**Suggested jobs: on.**`, an
email that does only that is `unrelated` and stays in the inbox, and no job is
kept from any email. One kept while it was on is still let go as step 8 says,
but an email that no list settled and that has a `suggestion-…` file already
is `unsure`, never `unrelated`: another of its jobs may not be kept. It is turned on by a PR that changes this line, once the
mailbox and home take `some-ui.job-suggestion/1` and I run a phone build that
reads it.

Those that came before it was on are in the lists as `unrelated`, or in none, and
no check opens them again: they stay in the inbox. Reading them is work of its
own (#4747).

**Codes that tie emails: off.**

The line above is the switch for keeping codes that say which emails go
together (C3178, #4720), so the phone can show one company's as one. Unless it
reads exactly `**Codes that tie emails: on.**`, the part of step 6 about them is
skipped. It is turned on by a PR that changes this line, once the mailbox and
home take `some-ui.job-ties/1` and I run a phone build that reads it; and it is
turned off again before home goes back to an older build, which refuses such a
file for good.

Of an email these hold: a code of its thread, its meeting link, its scheduling
link, its posting and its sender's site, whether that site reads like the
company's name, and the job it names. A code is a cut-short hash with no key.
It hides what it was made from, but not from someone who can read the file and
already suspects one exact link or site: they can make its code and compare
(C3179).

**Tell of an ask left in my inbox: off.**

The line above is the switch for one yes or no in step 9's record, `asksLeft`, from
which the phone says that an email asking something of me couldn't be kept and is still in
my inbox (C3221). Unless it reads exactly
`**Tell of an ask left in my inbox: on.**`, no entry of step 6 has `asks` and no
record has `asksLeft`. It is turned on by a PR that changes this line, once the
home that reads it runs and I run a phone build that says it; and turned off
before home goes back to an older build, which can't read such a record.

It speaks only of an email sure to ask something of me. One that is `unsure` for
any other reason may hold a rejection: the phone is told nothing of it (C1896).

**What it can't see.** The Gmail connector never returns Spam, and may hold
back mail it finds suspicious without saying so. So this covers the inbox as
the connector lists it. Never say more than that anywhere.

## 1. Say the run began

Note the time as `<started>`, in UTC to the second (`2027-01-20T15:00:00Z`).
Write, check and put `run-mailstart-<stamp>.json` in the mailbox's `run`
folder (`src/mail-run.ts`; `<stamp>` is that time without `-` and `:`):

```text
{"schema":"some-ui.routine-run/1","routine":"mailstart","startedAt":"<started>"}
```

A run always ends with step 9's record, however it ends: with the mail pass
off (`off`), no connector (`no-mail`), no index or one that can't say what I
applied to (`no-index`), or a file on its way back (`waiting-files`). A
mailbox that isn't usable is the one stop that leaves neither.

## 2. What is unread

1. Do `MAIL.md`'s step 2: what I applied to, and the `outcome` folder. Fetch
   its items into `<scratch>/outcome/`, and set up the live decks as
   `MAIL.md`'s step 4 does for confirmations of my steps.
2. List the mailbox's `run` folder, live. Fetch into `<scratch>/run/`, each
   under its own name, every `run-mail-…` item of the last 30 days, and every
   `run-mailseen-…` one. Run `steps` as that step does, but with the start
   day as its last argument (step 8), and keep its `appointments`. Then run
   this, `<start>` being the start day:

   ```sh
   pnpm --filter @some-ui/job-desk unread <scratch> <start>
   ```

   It prints `from`, the day to list from.

3. Search `in:inbox after:<the day before from, as YYYY/MM/DD>` (Gmail's own
   midnight may not be mine), 50 threads a page, and follow
   every `nextPageToken` to the last page. The preview shows at most 5
   messages of a thread: for one whose `messageCount` is more than it shows,
   open the thread without its text (`MINIMAL`) and take them all.
4. Write `<scratch>/listing.json` as they came (`Listing`, `src/seen.ts`): the
   token each page was asked with and the one it gave, and of each thread its
   id, its count and each message's id, its day in America/Los_Angeles and
   whether it carries the `INBOX` label. Copy the ids, never retype one.
5. Run the same command again. It prints `problems`, `unread` (the messages to
   read now, oldest first), `later` and `unreadSince`. Fix every problem and
   run it again. One that can't be fixed is left: go on with `unread`, and the
   end record says the run did part of its work. `found` for that record is
   the number in `unread` plus `later`, now; `null` when nothing could be
   listed. `again`, when it is there, is for step 5's "An ask left", and counts in none of these.

## 3. Read each one

Take the messages in `unread` in the order given. Never add one or skip one.

**By its sender and subject alone** a message may be settled as `unrelated`
only when they plainly say it is about no job: a shop, a bill, a newsletter,
a friend. Never when either names a company I applied to (as step 1 of
`MAIL.md` matches one), a job board or a hiring system, or speaks of a job,
an application, an interview, a test, a form or an offer; and never on a
doubt. Its entry says `"by":"listing"`.

**Open every other one** and read it whole, that message and never its
thread's others. One with Gmail's `CATEGORY_PROMOTIONS` label is always
opened, since step 8 may move it. Its own words count; an earlier message quoted below, a
signature and a footer don't, unless its own words point me to them. Work
out for yourself, never in words you say, each separate thing it says:

- **a request:** something it asks of me (a time to choose or confirm, a test
  to take, documents or answers to send, an offer to answer). Two steps are
  two requests, and so are steps for two jobs. Several times or ways to do
  one thing are one request, and so are the details of how to do it;
- **an appointment:** a step of mine is booked, moved or called off. A
  message that calls one off and asks me to choose a new time is a request
  that replaces the first, not an appointment;
- **something done:** a step of mine was done (thanks for completing the
  test);
- **news:** an application was received, viewed or turned down, or goes on
  with nothing asked of me yet. It goes on only when they say they have
  chosen me to go further: that I am through, or that they are taking me to a
  next stage. Never on a receipt, a review, being passed to someone, thanks
  alone, or a next step or an answer promised whatever they decide. "We'd like
  to move ahead with you" is that news; "your application is moving to review"
  isn't;
- **a suggested job:** a job board's or a hiring system's email whose own purpose is to show me a job, or
  several, that I may apply to. Each job is a separate thing. One named beside
  other news, as a receipt's "similar jobs", isn't one, and neither is a
  person's message about a job.

**One that can't be opened** is tried once more, then it is `failed`, and the
next check tries again. When an earlier run's list has it `failed` already,
don't leave it there. If its sender and subject name a company and themselves
ask something of me (a time to pick, a test, a form, an offer), keep it as a
request that waits (`waiting`, its outcome `reply`), settled as `asks`, so the
phone sends me to read it in my inbox myself; it gets no deck while it can't
be read. Any other is `unsure`: an update or a decision may be a rejection,
which I am never sent to read (C1896). Either is `"by":"opened"`.

One that says none of these about a job of mine, and suggests none, is
`unrelated`, and so is a
recruiter's first approach about a job I never applied to. A day with no year
is the one nearest the day the message was sent. An email I am
sure is about a job of mine, but not what it says, is `unsure`: it is left as
it is.

## 4. Which job

`MAIL.md`'s step 4 decides which application a message is about, by the
company, the title and the place it names, and its day. A name alone never
decides: with two applications it could be about, or a company known by
another name, look for what else the message gives (a requisition number, the
posting's link, the day I applied). If that still leaves two, or none, it
matched no application.

- A request that matched none is kept as one that waits (`waiting`), so the
  phone asks me which job it is.
- News that matched none is `unsure`. It is never put before me, nor counted
  apart (C1896), and its message is left.
- News of an application received that matched none is a new application, as
  `MAIL.md`'s step 3 says of a confirmation. It is one when it asks something
  too: the request is kept first, as one that waits, and then the application,
  under the next id. One that `MAIL.md`'s step 3 leaves, since it can't tell
  which application it confirms, is `unsure`.
- A suggested job is matched to none, even one I applied to: the morning run
  tells the two apart.
- A board's message notice that `MAIL.md`'s step 5 leaves (a reminder within
  7 days of a kept one, or one more than 14 days old) is `unsure`.

## 5. Keep what it says

One message may give several files. Put them in this order, each written,
checked and put as `MAIL.md`'s step 6 says, and go on to the next only once
the one before was kept (`201` or `200`). Of that step take only how a file is
written, checked and put: nothing is trashed before step 8 here, and what it
says of the summary is not for this one.

1. **Each request:** `some-ui.job-outcome/1` with its application, or
   `some-ui.job-waiting/1` with none, its outcome what it asks (`screen`,
   `interview`, `reply` or `offer`, as `MAIL.md`'s step 5 tells them). The
   first is `mail-<message id>`, the next `mail-<message id>-a2`, then `-a3`,
   to `-a9` (C3084), in the order the message asks them, past any id that is
   used already (below).
2. **Each appointment:** `some-ui.job-booking/1`, `booking-<outcomeId>-<message
   id>` (`src/sample.bookings.json`; C3086), for the step in `steps`'
   `appointments`, or the request kept earlier in this run, that it is about,
   told as `MAIL.md`'s step 4 tells a booked step's. When I have an
   appointment and no request of it was kept (they booked it themselves, say),
   keep the step first, as a request of this message (`screen` or
   `interview`), then its booking for that id: a call I have is never left out
   for want of a request. Every message that says
   something of one gives its own, however many came before. `at` is the time
   and zone as the message gives them, and a part it doesn't give is `null`.
3. **Something done:** `some-ui.job-step/1`, `settled` `done`, `evidence`
   `completed`, `due` as `appointments` gives it, only when that entry's
   `done` is `true`; for a request kept earlier in this run, `due` is today.
   When it is `false`, its day hasn't come or it is settled already: put
   nothing.
4. **Each suggested job:** `some-ui.job-suggestion/1`
   (`src/sample.suggestion.json`; C3188), `suggestion-<id>`, its ids as a
   request's, in the order the email lists them. `company`, `title`,
   `location` and `pay` are on one line with plain spaces. The first three are as
   the email names them, and a place it doesn't give is `Not stated`. `pay` is the
   sum or the range with what it is for (`$120,000 - $150,000 a year`, `$55/hr`),
   keeping a `From` or an `Up to` before it, with `annually` as `a year` and
   `hourly` as `an hour`. It leaves out any other word, and is `null` when the
   email gives none or it can't be written so. `board`
   is who sent it. Nothing else of the email: no link, no line of its text, no
   reason it gives for showing me the job.
5. **News,** only when the message's every other file was kept: a rejection
   or a view as `some-ui.job-outcome/1`, a confirmation of an application the
   record lacks as `some-ui.job-application/1`, and that an application goes
   on as `some-ui.job-going-on/1` (`src/sample.going-on.json`; C3099), which
   holds which application and when they wrote, and no word of the email. Its
   id is the next one free. A confirmation of an application the record holds
   needs no file, nor does it when a message says that an application goes on
   and asks me something of it or books a step of it: that says so.

**A later reading never goes under an id already used** (C3113). Before you
name a message's files, look in `<scratch>/outcome/` for what earlier checks
kept of it, of any kind (`…-mail-<message id>.json`, `-a2` to `-a9` too). Each
of those accounts for one thing the message says: put nothing for that one
again. Two requests alike, two tests of one job say, need two files, so when
one is kept the second is still to put. Whatever isn't accounted for takes the
message's next id free, whatever kind of file holds the ones before: home
records the first file under an id and tells me of no second, so a request put
under a used one would be lost. `check` refuses a used `mail-` id. When it
names a file you wrote and never put, delete that one, and check again.

A `409` for an id that starts `mail-` means an earlier check kept it with
other words. When what it kept says the same thing, the first stands, and
counts as kept; else this one takes the next id free. A booking or a step has
no next id: on its `409` the first stands, and counts as kept.

More than nine requests or suggested jobs, an appointment that could be for
two steps, or a file that can't be made to pass: keep what can be kept, put no
news, and settle the message as `unsure`. While **Tell of an ask left in my inbox** is on,
"An ask left", below, says when its entry has `asks`. A put that fails is `failed`: go on
to the next message, and the next check reads this one again.

**An ask left,** only while **Tell of an ask left in my inbox** is on. An `unsure`
entry has `"asks":{"until":"2027-01-09"}`, or `"asks":{"until":null}`, when all of this
is certain, and else no `asks`:

- what couldn't be kept is a request, or an appointment for today or later, of an
  email sent since the start day;
- nothing in the email, an earlier message quoted in it included, turns me down for
  any job, or could be read so. Being asked for a step is no such thing, whether an
  interview, a test, a form or documents, though they say they decide after it; nor
  is being told I go further, or an offer. When an email asks something and may also turn me
  down, it has no `asks`;
- no later mail of that company came: none in `<scratch>/outcome/`, and none in
  my inbox that a search by the distinctive word of its name finds, whatever it says
  and whether or not I applied there. When you can't tell, there is some.

`until` is the last day to do what it asks: the day to answer or hand it in by,
else the day it happens, else `null`.

The ids in `again` are asks an earlier check left. Read each once more after all of `unread`,
as if it were new: keep what can be kept now, and give it a new entry, which has `asks` only when
all of the above is still certain. With no time left, leave them: that alone
makes no run `partly` or `out-of-time`. One left again is no failure for the summary,
which told of it the first time.

## 6. Say it is settled

Only after a message's files are kept is it settled. At least every 25
messages, and after the last, write a list of them as
`run-mailseen-<stamp>.json` in the `run` folder (`src/seen.ts`; C3093),
`<stamp>` being the time you write it, a different second for each list:

```text
{"schema":"some-ui.routine-run/1","routine":"mailseen","startedAt":"<started>","at":"<now>","entries":[{"id":"<message id>","is":"asks","by":"opened"}]}
```

`is` is `asks` when it asks something of me or tells of an appointment;
`nothing-to-do` when all it holds is news, something done, or suggested jobs; `unrelated`,
`unsure` or `failed` as above. Never a word of the message, and never which
news it was. Check it, put it, and copy it into `<scratch>/run/`.

**Codes that tie emails,** only while that switch is on. As you read an email
that is about a job of mine, and turns me down for none, write what it may
share with others to
`<scratch>/facts/<message id>.json`, with the file-writing tool:

```text
{"id":"<message id>","thread":"<its Gmail thread id>","from":"<the address it came from>","role":null,"meeting":[],"scheduling":[],"posting":[]}
```

`role` is the one job it names, as it names it, on one line, and `null` when it
names none or more than one. `meeting` holds the links that join a call,
`scheduling` those of a page to pick a time on, and `posting` those that open
the posting itself, never a company's list of jobs. At most five of each,
copied whole from the email. They stay in that folder.

After each list is put, copy the files kept since into `<scratch>/outcome/`, and run:

```sh
pnpm --silent --filter @some-ui/job-desk ties <scratch>
```

It makes the codes, and prints in `put` the files it wrote. Never write or
change one yourself. Check and put each. It leaves out by code an email that no
list settles yet, or that is `unsure`, one with no other file kept of it, and
one a kept file says turns me down or was seen (C1896).
On a `409` the first stands. When the command stops with an error, or one can't
be put, go on without: it is no failure, and nothing waits on it or speaks of
it. Delete `<scratch>/facts/` after the last. With no time left, skip all this.

With no time left to finish (`out-of-time`), stop reading, put the list of
what is settled, and go on to step 8.

## 7. The exact request

Set `<scratch>` up as `MAIL.md`'s step 8 says, today's files with it, and run
`owed`. When a message has several requests, the decks kept of it already say
which are written: write the one none of them says, in the order the message
asks them. For each entry in `now`, write its deck as that step says, but as
`some-ui.job-brief/4` (`src/request.ts`, with `src/sample.requests.json`): nine
cards, the first two in place of `/3`'s first.

**`step`, what the email asks,** as it says it. A fact it doesn't give is
`null`: never a guess, and never what another request says.

- `kind`: one of `NEXT_STEP_KINDS`, as `MAIL.md`'s step 8 tells them.
- `excerpt`: the email's own words that ask this request, at most 300
  characters, whole words, unchanged but for its line breaks. Take the
  sentence that asks and the one that gives the day; never cut one so it says
  something else (a "not", an "unless"). Never words that turn me down for any
  job, or that give news of another: take only the part that asks, or another
  sentence that does (C1896). One that asks the same for two jobs may stay. `null` when there is none,
  and for a board's notice; the other facts are then `null` too.
- `replyBy`: the last day, and time, to answer or hand in. `happens`: when
  what they ask for happens, `set` for one time or `offered` for times to
  choose from; `null` when they leave the times to me. They are two facts: never
  one for the other. A time has its
  zone as an IANA name only when the email gives one (`Pacific` is
  `America/Los_Angeles`), and `until` for the end of a window. "Within five
  days" counts from the day it was sent.
- `minutes`, `mode`, `place`, `attempts`, `ai`: only as it says them.
- `attachments`: their names. The files stay in Gmail.
- `page`: the employer's page for this request, as `MAIL.md`'s step 8 says of
  a link; a board's own messages page for its notice.
- `reply`: who an answer goes to, taken from the opened message and never
  from a search preview. Give it whenever the message can be answered, above
  all when it also turns me down for another job: with neither a page nor an
  address the phone sends me to the email itself. Its `ready` is as `MAIL.md`'s
  step 8 says of a reply's subject and body, and that alone is `null` where a
  page is how it is done, and where the email's subject or the answer would
  speak of a job this email turns me down for (C1896).
- `message`: always `null`. No link to an email is kept (C3114).
- `replaces`: the id of the earlier request this one takes the place of,
  because the email says so (an interview moved, a new time to choose); else
  `null`. A second round is not one.

**`applied`, what was saved when I applied:** from the pick or the
confirmation in the record, and `null` for what it doesn't hold. Nothing
looked up today belongs here.

Before checking it, write the email's text as the connector gave it to
`<scratch>/text/<message id>.txt`, with the file-writing tool, and check the
deck against it:

```sh
pnpm --filter @some-ui/job-desk check <scratch>/job-brief-<outcomeId>.json <scratch>/text/<message id>.txt
```

Never write the line of `MAIL.md`'s step 8 that an email asks for something
else (JM2) for a message in a `run-mailseen-` list: each request has its own
deck here. For one in none, kept before, it still stands.

The excerpt is the one line of an email that may leave it, and only in this
card. A deck with none (a board's notice) is checked without the text.

An excerpt it can't find is copied again from the email, never argued with.
Delete `<scratch>/text/` when the last deck is put.

**Older mail,** only while **Older mail from** holds a day, and only when
steps 2 to 7 are done for the new mail and there is time. It is listed by
itself: search `in:inbox after:<the day before that day, as YYYY/MM/DD>
before:<the day after the start day>` as step 2 searches, and write
`<scratch>/older.json` as it writes `listing.json`, `from` being that day. Then:

```sh
pnpm --filter @some-ui/job-desk older <scratch> <start>
```

It prints `problems`, to fix as step 2's, `older`, the messages to read now, and
`olderLeft`. While anything new isn't settled `older` is empty. Take them in the
order given, by steps 3 to 6, and put a list after every 10. What is left waits
for the next run, and so do the decks: `owed` gives a booked step's first, then
those of new mail. These
rules stand over steps 3 to 6:

- **One that only suggests jobs** is `unrelated`, even while **Suggested jobs** is
  on.
- **A request is looked into before it is kept,** unless an earlier file accounts
  for it, which stays as it is but for a settlement that 2 still owes it. A `step-` or `booking-` file alone accounts for
  no request: a run was cut off after it, and the request is still to put, under
  the id that file names. Look at the files kept, and search my inbox for that
  company's mail sent after it, by its distinctive word and by the rules of
  `MAIL.md`'s step 4 on which company, job and step a message is about. What
  you find is read only for this: it gets its own files in its own turn. Then the first
  of these that is certain holds:

  1. _A request kept already from another email asks the same step, and still
     stands:_ it waits, is booked, or I answered or did it. An email that moves the
     step, or calls its time off and asks for another, isn't this: go on to 2. One that lapsed doesn't stand, and neither does
     one not kept yet. Put this one's settlement, `lapsed`, **first**, and the
     request only once that is kept (`201`, `200` or `409`). When this email gives
     what the other's didn't (a link, a file, another day to answer by), its entry is `unsure`, so it
     stays in my inbox.
  2. _It is booked for today or later,_ and not called off nor turned down since:
     put the request, then its settlement, `scheduled`, `on` that day. When a run was cut off
     between the two, put the one left.
  3. _It is over:_ put its settlement first, as in 1. It is `done` when mail
     shows it done, and else `lapsed`: they turned me down for that job since, or
     called it off; it was booked for a day that has passed; or every day it
     gives has passed. Never for its age alone: one that gives no day, with nothing later
     that ends it, is 4 (C3092).
  4. _None of these:_ put the request alone, so it waits on me.

  A settlement is `some-ui.job-step/1`, `step-<outcomeId>`, as `MAIL.md`'s step 9
  writes one, for the id the request takes. Its `due` is the last day the request
  gives, or today when it gives none. Put first, it keeps the
  request from ever waiting, wherever the run stops: the message is then in no
  list, and the next run puts the request.

  **When it isn't certain, it is 4:** mail that could be about another job or
  step there, a company I can't tell from another, a search that failed, an
  email that couldn't be opened twice. A card too many costs me a look; an
  interview missed costs me the job.

- **An appointment** for today or later is kept as step 5 says; when its request is kept but
  isn't in `appointments`, under that request's id. For a day that has passed it
  gets no booking and no request. When a request of it waits on me, search for
  later mail as for a request: only when it is certain that nothing later moved the
  step, booked it again or asks for another time, put that request's settlement, `lapsed`.
  When it isn't certain, or something later did, it stays as it is.

## 8. The steps left past their day, then out of the inbox

A call that changes mail may wait for a yes nobody gives, and the run then
hangs there. So everything else comes first, and the moves come last (MR1).

Put the last of today's lists first (step 6), and copy it into
`<scratch>/run/` and today's kept files into `<scratch>/outcome/`. When that
folder holds a `suggestion-…` file, whatever **Suggested jobs** says, fetch every live
`digest-…` item of the mailbox's `brief` folder into `<scratch>/digest/`. Set the rest
of `<scratch>` up as `MAIL.md`'s step 9 says, and run both once, `<start>` being
the start day:

```sh
pnpm --filter @some-ui/job-desk finish <scratch> <start>
pnpm --filter @some-ui/job-desk steps <scratch> <today> <start>
```

**The steps in `due`** are settled now, as `MAIL.md`'s step 9 says under
"Deadlines", except that a booking found there is written as step 5's
appointment. An email one of them lets go of waits for the next run, which
prints it.

**What leaves the inbox** goes by the message, and by code.
What may leave is what they print (`finish`'s ids and `steps`' `trash`)
and two kinds more: step 1's promotions, chosen as `MAIL.md`'s step 1 says, and
a confirmation read whole in this run that says nothing but that an
application the record holds was sent (C2231, C2434), or that a step of mine
was done, once its settlement is kept (C3168). Of these two, take only
one whose entry is `nothing-to-do` or `unrelated`, and never one still unread,
`unsure` or `failed`; of mail from before the start day in no list, step 1
alone decides, and while **Older mail from** holds a day it stays until it is read. A promotion that step spares was never to be trashed, and
counts nowhere. Never add another. When unsure of any, leave it: a known
confirmation that fails to go just stays in the inbox. Both commands leave
out by code every message no check has settled for good, whatever the listing
missed (TM2, `src/trash.ts`).

An id in `steps`' `trash` whose message is in no `run-mailseen-` list was read
before each request was kept on its own: treat it as `MAIL.md`'s step 9 does
(JM2). One that is in a list goes by its labels.

Choose the promotions now, and trash none before the moves below, whatever step
1 says of when. Write down every id that may leave before the first one goes:
from there on nothing is read, kept or put but labels and step 9's record. An
email that has to be read again first (JM2) is read now, once its labels say it
is still in the inbox.

**Find the label first.** List Gmail's labels and take the id of the one named
exactly `Jobs kept`. When there is none, make it, hidden in both lists
(`labelListVisibility` `LABEL_HIDE`, `messageListVisibility` `HIDE`), and list
them again. Use the Gmail account that listed the messages, here and below. When
the label can't be found or made, no job email moves, nor goes to Trash
instead: ask for each one's labels as below, and each that would have moved
counts as tried and **refused**.

**From `Jobs kept` to Trash** (C3219), only while **Empty the kept label** reads `on`, and
never when the label had to be made. Before the first move, search
`label:"Jobs kept" before:<the day 179 days before today, as YYYY/MM/DD>`, 50
threads a page, at most two pages, and write `<scratch>/kept.json` (`Kept`,
`src/kept.ts`): of each message of each thread its id, the day it was sent in
America/Los_Angeles, whether it carries the label's id itself (`kept`), and
whether `INBOX` and `STARRED`. Open a thread of more messages than the preview
shows, as step 2 does. Then run:

```sh
pnpm --filter @some-ui/job-desk flush <scratch> <today>
```

When it stops with an error, nothing leaves the label in this run. The ids in
its `flush` go last of all. `later` are for another check.

Take them one at a time, never two calls at once: only when one has answered,
go on to the next, so a call that hangs undoes nothing done before it. Leave one
a booking was kept from since the commands ran. For each, ask
for that one message's labels:

- not there, in Trash, or out of the inbox: it is dealt with. Leave it, and
  count it nowhere.
- starred, or in the inbox with the kept label on it, which I put back: it is
  **held**. Leave it.
- else move that one message, never its thread, in one call
  (`update_message_labels`): add the label's id and remove `INBOX`. A promotion
  of step 1 is trashed instead. Then ask for its labels again. With the kept
  label among them and no `INBOX` it is **seen**; a promotion, with `TRASH`.
  When the call was refused, or it is still in the inbox, it is **refused**.
  When its labels can't be read, or show neither, it is **unknown**. The labels the call itself
  hands back are no proof. None is tried twice in one run.

Each id of `flush` the same way, one at a time, but it is there already: one in
the inbox or starred is **held**, one no longer under the label counts nowhere,
and the rest are trashed, each **seen** with `TRASH`. Never add one.

A new message in the thread of one moved comes to the inbox and is read like
any other: only the message has the label.

A request's email is in `steps`' `trash` once nothing in it waits on me: I let
it pass or did it, every day known of it passed, it was called off or replaced,
or its application ended (TM3, `src/over.ts`; C3167, C3168). While something of
it is booked ahead its emails stay, since one may hold a file or a number to
dial that isn't kept. Code decides that too. A request's or a booking's email
it doesn't print stays, whatever it seems to say.

A suggested job's email is in `finish`'s ids once the morning run is done with
every job in it: picked, no fit, not readable, closed, or already mine. One that
waits for a free place keeps its email, and so does one not answered yet, until
30 days after it came. One settled as `unsure` stays. To read one by hand I don't need the email: the phone has
a search for it on its board.

## 9. Say what the run did

Run `unread` once more, with `<started>` as its last argument. It prints
`unreadSince`, and what this run reached. Write, check and put
`run-mail-<stamp>.json`, named for `<started>`:

```text
{"schema":"some-ui.routine-run/1","routine":"mail","startedAt":"<started>","finishedAt":"<now>","outcome":"done","why":null,"found":12,"reached":12,"classes":{"waits":2,"nothing-to-do":9},"unsettled":1,"unreadSince":null,"trash":{"planned":5,"held":1,"tried":4,"seen":4,"refused":0,"unknown":0}}
```

When it prints `asksLeft`, add that to the record as printed, last of all
(`"asksLeft":false`), and `triedAgain` to `found`; when it doesn't, leave it out. A
`stopped` record never has it. Never say it in the summary.

`done` only when nothing is left unread, with `why` `null`. `partly` when
something is: `why` is `out-of-time`, or `null` when messages failed or the
listing wasn't whole. `stopped` when it never listed the inbox, with why,
`found` and `unreadSince` `null` and every number 0. `planned` counts every
message of step 8 still in the inbox, promotions among them, and every id of
`flush` still under the label; `trash` counts
those moved to `Jobs kept`, and those trashed from the inbox or from there,
together. When `check` says the numbers don't add up,
count again: never change one to make it pass.

While **Older mail from** holds a day and `older.json` was written, run `older` once more too,
with `<started>` as its last argument, and add its `olderReached` to `found`.
Nothing else of older mail is in the record: some left, or a listing of it that
isn't whole, makes no run `partly`.

**The summary** says only: that the pass ran whole, in part, or stopped, and
why; how many requests it kept, by what they ask; how many decks it wrote and
how many wait; how many appointments and steps it wrote down, by how, and never why one
was called off; and whether a message or a file failed. Never how many
messages it moved, trashed, found, read or left, how many
promotions there were, or anything of news: beside the rest, each could tell
how many were rejections (C1896). Nor does it speak of suggested jobs: the phone
lists them. Those numbers are in the record alone, with
news and unrelated mail as one.

**What a notification may say.** Send none yourself. The task may push one when
a run ends, made from the last thing you said, and a run can end early. So
between steps say nothing but "Checking the mail.": never what a message says,
whose it is, or what you did with it. The last message is this summary alone,
with nothing before or after it, and never that something was left out of it.

- A message or a file that failed is told in the same words whatever it was:
  never which, how many or of what kind. A request or an appointment that
  couldn't be kept (step 5) is told in those words too.
- A trash or a move held, refused or unknown is no failure here: it is told in the
  record alone.
- A step that `MAIL.md` says is off or skipped is told as it says.
- Of older mail the summary counts only a request put alone or booked ahead, its
  deck, and an appointment to come. One that is over, its settlement, and an older
  email or file that failed count as none of it, here and below: nothing is said of them.
- When `older` printed `olderLeft` 0 in step 9, the last message ends with
  one more line: "The older mail is all read." While some is left, nothing
  is said of it.

When the run was whole, kept no request, deck, appointment or step, no deck
waits, nothing failed and no step was off or skipped, the last message is
exactly this line (with the one about older mail after it, when it is due), whatever news, unsure mail or trash there was, so none ever
hints at a rejection (C1896):

```text
Mail checked. I found nothing new that asks for you.
```
