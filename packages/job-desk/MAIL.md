# The mail pass

A scheduled task runs this once a day, after the morning jobs run
(`ROUTINE.md`), in a fresh session. It reads my email for the jobs I
applied to: it records each reply it is sure of as that job's outcome on
home, through the mailbox's `outcome` folder, and trashes promotions and
rejections. It is its own job, with its own connector and its own ways to
fail, so it runs on its own (C1897, CLAUDE.md "One job per file, one job
per process").

The shapes are this package's: `some-ui.job-outcome/1`
(`src/outcome.ts`, with `OUTCOME_NOTES`), and `src/sample.outcome.json` is
one to copy.

End, whatever happened, with the summary below: it is this pass's only
record.

**Mail pass: on.**

The line above is the switch. Unless it reads exactly `**Mail pass: on.**`,
do nothing else and say in the summary only that the mail pass is off: a
missing line or any other word counts as off. It is turned on only once
home takes the mailbox's `outcome` folder into the record and I have said
yes (#3789), and off again by a PR that changes this one line. While home
holds no outcome, one put here would wait unseen, and a rejection trashed
on its strength would be lost to me.

Why it exists (the owner, 2026-12-08, close paraphrase): reading job
rejections in email hurts, and because of them I stopped applying. So the
pass reads my email for me. It trashes promotions; for a job I applied to, it
records a rejection and then trashes it; anything else about one of my
applications (an interview, a screen, something waiting on me) it records as
that job's status. I see the status on the phone, never in the email.

It is a job of its own, apart from the morning jobs run (`ROUTINE.md`): its
own scheduled task, once a day after that run, with the Gmail connector,
the mailbox (`JOBS_MAILBOX_URL` and `JOBS_MAILBOX_TOKEN`, checked as
`ROUTINE.md` §0.1 checks them), Drive when it has it (found and checked as
`ROUTINE.md` §0.2 says: the `some-ui jobs` folder, and every result owned by
my own account), and a checkout of this repo. Of the mailbox it reads what
the phone and that run leave there, and puts nothing there but its
outcomes and its asks for archived files (`wanted`). Mail is never a reason to stop the jobs run, and the
jobs run never waits on mail (C1897). Without the connector, or with a mailbox that
isn't usable (`ROUTINE.md` §0.1), stop and say so in the summary: a
rejection is trashed only once the mailbox has taken its outcome, and a
promotion only once step 2 knows every application to spare, so without
the mailbox nothing is trashed at all. Build the package first:

```sh
pnpm --filter @some-ui/job-desk build
```

**What it may do, and nothing else.** Search and read messages in my inbox;
trash a message as steps 1, 5 and 6 say. It never replies, sends, forwards,
drafts, labels, archives, marks as spam or read, deletes for good, or
changes a message in Sent, Drafts or Trash. It trashes single messages,
never a thread. A starred message is never trashed. Mail it isn't sure
about is left exactly as it was: a message it wrongly leaves costs me one
email; one it wrongly trashes could cost me a job.

**What leaves the mail.** Only an `outcome` file (below): the application's
fingerprint, one of `OUTCOMES`, when the reply was sent, and the fixed note
`OUTCOME_NOTES` gives that outcome. Never a subject, a sender, a person's
name, a quoted line or a link, in the file, the summary or any PR. What
the pass reads of a message stays in this session.

1. **Promotions.** Work out step 2 first: if it stopped the pass, there
   is nothing more to do. Then search for
   `-is:starred in:inbox category:promotions`, newest first, at most 500
   messages a day (the rest wait for the next day), and read each. Trash
   each one, except one that names, anywhere in its sender, subject or
   text, the company of any pick I ever took: every `taken` pick in any
   decisions file step 2 read, whatever its age, its debrief or its
   outcome (its company is the first part of its fingerprint). Match
   loosely: any distinctive word of the company's name, in any case, with
   Inc, LLC, Ltd, Corporation and the like left out (`acme` spares mail
   for `Acme Corporation`). When in doubt, spare it: a promotion's
   category can be wrong, and a hiring system can write from an address
   that names no company. Only those companies are spared: one I applied
   to outside these picks isn't known to the pass.

2. **My applications.** Don't rely on home's index for this (`ROUTINE.md`
   §0.5): it carries fingerprints, not applications. List the mailbox's
   `decisions` folder from `after=0` as `ROUTINE.md` §2 does, fetch every
   live file in it and check each one's `sha256` against the listing, as
   §2 does (a file that doesn't match stops the pass, as below); read
   Drive's `Decisions/` too when this session has Drive, for a file the
   mailbox has archived. An archived one neither holds is asked back
   (`wanted`, as `ROUTINE.md` §2 does): then the pass stops here for the
   day, trashing nothing and putting nothing, and says in the summary that
   it waits for files on their way back. Every step after this one
   matches mail against the whole list of applications, and a list with
   one missing could pin a reply on the wrong job. A listing that fails, of `decisions` or of `outcome`
   (below), or an `outcome` item that can't be fetched, ends the pass, as
   a mailbox that isn't usable does: what it would trash depends on every
   outcome and withdrawal being known. Unlike the jobs run, the pass never
   goes on with Drive alone.
   From those files:

   - a pick's **standing decision** is the newest file's entry for its
     fingerprint (`ROUTINE.md` §2);
   - its **debrief** is the `debrief` of the newest file whose entry for it
     has one (a debrief carries no time of its own);
   - its **standing outcome** is, of its outcomes less those any file's
     `withdrawals` names, the one with the latest `on`, and on a tie the
     latest `sent` or the newer file. Its outcomes are those every
     decisions file gives its fingerprint and the mail outcomes: those in
     the mailbox's `outcome` folder (ids `mail-…`, put by this pass on any
     day, which no decisions file carries). List that folder from
     `after=0` and fetch each item. Home doesn't archive outcomes yet, and
     the pass can't list an archived one, so a change that has home
     archive them changes this step first. When `on` ties and `sent`
     doesn't settle it (a decisions file's outcome has none), the mail
     outcome wins; between two mail outcomes, the one with the greater
     `seq` in the folder's listing. Home taking an outcome into the record
     leaves it in the folder, so the listing holds every one.

   An application is a pick whose standing decision is `taken` and whose
   debrief's `result` is `submitted`, from a digest of the last 120 days.
   For each, fetch its digest (`brief/items/digest-<day>.json`, Drive's
   `Brief/` copy for an archived one; one neither holds is asked back and
   stops the pass, as an archived decisions file does) and note its
   fingerprint, its
   `posting.company` and `posting.title` as the digest gives them (never as
   the fingerprint spells them), and its day (the digest's: no reply about
   it can come before). Step 3 skips an application whose standing
   outcome is already `offer`: mail has nothing more to say of it. For one
   whose standing outcome is `rejected`, step 3 still searches, but keeps
   only what step 4 reads as another `rejected` (a second rejection email
   about the same job) and leaves everything else untouched. Step 1
   spares more than this list: every pick I ever took.

3. **Find replies.** For each application step 2 didn't skip, search the
   inbox for mail since its day that names its company, by the same
   distinctive word step 1 matches (`acme` for `Acme Corporation`):

   ```text
   "<distinctive word>" after:<YYYY/MM/DD> in:inbox
   ```

   Gather every search's results first, and handle each message once,
   by its Gmail id, however many searches found it. The company it is
   from and the title it names decide which application it is about (the
   conditions below), and that application's limits from step 2 apply
   (an `offer` is skipped, a `rejected` takes only another rejection). One about an application step 2 didn't list is
   left. A message is counted at most once in the summary.

   Leave alone, unread and uncounted, a message whose outcome is already
   kept: one whose `outcome-mail-<its id>.json` step 2 found in the
   `outcome` folder. Its finish, if any, is step 6's. A message read on an
   earlier day and left untouched has no outcome, so it is read again,
   which is meant: a later day may know more. Read each other result and
   keep it only when all hold:

   - it is from one company I applied to, or from a hiring system writing
     for it, by that company's full name in its sender or its text; when
     it could fit more than one company I took a pick at (`Acme Health`
     and `Acme Robotics`), or names two of them, leave it;
   - it is about one application: the title it names matches exactly one
     pick I ever took at that company (every `taken` pick in any decisions
     file, whatever its age or debrief, by its digest's `posting.title`
     or else the title in its fingerprint), and that pick is in step 2's
     list. When it could be read as more than one (`Software Engineer` and
     `Senior Software Engineer`, or the same title taken twice), matches
     a pick step 2 didn't list, or matches only a job at another company,
     leave it;
   - it was sent on or after that application's day (its `internalDate`'s
     day in America/Los_Angeles, as step 5 gives `on`),
     and the message itself, not only its thread, is in the inbox;
   - it says something happened to the application (below, step 4), not a
     job alert, a newsletter, a survey, a marketing note or a receipt for
     the application itself ("we received your application").

   A message that names the company but no title is left untouched, even
   when only one application there is in the list: I may have applied there
   on my own. Two applications it could answer, a message that only might
   be about the application, and one in a language the pass can't read
   with confidence are all left untouched.

