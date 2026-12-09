# The brief pass

A scheduled task runs this once a day, after the mail pass (`MAIL.md`), in
a fresh session. For each job that waits on me (a reply, a screen, an
interview or an offer), it researches the company and role on the web and
writes a brief: a short deck of cards I read on the phone. Once I say I'll
take the next step, it writes a plan to prepare for it. It is its own job,
with its own schedule and its own ways to fail, so it runs on its own (C1971,
CLAUDE.md "One job per file, one job per process").

The shapes are this package's: `some-ui.job-brief/1` (`src/brief.ts`), and
`src/sample.brief.json` and `src/sample.prep.json` are ones to copy. What is
owed is code's (`src/brief-owed.ts`): you write only the words.

End, whatever happened, with the summary below: it is this pass's only
record.

**Brief pass: on.**

The line above is the switch. Unless it reads exactly `**Brief pass: on.**`,
do nothing else and say in the summary only that the brief pass is off: a
missing line or any other word counts as off. It is turned on only once home
keeps and serves what this pass puts and the phone shows it, and I have said
yes (#3789), and off again by a PR that changes this one line. While home
serves no briefs, one put here would wait unseen.

Why it exists (the owner, 2026-12-09, close paraphrase): a next step often
comes long after I applied, when I barely glanced at the company, and that
brings its own anxiety. So when an application reaches a next step, this
pass studies the company and gives it to me in snack bites, not a blob of
text: what the company is, highlights, lowlights, why I fit, why I don't,
and whether to go on. When I say go, it tells me what to prepare for that
kind of step. I stay on the phone, never in email.

## What it may do, and nothing else

- Read the mailbox's `outcome`, `decisions` and `brief` folders, and put
  briefs and prep plans in `brief`. Nothing else in the mailbox.
- Search the web and fetch public pages over HTTPS.
- Read this repo's résumé evidence (`ROUTINE.md` §1) from a checkout.

It has no Gmail and no Drive, opens no PR, and files no issue.

**What leaves for the web.** A search carries only the company's name and
the role's title, both public already. Never my name, my résumé's words,
a fingerprint or anything the mailbox holds.

**The prep plan names no company** (the owner, 2026-12-09, C1975: "the
actual prep is abstract and generic of any company"). Only the brief names
it. `check` refuses a prep that does, in any step, point, source title or
link.

## 0. Before anything

1. The mailbox: `JOBS_MAILBOX_URL` and `JOBS_MAILBOX_TOKEN`, checked once as
   `ROUTINE.md` §0.1 checks them. Use only `curl` with that `Authorization`
   header, never print the token, and don't turn on shell tracing. If it
   isn't usable, stop and say so: this pass has nowhere else to put a brief.
2. If this session can't run a web search and an HTTPS GET, stop and say so.
3. Build the package from a checkout of `main`:

   ```sh
   pnpm install --frozen-lockfile
   pnpm --filter @some-ui/job-desk build
   ```

Make a scratch folder outside the checkout, `<run>`, with `outcome/`,
`decisions/` and `brief/` in it.

## 1. Pull

List the `outcome`, `decisions` and `brief` folders as `ROUTINE.md` §2
lists a folder (`/v1/<folder>/items?after=<seq>&limit=50`, paging until
`items` is empty). Fetch every file in `outcome` and `decisions` into
`<run>/outcome/` and `<run>/decisions/`, and check each one's `sha256`
against its listing; skip a file that doesn't match and name it in the
summary. Write the `brief` folder's names, as a JSON array, to
`<run>/brief.json`, and fetch each `job-brief-…` file in it into
`<run>/brief/` the same way. Live files only: an archived one is older than a
month, and its wait has long been answered or lapsed.

## 2. What is owed

```sh
pnpm --filter @some-ui/job-desk owed <run>
```

It prints `now`, what this run writes, briefs first, and `later`, how many
wait for a later run (`MAX_OWED_PER_RUN`). Each entry names its `kind`, the
`outcomeId`, the application's `fingerprint` (null for a reply no
application was matched to, which names its `company` instead), the `step`
(reply, screen, interview or offer) and, for a prep, my `readiness`. Never
add to it or skip one. If `now` is empty, say so in the summary and stop.

## 3. A brief

For each `brief` entry:

1. **The company and role.** With a fingerprint, take them as the record
   names them: the pick in a digest (`brief/digest-…`, fetched as §1
   fetches a file) whose fingerprint it is, else the application read from
   mail (`<run>/outcome/applied-…`), else the fingerprint's own parts. Without
   one, the entry's `company`, and `role` is null.
2. **Research.** Search for the company: what it does, its size and how it
   is doing, recent news, and what people who work there say. Search for
   the role at the company when it is named. Read the pages, never a
   snippet. Prefer the company's own site, reputable news and review sites.
   Every claim cites a page you read (`sources`, `s1` to `s12`).
3. **The fit.** Read the résumé evidence as `ROUTINE.md` §1 says, and the
   posting when the digest's pick carries it. `fit-for` and `fit-against`
   restate what the evidence says, citing it as a digest's fit does
   (`{"evidence":"personal · Natera, 2019–2020"}`). Never claim what the
   evidence doesn't make, and never a `FORBIDDEN_TERMS` word.
4. **Write** `<run>/job-brief-<outcomeId>.json` with the six cards in order:
   `about`, `highlights`, `lowlights`, `fit-for`, `fit-against`, `verdict`.
   Each card is one to three points of at most 25 words, plain and
   first-person where it speaks of me. The `verdict` is `go` or `no-go`, with
   the reasons that decide it. A recommendation, not a ruling: I choose.
5. **Check** it, and fix every finding until it prints `[]`:

   ```sh
   pnpm --filter @some-ui/job-desk check <run>/job-brief-<outcomeId>.json
   ```

## 4. A prep plan

For each `prep` entry, the next step is the entry's `step`:

- **A screen** is a phone screen or an assessment, which the mail can't
  tell apart, so the plan has both parts, the phone screen's steps then the
  assessment's.
- **An interview, an offer or a reply** is one part, named for it.

Steps per part: three to five, or five to eight when my `readiness` is
`unsure` or `not-ready` (C1972). Each step has a short title, the minutes
it takes, and one to three points of at most 25 words saying what to do.
It is generic: what anyone prepares for this kind of step, built on the
résumé evidence where it helps me say my own work. It never names the
company, its products, its people or its site. `check` refuses any word of
the company's name (its Inc, Platforms and the like aside), so a company
named by a plain word ("Block") means saying that word another way.

Write `<run>/job-prep-<outcomeId>.json` and check it against the company
its brief names (the held brief's `company`, else the record's name as §3
step 1 finds it):

```sh
pnpm --filter @some-ui/job-desk check <run>/job-prep-<outcomeId>.json --company "<company>"
```

## 5. Put

Put each file that checks clean, as `ROUTINE.md` §8 step 5 puts a digest:

```sh
curl -sS --max-time 30 -X PUT \
  -H "Authorization: Bearer $JOBS_MAILBOX_TOKEN" \
  -H "Content-Type: application/json" \
  --data-binary @<file> -w '\n%{http_code}\n' \
  "$JOBS_MAILBOX_URL/v1/brief/items/<name>"
```

`201` and `200` are success. `409` means the mailbox already holds another
file under that name: that one is the record, so say so and don't retry.
Anything else: say so in the summary. A file is never put over another; a
correction is a new name (`-r2`), and only when I ask for one.

## 6. Summary

Name each file put and its answer, by kind and outcome id (never the
company), how many were left for `later`, and anything skipped and why. If
nothing was owed, say so in one line.

## Known limits

- A screen's plan covers both a phone screen and an assessment, since the
  mail can't tell them apart. A split is a story for later.
- It reads live mailbox files only, so a wait older than a month gets no
  brief.
- A brief is written once per application, for its first outcome that
  waits and that I haven't answered. A later step of the same application
  gets a prep plan once I say go, not a new brief, unless the brief has
  been archived (a month on): then the company is read afresh.
