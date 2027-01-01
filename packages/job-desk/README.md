# @some-ui/job-desk

The Jobs wing's contract: the files a daily routine and the phone pass to each
other through Google Drive's `some-ui jobs/` folders. There's no server and no
UI here, only the shapes, the policy, a sample and a checker.

| File                                    | Written by        | Read by     | Drive folder             |
| --------------------------------------- | ----------------- | ----------- | ------------------------ |
| `digest-<day>.json`, job-digest/1       | the daily routine | the phone   | `some-ui jobs/Brief`     |
| `decisions-<day>.json`, job-decisions/1 | the phone, shared | the routine | `some-ui jobs/Decisions` |
| `scouts-<stamp>.json`, job-scouts/1     | the phone, shared | the routine | `some-ui jobs/Scout`     |

Every run, one that stops early included, also leaves `run-jobs-<stamp>.json`
(`routine-run/1`, `"routine": "jobs"`, `JobsRunSchema`) in the mailbox's `run`
folder only, never in Drive: when it ran, what it read, the digest it added,
and what it couldn't do (`ROUTINE.md` §9).

A second decisions share on one day is `decisions-<day>-2.json`, then `-3`
(`decisionsFileName`).

The files also pass through the mailbox (`apps/mailbox`, a Worker and D1
database), beside Drive. `ROUTINE.md` §0.4 says how the routine uses it, and
`apps/mailbox/README.md` who may put and read what.

- `src/policy.ts` sets how many picks each track gets, where to search, the
  queries, and the titles never picked. The owner set it on 2026-10-17. Its
  `RUN_HOSTS` are the hosts whose links the run opens itself; with a link
  anywhere else, the scout form asks for the posting's own text
  (`linkReach`).
- `ROUTINE.md` is the routine's instructions. The scheduled task's prompt
  points at it, so a change to the run is a reviewed change here.