4. **What it says.** Each message kept in step 3 says exactly one of:

   - `rejected`: they are not moving forward with me for this role;
   - `offer`: they offer me the job;
   - `interview`: they ask to set up an interview (more than a first call);
   - `screen`: they ask for a first call, a phone screen, or an assessment
     or a take-home to complete;
   - `reply`: a person wrote back and the next step waits on me (a question,
     a form, a request for availability or documents) that is none of the
     above;
   - `viewed`: they say my application was viewed, and nothing more.

   A message that fits none, or more than one, is left untouched. Keep its
   Gmail message id (the message's, never its thread's, exactly as Gmail
   gives it, such as `18c2f0a9b3d4e5f6`) and its `internalDate`, the milliseconds since 1970
   Gmail gives it. Never use its `Date:` header.

5. **Keep it, then trash a rejection.** For each message from step 4, write
   its outcome as one line of bare JSON, keys in this order, to a scratch
   file named `outcome-mail-<message id>.json` (`outcomeFileName`), with no
   line break at the end (`printf '%s'`). `sent` is `internalDate` cut to
   the second, with no fraction, in UTC (`1765131730987` is
   `2025-12-07T18:22:10Z`: `date -u -d @1765131730 +%Y-%m-%dT%H:%M:%SZ`),
   and `on` is that instant's day in America/Los_Angeles:

   ```text
   {"schema":"some-ui.job-outcome/1","id":"mail-<message id>","fingerprint":"<the application's>","outcome":"rejected","on":"<the sent day in America/Los_Angeles>","sent":"<the sent instant, UTC, to the second>","note":"A rejection by email"}
   ```

   The note is the one `OUTCOME_NOTES` gives that outcome, word for word, so
   the same message read on two days is the same bytes. Check it as `ROUTINE.md` §8
   checks the digest:

   ```sh
   pnpm --filter @some-ui/job-desk check <scratch>/outcome-mail-<message id>.json
   ```

   It must print `[]`; a file that can't be made to pass isn't put, and its
   message is left untouched. Then put it, once:

   ```sh
   curl -sS --max-time 30 -X PUT \
     -H "Authorization: Bearer $JOBS_MAILBOX_TOKEN" \
     -H "Content-Type: application/json" \
     --data-binary @<scratch>/outcome-mail-<message id>.json -w '\n%{http_code}\n' \
     "$JOBS_MAILBOX_URL/v1/outcome/items/outcome-mail-<message id>.json"
   ```

   `201` (added) and `200` (unchanged: this exact file is already kept, on
   the mailbox or already on home) mean it is kept. Only then, and only for
   `rejected`, trash that one message. `409` means an earlier pass read the
   message otherwise: the first reading stands, so trash nothing, and say in
   the summary that one reply was read two ways. Anything else (or no
   answer): trash nothing, don't retry, and say so in the summary. A
   trash that fails, or a starred message that can't be trashed, is
   neither retried nor counted here: step 6 finishes it on a later day
   (a starred one once I unstar it).
   Every other outcome's message stays in the inbox: I see its status on
   the phone, and the message is there when I go to answer it.

