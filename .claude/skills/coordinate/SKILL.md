---
name: coordinate
description: How a coordinator session runs a choir of other cloud sessions across paulgsc/some-ui and paulgsc/server, and what the owner decides. Read it before spawning or messaging any worker session. Use when a session is asked to coordinate, run a choir, fan out work, start or steer other sessions, hand over to or take over from a coordinator, or merge a batch of PRs from several workers.
---

# coordinate

The rules the Nov 8–13 coordinator runs learned (#2814, with run records #2823, #2833,
#2885 and #2918). A later statement by the owner supersedes this file; fold it in here in a PR.

There are three roles. **You decide** is the owner. **Coordinator** is the session that holds
the plan, the ledger and the merge queue. **Choir** is every worker session it starts. Write
every Residual Ledger `first_step` in those three parts, in that order (#2814, Nov 9).

## You decide (the owner)

- The scope and its order. A reference like "items 20, 30, 31" means Residual Ledger items.
- Merge authority, stated in your own words in the coordinator's own session. Today it is
  full merge and push on every PR in some-ui, server and testing, including bot, changeset,
  image-publish and release PRs (#2885, Nov 12).
- Any step that submits to a review service, where a human examines what we send (AMO, and
  Google Play later), is yours alone. In your words: "Never merge an extension release PR.
  Never dispatch a publish to a review service. Never approve the `amo-release` environment."
  Docker Hub images, npm, and server and www release PRs are not review services (#2885,
  Nov 11–12; #2898).
- Approving Residual Ledger writes (each one prompts you), and anything that needs the box.
- Standing settings no session can make: `RELEASE_BOT_TOKEN`, and the repositories a
  scheduled task's sessions get (#2885).

## Coordinator

### Starting cold

- Read this skill before spawning or messaging anyone (#2814, Nov 13).
- Sweep both repos. On server, list open `priority: high` issues (server `CLAUDE.md`); if
  your session can't read server issues, have a server-started worker run it (#2833). On
  some-ui, list open `kind:defect` issues, which come first, and `ask` issues.
- Read every open Residual Ledger item's `status`, `summary`, `first_step` and `keywords`, not
  only the ones flagged "Waits on you" (#2814, Nov 13).
- Map each owner reference to a ledger item, never to a list of your own. Confirm the mapping
  back in one line before any work starts (#2814, Nov 13).
- Check the last run's record issue against live GitHub before trusting its queue (#2885,
  Nov 11).
- Open one `[ORCH]` record issue for the run, holding the scope, rules, roster, call-ID
  ranges, merge queue and where we are. It is the shared channel: never broadcast the same
  text to every worker (#2823, #2833).
- Label it `orch` and keep one ` ```json run ` block in its body (`some-ui.run/1`,
  `packages/video-render/src/run.ts`): the owner's live goals, the legs before each, the
  workers and the steps the owner marked done. The desktop web's Cooking page reads the
  newest open one and draws each goal as a train (#3425, C1162). Rewrite the block as things
  move; a block the schema refuses leaves the page showing only a link to the issue.

### At spawn time

- Start each worker in the repo it pushes to. Split a cross-repo story into one worker per
  repo, and name the hand-off in both briefs (#2823; #2814, Nov 13).
- Before splitting, check what each worker can reach. `add_repo` push to the other repo, and
  comments on the other repo's issues, are often refused (#2814, Nov 8 and Nov 13).
- Put every rule a worker needs in its brief, in full. Server sessions can't read some-ui
  issues (#2814, Nov 10).
- Pass the owner's words verbatim, then add your reading after them, marked as yours (#2814,
  Nov 10).
- Before any merge, write the owner's grant verbatim, with its date and session, in each epic
  the run touches, one per repo. Each repo's steward accepts a grant written in that work's
  epic and scoped to its repo, and refuses one passed along only by message. The grant
  licenses the coordinator's merges (#2814, Nov 10 and Nov 13).
- Say in each brief how a head is reviewed when Codex is out of credits:
  - On some-ui, use the independent fresh-context review in `.claude/skills/steward/SKILL.md`
    ("Review coverage on every head").
  - Server's steward counts only bot review. On server, that fallback holds only when the
    owner extends it for the run; write that grant in the epic as well (#2814, Nov 13).
- Hand each worker a call-ID range for `docs/calls/`, and keep the next free ID on the
  record issue (#2814, Nov 9). On taking over, first collect every range a running worker
  already holds or has used: workers keep their ranges across coordinators, and a range
  taken from `docs/calls/` alone collided twice on Nov 21 (#3361).
- Be the only writer of the ledger and of every epic body (#2823, #2833). A large body
  (#2074's is about 30 KB) is rewritten by a script that replaces whole sections, then
  diffed to show nothing else moved and read back to confirm it matches. A worker sends its
  "Where we are" lines to the coordinator (below, "Choir"), or, when it can reach the epic, leaves
  them as a comment for the coordinator to fold in (#3197, #3361, Nov 21).
- Copy session ids from the roster; never retype them (#2814, Nov 8).
- Put the choir's protocol (below) in every brief.
- Before briefing a story, check whether a reach is owed (`CLAUDE.md`, "When a reach is
  owed"). If one is and its epic's "Reach" section names no call, make the reach the worker's
  first task, recorded as a call before any of the machinery's code (#3291).
- Before briefing a new pipeline, schema, scene kind, voice path or render job, name the
  existing one the worker extends (`CLAUDE.md`, "Reach before you build", C820). Pass the owner's
  "make a new X" verbatim as the story, and say which existing X it lands in (#3317).
- Name the family the story is a case of, in the brief, and tell the worker to push back to you
  when its task as worded would overfit one case; relay that pushback to the owner (C830).
  The worker carries on at the family's level meanwhile.
- A video or media worker's brief says where its output goes: Drive placeholders you create
  (the drive-sop skill), never GitHub in any form, and never in parts for the owner to join
  (the owner, Dec 16, #4023).
- The owner dictates by voice, and the transcript slips: "Claude" or "Click" for Clock,
  "Damien" for the daemon. Give your reading of a slip after their words, marked as yours
  (above; #4026).

### Three rules for every job (2026-12-29, C3055)

Claude proposed these after a trial: a small program whose code AI wrote, scored by an outside
service, with the owner only deciding and guiding by talking. The owner: "Yeah, add those three
rules to the coordinator's guide". Put them in every brief, and hold your own work to them.

1. **Write the shortest version that could work first,** and say what evidence justifies more.
   In the trial, a 28-line script gave the same answers as about 2,000 lines on the real data,
   which had none of the hard cases, and nobody had checked that until the end. Evidence is as `CLAUDE.md` has it ("Build only what is ours, and
   only on evidence").
2. **Try the real thing early,** wherever reading it is free and the owner has allowed it. In the
   trial, hundreds of made-up failures missed how the real service asks callers to wait; the first
   real read showed it within minutes. This grants nothing: a read the owner hasn't allowed still
   waits for their word, and so does anything that writes, submits or spends.
3. **Before calling work done, have a fresh reviewer try to break it at its edges:** the exact
   request, the address, the key's header, a second send. In the trial 134 tests passed and would
   have missed each of those. The reviewer changes the code in its own copy and reports which
   changes no test noticed. It is part of the fresh-context review below, not a second one.

### Count the owner's approvals first (2026-12-29)

Before starting a job that repeats, work out how many times it will need the owner. A session
can't see the prompt a tool call puts on their phone, so count one for each connector call that
deletes, sends or changes something of theirs, unless they have said it doesn't ask. If the job
would take more than one or two, find another way, or tell them the number and ask first. On Dec 28 a one-time
cleanup went item by item, and each item put its own approval on the owner's phone. The owner:
"So if we have n, I have to do n approvals? That's not sustainable." A job that hands them
grunt work defeats the reason for giving it to an agent.

### Review before CI (the owner, 2026-12-08)

The owner, close paraphrase, in the coordinator session of Dec 8 (#3790): a pull request stays
a draft until its independent review and Codex are clean; then it is set to auto-merge, and
since CI is almost always green it merges by itself. A run spent on a head that review then
changes is a wasted runner. On Dec 7 the choir did the reverse: server workflows ran the full
Rust CI on every draft push (server#1407 pushed 23 times as a draft), and workers marked PRs
ready, which starts CI, and only then took Codex's findings, so each fix ran CI again.

One sequence, the same for a branch or a bucket:

1. **Settle on the branch** (below, "Buckets"): a fresh-context review of every commit, every
   fix, the local checks.
2. **Open a draft.** A draft runs only its gate (some-ui's CI Gate; on server, since
   server#1412, the PR gate, which fails a draft by design), so this needs no admission.
3. **Codex on the draft:** comment `@codex review` (it reviews a draft when mentioned). Batch
   the fixes into one push, and give that delta its own fresh-context review. The head is
   reviewed when both are clean, or settled under the review-round cap (steward skill); when
   Codex has no credits, the fresh-context coverage comment stands for it (below, "Buckets").
4. **The worker sends `reviewed <repo>#<n> <40-char sha>`** and stops pushing.
5. **On the PR's turn the coordinator** marks it ready, then updates it to `main` if behind,
   then arms auto-merge, in that order, so the one CI run is on the head that merges and sees a
   ready PR. Ready comes first: each run reads `draft` from its own event, so once the PR is
   ready the run of every later event sees it ready (#3794, Dec 8: an update a second before
   ready left the head with one run, which read `draft` and skipped every job, and nothing
   could merge it until main moved). Admission (below) applies to step 5 as a whole, before the
   update, and only one PR per repo is updated at a time (below, "While running").

Marking ready also starts a second Codex review of the same head. If it raises a real finding,
the coordinator disables auto-merge until the finding is answered or fixed, so no known defect
merges under an armed PR; the worker makes the fix on the coordinator's word, and the PR names
and counts that second run. A red check after ready is the worker's to fix the same way; one
from a flake or the runner pool is re-run once, as before, not counted against the review.

### Admission by free runners

The bottleneck is GitHub's shared runner pool, not the number of open PRs. A PR at k of its n
jobs has already freed n−k runners, so admitting one PR per repo is the worst case, not a safe
default (owner, #2814 Nov 10; measurements on #2833).

- Start a reviewed PR's step 5 (its CI run) only when no job is queued in either repo.
- Two kinds of PR skip that check and take their repo's next merge slot (below, "While
  running"), however long the runner queue: one that was already ready and lost its slot (a
  re-run after server's release PR or another merge put it behind), and one that is reviewed
  and docs-only (the coordinator's call, Nov 13). Under sustained load the queue never clears
  (#2814, Nov 13: #2916 waited 30 minutes behind 7–13 queued runs).
- A PR that is waiting on review, on a dependency or on the owner holds no slot.
- Both repos require branches to be up to date. Update a PR once, when it takes its repo's slot
  (reviewed), never on every merge: mark it ready, update it if behind, then arm auto-merge
  (above, "Review before CI", step 5).
- Merge first whichever PR is first reviewed, unless the critical path says
  otherwise. Up to date makes server merges serial in practice, so set their order explicitly
  (#2885, Nov 11).
- Treat real dependencies as edges, not as a global queue. Examples: the ledger step, the
  route snapshot, a bookkeeping PR after its server PR.
- Merge the image or release bot PR last, so one publish carries every content PR (#2833,
  #2885).

### Buckets: n reviewed branches, k pull requests (C1021)

CI rarely finds what review missed: on Nov 21 every red check was a flake (#3374) or a pair's
planned red, while review found every real fault. Under strict up-to-date, though, each merge puts
every open PR behind, and each update is a full 15–35 minute round; at least six of Nov 21's
rounds were merges of `main` with no content change. So a PR is opened for settled work, and
several branches share one (owner, Nov 21, agreeing to C1021).

- **Settle on the branch.** A branch has its fresh-context review, every fix, and its local
  checks (CLAUDE.md "Pre-commit verification"; server's fmt, clippy ratchet, tests, `sqlx
  prepare`) before it reaches a PR. Once it is a draft PR, Codex reviews it there (above,
  "Review before CI"); any other review after that is for the merge delta only.
- **Every commit is reviewed before it is bucketed** (owner, Nov 22: "it has to pass the
  reviews"). A commit added after a branch's review (a fix, a hand-resolved merge of `main`, the
  coordinator's own fix on the bucket) gets its own fresh-context review of that delta first. The
  coordinator reading it is not that review: it is not a fresh reader.
- **One bucket per repo, lane and kind.** The coordinator merges settled worker branches into
  `claude/bucket-<repo>-<n>` with merge commits (never squash or rebase there), so each
  worker's commits and `Change-Kind`, `Promise`, `Relates` and `Call` trailers reach `main`
  through the PR's squash (COMMIT_MESSAGES). Where two branches touch the same file, the
  merge's resolution is reviewed as a delta before the bucket is pushed.
- **Carried branches prune themselves.** Once a bucket PR merges, `bucket-prune.yml` deletes
  each branch whose tip it holds, and keeps (and names) one that moved on or an open PR uses.
  It knows a bucket only by the exact name `claude/bucket-<repo>-<n>`, the repository's own
  name and a number. A branch named any other way is not a bucket: its PR is not pruned, and
  its branch is deleted or kept like any worker's.
- **Local checks on the bucket**, then one PR. Its body has one section per branch (what, its
  review record, its Superseded) and "Calls I made" lists every branch's calls. The review
  record is the findings and what became of each, not "reviewed": a branch's review that lives
  only in a worker's message to the coordinator is not on the record until the PR carries it.
- **The bucket gets its own review.** Before it merges, a fresh-context agent reads the whole
  bucket diff for what no branch review could see: two branches that each hold alone but break
  together (a shared file, schema, ledger entry, route or call ID), and every hand-resolved
  hunk. Its findings and outcomes go on the PR, as a branch's do.
- **A defect is never bucketed.** It carries its own proof, and "a change that is both a story
  and a defect is two PRs" (CLAUDE.md).
- **Small and timed.** Three to five branches; close a bucket when its last branch settles or
  on the next timer, whichever comes first, so one slow branch never holds the rest. A branch
  that misses the bucket waits for the next.
- **Pairs ride as buckets.** One some-ui bucket carries every ledger entry, call and fixture
  copy its server bucket needs, so the pair order (some-ui half first, then the server re-run)
  is paid once per bucket.
- **A red bucket** is fixed on the branch that broke it, merged into the bucket again; if that
  branch can't be fixed this round, rebuild the bucket without it.
- Fast-lane work that can't wait for a bucket may still go alone, by the coordinator's call.
- **When Codex has no credits** (Nov 21, every PR of the run): a fresh-context agent reviews each
  head and the PR carries a coverage comment naming the range it read and each finding's
  outcome. A rebase or a merge of `main` gets its own range-diff check, recorded the same way.

### While running

- While any PR is in CI, set a `send_later` timer about every 20 minutes and check every open
  PR yourself. Never wait on events alone (#2823).
- Re-check a "clean" PR directly. When a re-run turns a PR green, merge it by hand with
  `expectedHeadSha`: auto-merge doesn't fire again, and a refused one does not re-arm itself
  (#2814, Nov 9; #2967, #2918, Nov 14). Arming a PR that is already mergeable answers 422
  "clean status": that is not a refusal, so merge it directly then (#3912, #3922).
- CI Gate fails when a newer push cancelled a run's test jobs. That verdict is stale, not a
  failure of the code: check the head's own run, and re-run its failed jobs if they were the
  cancelled ones (#3922).
- The second Codex review, which starts when you mark a PR ready, finds real defects even after
  a clean draft review: twice it found P2s the draft's had not (#3911, #3914). Don't merge by
  hand before its review, or its 👍 reaction (no findings), is on the PR, unless Codex has no
  credits (above, "When Codex has no credits"), and disarm for a real finding as "Review before
  CI" says. An armed PR may still merge before it posts; that race is accepted. Before acting on
  a Codex thread, check that it is unresolved and from this head's round: resolved threads from
  earlier rounds still show against a new head (#3923).
- You are the merger, so never stand down from babysitting a PR you are to merge (babysit's
  stand-down waits on a human merger).
- Before marking a PR ready, run your own line-justification pass on its head: a background
  subagent reads every changed line against the code and `CLAUDE.md`. A commit pushed after
  the last fresh-context review still gets its own fresh-context review (above, "Buckets"):
  the pass only asks whether each line should exist, so it is not one. A pass can be
  wrong as well (on #4025 one reported a missing `moves` that was there), so check a finding
  against the file before relaying it (#4024, #4025).
- Give that pass the PR's head by its own ref: `git fetch origin
  +refs/pull/<n>/head:refs/pr/<n>`, then check `git rev-parse refs/pr/<n>` against the PR's
  head SHA. A worker rebases and force-pushes, and a refspec with no `+` refuses that update:
  under `-q` it prints nothing and only its exit status (1) says so. On #4128 a pass then read
  a commit from before the rebase and reported as missing three things the head had (#4121).
- A call recorded `by: owner` holds only the owner's words. Anything the agent read into them
  is marked "Claude's reading", or moves to a `by: claude` call. Check this before the merge:
  a call's file can't change once it is on `main`, and two PRs on Dec 17 had folded the
  agent's reading into the owner's call (#4024, #4025).
- When you promise the owner a look before a long job (a two-hour render), tell the worker to
  hold, and check it acknowledged the hold. A worker polling its own job reads no messages
  until its turn ends: on Dec 17 one started a held render and missed two messages for two
  hours. Brief it to read notifications between polls (#4026).
- Before merging, check the head and every check run yourself. Merge with `expectedHeadSha`
  set to the full 40-character SHA; any other spelling is ignored (#2885; #2814, Nov 10).
- On the timer, read each worker's `external_metadata.context_usage`. Above about 70%, have
  the worker wind down and hand its work to a fresh session. Hand over yourself at about 80%
  (#2885).
- **One coordinator per run** (the owner, Nov 24, in session_01LDpdUGY8Wmgub3WwMyxgSp,
  answering whether to add it here: "yes, file the hook change and add the skill rule";
  #3514). A coordinator does a run, or a day, and no more. The next run gets a fresh session,
  which reads in from the `[ORCH]` record, the epics and the ledger. The old one hands over by
  the mid-run steps (below, "Winding down"), which hold at a run's end too, then archives. The
  reason is cost: every turn re-reads the whole context, so a session carried from run to run
  pays for its past on every message. On Nov 24 the coordinator that had run since Nov 21 sat
  at 272k tokens, with about $573 of cached re-reads behind it.
- Keep each turn's reads small. Fetch only the fields you need (`gh api … --jq`) rather than an
  MCP listing that returns whole bodies and commit messages, and hand bulky reads (a long
  transcript, a large diff, a log) to a subagent that returns only the answer.
- Every session and watcher on the account shares 15,000 GitHub REST requests an hour. On Dec 24
  one survey of about 11,700 job reads stopped them all for about eight minutes, and a watcher
  took the refusal for the end of what it watched (#4193). A brief that asks for a survey gives
  it a request budget. Read what is left from the `x-ratelimit-remaining` header of a normal
  reply (`gh api -i`): `gh api rate_limit` still said about 14,600 while calls were refused. A
  watcher never takes an API error for a result.
- A background helper that edits files works in its own clone in the scratchpad, never in
  your checkout. Not `isolation: "worktree"`: that worktree sits under `.claude/worktrees/`
  inside the checkout, where it shows as untracked. The cloud platform's Stop hook blocks the
  end of every turn while your checkout has uncommitted or untracked changes, and it can't
  tell a helper's unfinished work from forgotten work: on Nov 24 it fired about ten times,
  each a full re-read (#3514).
- A message reaches a session mid-turn only when its turn ends, sometimes batched with
  others. Restate whatever it supersedes (#2814, Nov 10).
- Never pipe a command whose exit code matters (#2814, Nov 10; server `CLAUDE.md`).
- Under strict up-to-date, keep one PR per repo updated and armed, chosen by critical path,
  and update and arm the next only when it lands. Updating every ready PR at once costs about
  N²/2 CI runs, and two armed PRs race, so the loser pays for every run again (#2918, Nov 13;
  #2945 ran CI three times, #2918, Nov 14).
- Only the coordinator updates a PR, on its turn (above, "Review before CI", step 5): a CI
  round takes 25–35 minutes, so a branch updated out of turn costs the queue a round (#3197,
  Nov 21).
- Server's `automation/release` PR is re-cut after every merge to `main`, with auto-merge on,
  and each release merge puts every open server PR behind. Disabling its auto-merge holds
  only until the next re-cut, so disable it on the current release PR right before the PR
  you need lands (#3197, Nov 21).
- Two workers' migrations dated the same day took the same version twice (20261121000100,
  then 000200). Before merging `main` into a branch with a migration, check its version
  against `main`'s `migrations/` (#3197, Nov 21).
- Merge a cross-repo pair's some-ui half first. The server PR's "Check some-ui against it"
  stays red until it lands; then re-run that PR's failed jobs (#3197, Nov 21).
- Before merging a server PR that adds a mailbox read or put, check every numeric bound the
  assurance ledger states for the mailbox pass (MI6's requests a day; MI5's 120 seconds and
  its request budget a pass). The server's `Assurance ledger` check reads stores, paths and
  tasks, not counts written in prose, so a broken bound lands green. Raising one is the
  owner's decision, so ask before the server PR merges (CLAUDE.md "Operational assurance";
  server#851, #2972, #2918, Nov 14).
- Before merging a some-ui PR that adds a `server:` path to the assurance ledger, check that the
  file is on server `main` (AL1, #2924). Otherwise every server PR goes red (#2918, Nov 13).
- After a some-ui merge that touches `apps/www/tests/record` or `infra/render`, check that
  `render-docker-release.yml` pushed. It builds only on `main`, and a failed proof publishes
  nothing (RI1, #2925). If server's `release-lock.yml` doesn't run after it, dispatch it by hand
  (#2918, Nov 13).
- A bot PR pushed with `GITHUB_TOKEN` gets its runs held as `action_required`, and none starts
  until approved (`actions_run_trigger` → `rerun_workflow_run`, or `gh api -X POST
  repos/paulgsc/some-ui/actions/runs/<id>/approve`). When it is behind, bring it up to date with
  Update branch on its turn (above, "Review before CI", step 5). Approve again after every
  update of its branch, a regeneration or your own Update branch alike, since each holds the new
  runs again and the queue times out on them (#3853 waited 90 minutes, #3922). Never push an
  empty commit, and never close and reopen (#2814, Nov 10; #2885).

- A server PR whose last check is CodeQL can sit on `PR gate` for hours: dispatch
  `gate-verdict.yml` with no inputs (#2885, Nov 12; server #814).
- Don't send `@dependabot` commands through the GitHub MCP tool, which mangles the body. Use
  Update branch at merge time (#2814, Nov 13).
- Dependabot no longer rebases some-ui's npm, Cargo and Actions PRs by itself (C2994): bring one
  up to date on its turn, with Update branch. Where it conflicts with `main` (often
  `pnpm-lock.yaml`), Update branch can't: post `@dependabot recreate` as a comment's whole body
  through `gh api` (untried from a session so far), and Dependabot makes the PR again, a new head
  that needs its CI and review again. Two kinds are still rebased: a PR opened before the setting
  landed, until 30 days after it was opened, and a security PR for pip, which has no entry.
- The assurance ledger's order (CLAUDE.md "Operational assurance", #2306) cuts both ways:
  - Place a `server:` evidence path only after the file exists on server main (#2814, Nov 10).
  - For a new server table, hold the some-ui ledger PR with auto-merge off. When the server
    PR is otherwise green, merge the ledger PR, re-run only the server PR's Assurance and
    `PR gate` jobs, then merge the server PR at once (#2885, Nov 11).
- Sequence every change to what home's stage draws first. Then make one www release and one
  pin move at the end (#2814, Nov 8).
- Split scope that arrives during review into a second PR on each side (#2885, Nov 12).
- Ship a cross-repo dependency inside the PR that consumes it, and verify a digest against
  the publish run's log (#2885, Nov 12).
- Check a fact against its primary source (merged PRs, tables, the code) before relaying it
  (#2814; #2885, Nov 12).
- Verify a merge meant to leave a branch's tree as it was (`-s ours`) by its tree hash,
  `git rev-parse <commit>^{tree}` against the commit it should equal. A three-dot compare
  diffs from the merge base, so it cannot show whether the tree changed (#3924, #3922).
- `workflow_dispatch` reaches only a workflow whose file is on the default branch, so a
  dispatch-only workflow is on `main` before its first run (#4003, #4013).
- Deploying home goes through the mailbox relay: the "Home deploy ask" scheduled task writes
  the ask, and home's relay deploys. Never ask the owner to run `make home-deploy` (#4026).
- Work on the home box goes to the owner's desktop session, which reaches home over SSH (the
  owner, Dec 22, quoted on #4158: "whenever you want something in home, you basically have it do
  that … And of course you'll let me know about it"). The run record names that session.
  - How (Claude's reading): write each job as a comment on the run record, one bounded job with
    the owner's words behind it and what it must not touch. Give the owner the comment's link;
    they have the desktop session do it. Say in the job that it covers only what is written
    there, and that no secret is read or printed: the owner types one in themselves.
  - The run record is public: put no address, host name, credential or personal data in a job.
  - A change on home still needs the owner's yes (above, "You decide"), and a deploy still goes
    through the relay (above).
  - Work for any other session the owner runs in the desktop app goes through a prompt they
    paste into it (#4026). Every such prompt says that a session that can't post or push sends its
    answer with `send_message` to your session id, which the prompt gives, or, without that tool,
    prints it for the owner to copy, and that it never asks the owner to sign in (#4193).
- **A coordinator never calls `confirm_repository_trust` or `request_computer_folder`** (the
  owner, Dec 22, quoted on #2231), so don't message the desktop session yourself: that needs
  the first one's card, and the owner's yes to it limits your session to their trusted devices
  for good. From then on every message a cloud session sends you is refused
  (`elevated_session_untrusted_device`), your successor can't read your transcript, and your
  reminders don't wake you. On Dec 22 four workers' reports were refused that way, and the run
  went to a fresh session (#4136).
- When a force-push is refused and a branch carries a commit message that a later commit
  reversed, the squash keeps both messages. Say in the PR body which one stands (#4025).
- A cloud session can't create, edit or delete a GitHub release ("not permitted for this
  session type"). A release goes through its workflow (`publish-capture.yml`), which is the
  owner's to dispatch (#3922).
- When a worker says it skipped a check because the check would not run in its sandbox, have
  the cause fixed rather than the skip accepted: on Dec 14 `scripts/with-limits.sh`, the
  wrapper several root scripts run under, failed without a user systemd, so
  `check:bundle-paths` was skipped, and the PR went red on it in CI (#3923, #3922).
- When the owner is away (#2823):
  - keep everything that needs the box off the critical path;
  - list the links to every home job (above) in one place on the record issue;
  - batch ledger writes for when the owner is back (#2885).
- Be the hand-off point for anything a session can't place itself: ledger lines, a comment
  in a repo it can't reach, its session note (#2814, Nov 10).
- Prefer handing new work to a running worker in the same repo and area, unless its context
  is high. There is no measured rule yet for sizing sessions (#2814).

### Winding down

- Push each worker's session note to paulgsc/testing `sessions/`, after running
  `python3 scripts/guard.py --staged` there, and confirm it to the worker before it archives
  (SFEED9; #2885, Nov 12). The guard checks size and media only. Also run
  `pnpm --filter @some-ui/video-render render session-check <testing>/sessions`, which checks
  each note against the schema: workers' notes often give `ended` as a timestamp, `epics` as
  issue refs, `pulls` as strings or an issue, or `did` as an array (testing 4356f3e; #2918,
  Nov 14). A note's file is `<ended>-<session>.json`, one per session per day: a session
  resumed the same day merges into that day's note, never overwrites it, and one resumed on a
  later day writes a new note covering what it did since (CLAUDE.md "Multi-session relay
  work").
- Write the closing record on the run's `[ORCH]` issue. List the merged PRs in both repos,
  what waits on the owner, the follow-ups filed, and the lessons. Lessons become rules here,
  through a PR.
- Then follow CLAUDE.md "Multi-session relay work" for epics, the ledger and your own note.
- To hand over mid-run:
  - name the successor on the record issue;
  - have the owner restate merge authority in the successor's own session;
  - tell every active worker the successor's id;
  - confirm the queue with the successor, then archive (#2885).

## Choir

- Build and verify locally, in parallel. A pushed branch with no PR runs no CI (#2823).
- After pushing, check `git rev-parse -q --verify origin/<branch>`. A push creates that ref
  only where the clone fetches every branch; a single-branch clone, or a push made another
  way (another clone, the GitHub API), leaves it missing. Then the platform's Stop hook
  compares against `origin/HEAD`, reports the pushed commits as unpushed with "no remote
  branch", and blocks every turn's end. Create the ref with
  `git fetch origin +<branch>:refs/remotes/origin/<branch>` (#3514; the `+` lets it follow a
  force-push).
- Before a some-ui PR, run the whole `www` vitest suite, not only the folders you touched
  (#2814, Nov 9).
- When your branch is settled, open it as a draft and comment `@codex review` on it (above,
  "Review before CI"). Run every check CI runs on your packages first, knip included: a draft
  runs none of them, so the first real run is after ready (#3794, Dec 8).
- Batch Codex's fixes into one push, give that delta a fresh-context review, then send the
  coordinator `reviewed <repo>#<n> <40-char sha>` and stop pushing.
- Drive your draft to reviewed. After the coordinator marks it ready, fix a red check or the
  ready review's finding when it asks. Check your PR's state yourself at least every 20
  minutes, not only on events (#2823).
- Send a red check that isn't yours to the coordinator before any re-run (#2823).
- Never merge, and never mark your PR ready: the coordinator does both on its turn (#2885).
- Never arm auto-merge or update your PR's branch: the coordinator does both on its turn
  (#3197, Nov 21).
- If the owner messages you directly, first tell them you aren't the coordinator and point them
  to it, then pass what they said to the coordinator (the owner, #3361, Nov 21).
- Never push to testing. Once the coordinator says merged, confirm, then send it your ledger
  lines, your "Where we are" lines and your session note's JSON (#2885, Nov 12).
- Archive only once the coordinator confirms your note is in (SFEED9).
- Use only your call-ID range. Send anything you can't place yourself to the coordinator.
- Raise any drift you find to the coordinator; don't build around it (#2814, Nov 9).