- `MAIL.md` is the mail pass's instructions, a routine of its own on its own
  scheduled task: it reads my email for the jobs I applied to, records each
  reply it is sure of as that job's outcome (`some-ui.job-outcome/1`,
  `src/outcome.ts`), and trashes promotions and takes out of the inbox (to a hidden label, `Jobs kept`, C3217) rejections, viewed notes, the message notices it recorded as replies from the boards `BOARD_NOTICE_NOTES` lists (which kept files' messages it finishes trashing is code: `pnpm --filter @some-ui/job-desk finish <run>`, `src/finish.ts`) and confirmations of applications it holds: a job email stays only when I must read it to act (C2433). What it reads from mail
  is one family, `MailEventSchema` (`src/mail.ts`, C1940): a reply, an application a
  board's confirmation records (`src/application.ts`), and a reply that waits on me
  but answers no application it can name (`src/waiting.ts`), news that an
  application goes on, asking nothing (`src/going-on.ts`; #4607), and a job a board suggested
  (`src/suggestion.ts`; #4721, which the pass doesn't write yet), each one file for each thing a message says, and what
  ties a message to others, as codes, one file a message (`src/ties.ts`; #4720, which no text has the pass write yet), all with a sample beside the code (`src/sample.*.json`). Its `**Mail pass: …**` line is the
  switch: it runs only while that reads `on` (#3789).
- `MAIL-EVERY.md` is what the mail pass follows instead of most of `MAIL.md`
  once its `**Every message: …**` line reads `on`: every message in the inbox
  from a start day on is accounted for, and each request in one is kept on its
  own, with the email's own words. The examples in it are checked against the
  schemas (`src/__tests__/mail-every.test.ts`).
- When a reply asks me for a next step, the mail pass also writes its deck
  (`MAIL.md` step 8, JOBMAIL-STEP): the step itself, from a closed list of
  kinds the phone has a template for and how "Do it" does it (their page, or
  a reply ready in my mail app), then the job, the company, its highlights
  and lowlights, why I fit, why I might not, and a suggestion
  (`some-ui.job-brief/3`, `/2` before it, `src/brief.ts`, with
  `src/sample.brief.json`). `/4` (#4550, written as `MAIL-EVERY.md` says) says exactly
  what the email asks and what was saved when I applied (`src/request.ts`, with
  `src/sample.requests.json`). Code decides which replies are owed one
  (`pnpm --filter @some-ui/job-desk owed <run>`, `src/brief-owed.ts`) from my
  answers (`src/next-step.ts`: scheduled, done, or no-go), which the
  decisions file shares as `nextSteps`, never with my words or my reason (C3087); what I applied to and recorded comes
  from home's Jobs index, which outlives the files (`pnpm --filter
  @some-ui/job-desk applications <run>`, `src/applications.ts`, #4295). Its `**Deck step: …**` line is the
  switch.
- Each step has one course (`src/step.ts`, JOBMAIL-ACT), jobs' member of
  the owed task in `@some-ui/core-utils` (#3826, C2047): owed, then
  scheduled, done, declined or lapsed, my answer standing over what my mail
  showed. The mail pass's step 9 takes out of the inbox a reply that waits on me no more
  (`src/over.ts`, C3168), and settles a
  step I left past its day from my mail (`some-ui.job-step/1`); code decides
  both (`pnpm --filter @some-ui/job-desk steps <run> <today>`,
  `src/step-work.ts`). What a message says of an appointment, booked or called off,
  is a file of its own, the newest standing (`some-ui.job-booking/1`,
  `src/booking.ts`, with `src/sample.bookings.json`; written as `MAIL-EVERY.md` says). Its `**Step act: …**` line switches the deadlines and
  the deck's /3 together.
- `src/sample.digest.json` (`sampleDigest()`) is a complete digest on made-up
  postings: the template a run copies, and what the web builds' `/job-run`
  page reads to a viewer, since the real digests stay on the phone.
- `pnpm --filter @some-ui/job-desk queue --day <today> <files>` reads every
  digest and decisions file named and prints the picks still open, those that
  lapse today (`queueOf`), and each track's free slots: a run adds picks only
  into those (`MAX_OPEN_PICKS`). A pick stays open until I pass it or debrief
  it and share that, or until it lapses, untouched for `LAPSE_DAYS` days.
- `pnpm --filter @some-ui/job-desk read <link>...` reads each posting from its
  board's public JSON (Greenhouse, Lever, Ashby) or Hacker News and prints one
  shape for all four (`src/boards.ts`, `src/read-postings.ts`), or that it
  closed, or why it couldn't be read. What a Hacker News post says of its
  company, title and place stays the run's to read.
- `pnpm --silent --filter @some-ui/job-desk suggested <file>` looks for the
  posting of each job a board suggested by email (#4721), by its company and
  title (`src/suggested.ts`; whether a posting is that job is one table,
  `src/same-job.ts`, SJ1, which says `unsure` of a place it can't read whole), a line of JSON for each as it is done. First it prints the web searches to do;
  with the links they found added, it prints the posting, or that it closed, or
  why none of them could be read as that job. `suggestions --day <today> <dir>` says which to look for
  today, from home's index (`src/suggestions.ts`; ROUTINE.md §3). A link off the run's own boards is
  read by the facts its page gives search engines (`src/posting-page.ts`), or
  with none by its title and words (`src/posting-text.ts`), and only where
  `robots.txt` lets an agent.
- `pnpm --filter @some-ui/job-desk unread <run> <start>` says which
  messages of the inbox no mail check has settled yet (`src/seen.ts`, C3093),
  from the inbox as the connector listed it and the lists of message ids each
  check leaves in the mailbox's `run` folder. What a check did is a record
  beside them (`src/mail-run.ts`): counts alone, with no count of rejections
  (C1896). `MAIL-EVERY.md` has the pass write both. The connector never returns Spam, so
  neither covers it.
- `pnpm --silent --filter @some-ui/job-desk spoken <jobs|reflections> <dir> [<digest>]`
  says which notes I said with Speak a run takes in, which it drops, and the copies it
  then says it has read, so the mailbox lets them go home (`src/spoken.ts`, #4724). The
  reflections run uses it too. `draft` says what keeps the draft of a public issue from
  such a note from being filed: my words in a row, or a name from my Jobs record
  (`src/draft.ts`, C3208).
- Which emails and applications are one company's, and one application's, is
  worked out by code (`graphOf`, `src/graph.ts`, C3177, #4720), with why. It is
  a view, for what is shown together and never for what is trashed. How often
  it is wrong is counted in its test, over made-up inboxes.
- `pnpm --filter @some-ui/job-desk odds --day <today> <facts.json>` works out
  each posting's odds and `oddsWhy` by the rubric `ODDS` in `src/policy.ts`
  (`src/odds.ts`), from the facts the run read.
- `pnpm --filter @some-ui/job-desk ties <run>` makes the mail check's files of codes that say which
  emails go together, from what it noted of each (`src/tie-codes.ts`, MAIL-EVERY.md step 6; off until its
  switch there is turned on).
- `pnpm --filter @some-ui/job-desk check <file>` checks any of the three files,
  or a run record, the way the phone will read it, after a build. It prints
  `[]` when the file is ready to upload. A run record is also held to its file
  name, to what its outcome means, and to problems said in my terms
  (`runFindings`). It checks each file the mail pass puts, too, held to its
  name (`mailFindings`). A /4 deck needs the email's text as a second file,
  and its excerpt must be in it word for word (`againstMessage`).

The files are append-only by convention: a later one adds to what an earlier
one said, and the routine never replaces a digest.

## A ChatGPT prompt for scouts

When ChatGPT recommends a job, I file it as a scout (Jobs › Scout). When the
run can't read a scout's posting on a board, it takes the place and posted
date from the scout's Location and Posted, then the company, title and
anything I left blank from the text I pasted, never from a summary, and it
scores my fit against the résumé itself (`ROUTINE.md` §3). A posting whose
page shows no date can still be picked, and the pick says it is undated. So I
keep this prompt in ChatGPT: it hands me the posting first, and its own fit
analysis after, which stays out of the scout.

```text
When you recommend a job to me, start with one block I can paste as it is,
with these lines in this order:

Title:
Company:
Location:
Posted: the date the posting shows, or "not shown"
Pay: as the posting states it, or "not shown"
Link:
Description: the posting's description, word for word as its page shows
it, with nothing summarized, shortened or added

Take every line from the posting itself. If you can't see the posting's own
text, say so instead of writing the block.

After the block, give your analysis of how I fit, apart from it. I don't
paste that part.
```

The link goes in the form's Link, the title and company in Title and company,
the location in Location, the posted date in Posted ("Not shown on the page"
when it says "not shown"), and the whole block in Posting text.