6. **Finish.** A rejection whose outcome is kept but whose message an
   earlier pass couldn't trash (its trash failed, or it stopped in
   between) is finished here, whatever the application's standing now and
   however old it is. Step 2 read every decisions file, so every
   withdrawal is known: for each `rejected` item step 2 listed in
   the `outcome` folder (not one put today: today's failures wait for
   tomorrow) that no file's `withdrawals` names, ask Gmail for that one
   message's labels by the id its name carries, never its text. If it is
   still in the inbox and not starred, trash it; if it is in Trash or
   gone, there is nothing to do. Nothing else is read or put, and nothing
   here is counted: a failure is tried again the next day.

   Taking a rejection back on the phone keeps its message only if the
   pass hadn't trashed it yet: most are trashed the day they are read. The
   pass never takes anything out of Trash. Gmail keeps a trashed message
   30 days, and I can bring one back from there myself.

**In the summary,** by count only, never by subject, sender or company,
and never in a way that says how many were rejections (C1896): whether
the pass ran, was off, or stopped, and why (waiting for files on their
way back is one reason); how many
promotions it trashed, and how many it spared for naming a company I applied
to; how many replies it recorded that wait on me (a reply, a screen, an
interview, an offer), by outcome, and how many as viewed; how many it
left untouched because it couldn't be sure (in step 3 or 4, not one
skipped because its outcome is kept, nor one about an application already
rejected); and how many outcomes it
couldn't put (a put not taken), with no word of which outcome. A failed
or held-back trash is never counted: step 6 finishes it. Never a count of replies trashed, or of every
message trashed: on a day with no promotion trashed, either would be the
number of rejections.
