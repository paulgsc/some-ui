# The daily reflections run

A scheduled task runs this every morning at 09:00 Pacific, in a fresh session
with the GitHub MCP tools, the mailbox (2a) and a checkout of
`paulgsc/some-ui`, and with the Google Drive connector when it has one. It
answers the study reflections the owner writes or says on their phone and the drama
prompts they ask for there, which home keeps and hands it through the Jobs
mailbox, and those the owner shared from their phone into Google Drive before.
For each study reflection: a scene of word sets, one to read aloud and one for
the grammar lens (part A), and a GitHub issue for anything it says about the
app (part C). For each drama prompt: a drama (part B). Each scene and drama
goes home through the mailbox, and home keeps it for the phone's "From the
routine" list. When fewer than three of the routine's scenes wait unopened on
the phone, it also writes stock scenes that answer no reflection (part D), and
every run leaves a record of itself in the mailbox (step 12), which the phone
shows as when the routine last ran and what it brought. What the owner said in
Studio is filed as a pending issue in the repository it concerns (part E), and so
is a clear wish in a note said with Speak and marked "About the app" (part F).

Home is the record of everything this run reads and writes: the reflections,
the prompts, the transcripts of their voice notes, and the scenes and dramas
that answer them. After each pass home leaves the reflections bookkeeping in
the mailbox as its index (2b); when it stands, the run reads it instead of
counting.

The run works in the mailbox (`curl`), the checkout, GitHub (the GitHub MCP
tools, `mcp__github__*`; load them with ToolSearch if they are deferred), and
Google Drive (the Google Drive connector) when it has it. It changes nothing in
the repo: no commits, no pushes, no PRs; the issues of parts C, E and F are its only
GitHub writes.

**What still needs Drive, and why.** The run does its whole job without the
Drive connector except for these, and says in the summary which it couldn't
do:

- **Copies for refreshing away from home** (6a, 10a). Away from home the
  phone can't reach home, so "Open new words from storage" picks a scene's
  word sets from `Read aloud/sets`, and "Open a scene from storage" a drama
  from `Dramas/requests` (the owner's decision D4, paulgsc/some-ui#2183).
  Each copy is of a scene or drama home already holds. The run reads Drive
  for what the mailbox's live files don't give it (one asked back from home
  arrives after the run): a drama older than the live ones (step 8), and,
  while home's index doesn't stand, every deck under `Read aloud/` for step
  4's word ids, since a copy doesn't say whether home's scene is still
  live.
- **Reflections and prompts only Drive holds:** a phone on an APK without
  HF3 and HF4 shares them to `Study ledger/reflections` and `Dramas/requests`
  instead of sending them home, and Drive keeps each one shared there. A run
  without Drive leaves them waiting for one with it.
- **Scenes only Drive holds:** the routine's scene folders home doesn't
  (2b's `lacking`): scenes retired before the mailbox opened, and scenes
  whose folder an earlier run wrote and whose mailbox put failed. Their decks
  are read for word ids (step 4), and one that holds both files answers the
  reflection its folder names, as step 3 says: when home's index stands, only
  under the group's `base`, never under an earlier one, or, for a group with
  nothing written, under the base of a file the phone shared. A run without Drive
  can't read them, so it may answer a reflection one of them already
  answers, and a word id it writes may already mean another word in one of
  them: it says so in the summary.
- **The `Inbox/` triage** (step 11).

The scheduled task's prompt points at this file, so a change to the run is a
reviewed change here. The decks' shape and length are `deck-prompt.md`'s
(step 2). When this file and that prompt disagree, the prompt wins and this file
is the bug.

## Before anything

First run `node -e 'console.log(new Date().toISOString())'` and keep what it
prints: it is when this run started (2b's `--now`, step 12's `startedAt`).

1. If this session has the Google Drive connector, find the Google Doc titled
   `README — Drive SOP` in My Drive (its parent is My Drive's root; ignore
   copies in Archive/) and read it before any Drive write; it is the rule for
   where files go and what they are named, and wins over this file on that.
   Its "Read aloud/" and "Dramas/" sections describe these jobs. Check every
   Drive result's owner is paulgathondudev@gmail.com; if one isn't, leave
   Drive alone for the rest of the run, as if the connector were missing, and
   say so in the summary. Without the connector, skip every Drive step in
   this file (each says "with Drive") and say so in the summary: what that
   leaves undone is "What still needs Drive" (above), and nothing else.

2. In the repo, on `origin/main`
   (`git fetch origin main && git checkout --detach origin/main`), run
   `pnpm install` from the repo root, then build what the checkers load:
   `npx turbo run build --filter="@some-ui/topik^..."` (topik's dependencies,
   under a minute). Then read this file, `packages/some-content/prompts/read-aloud-generator/index.md`
   (all of it), the deck prompt
   `packages/ui/topik/src/lib/topik/read-aloud/deck-prompt.md` (all of it: the
   practice, the context and its genres, the levels and how many lines each
   one's pool takes, the lens), `docs/makjang/README.md` ("The loop through the
   learner's drive"), the opening of `CLAUDE.md` ("What this repository is: two
   mandates") and its "The phone and the desktop web are separate surfaces",
   and `apps/mailbox/README.md` ("What a put must satisfy" and the API table).
   Where a repo doc names word-set files differently from the SOP, the SOP
   wins. The two loops through a learner's drive in those docs are for other
   learners (the owner's decision D5); this run answers the owner through
   home, and where they say a folder's description marks a reflection
   answered, this file says how this run tells.

2a. The mailbox. `JOBS_MAILBOX_URL` (no trailing slash) and
`JOBS_MAILBOX_TOKEN` are set in this environment. Check it once:

```sh
curl -sS --max-time 30 -o /dev/null -w '%{http_code}\n' \
  -H "Authorization: Bearer $JOBS_MAILBOX_TOKEN" \
  "$JOBS_MAILBOX_URL/v1/scene/items?limit=1"
```

`200` means it is usable. Use only `curl` with that `Authorization` header,
never print the token, and don't turn on shell tracing (`set -x`). If either
variable is unset or empty, or the check answers anything else (`401` is a
wrong token, `404` a mailbox not yet taking scenes, `000` no network), this run
can't reach home: write nothing anywhere, skip parts A to F, step 11 (the
`Inbox/` triage) and step 12, and say so in the summary. A scene or drama
Drive alone held would never reach the phone's list, since no step puts
Drive's files home, so what waits is answered by the next run that reaches
the mailbox.

To list a folder:

```sh
curl -sS --max-time 30 -H "Authorization: Bearer $JOBS_MAILBOX_TOKEN" \
  "$JOBS_MAILBOX_URL/v1/<folder>/items?after=0&limit=50"
```

and, for its archived files, the same with `archived` in place of `items`.
Each answer is `{"items":[{"seq","name","size","sha256","contentType","putAt","liveSince"}]}`,
oldest first; ask again with `after` set to the highest `seq` in the answer
until `items` is empty. An answer that is not that object means the mailbox
has failed: skip what needed that listing and say so in the summary.

2b. Home's index. If the mailbox is usable, list its `index` folder:

```sh
curl -sS --max-time 30 -H "Authorization: Bearer $JOBS_MAILBOX_TOKEN" \
  "$JOBS_MAILBOX_URL/v1/index/items?after=0&limit=50"
```

The mailbox keeps one index per routine, the newest: take the item whose name
starts `index-reflections-` (if a listing ever shows two, the greater name is
the newer). The index is home's view of what it holds, not a record, so there
is no older one to read or ask for. Fetch it from `index/items/<name>` as
"Voice notes" fetches a transcript, and check its `sha256`. A `404` means home
put a newer one since the listing: list again, once.

It stands for this run when it reads as a reflections index and the time this
run started is before its `validUntil` (or its `validUntil` is `null`). Don't
judge that by eye: save the index, and, with Drive, every scene folder in
`Read aloud/sets` and in each dated folder of `Read aloud/archive` (step 3
lists them; download nothing) as
`[{"name":"<folder name>","description":"<its description>"},...]` (without
Drive, `[]`), both in scratch files outside the checkout, and run, from
`packages/ui/topik`:

```sh
node scripts/stands.mjs --now <when this run started> <absolute path of the index> <absolute path of the folders>
```

Give it the start time you kept before step 1.

It prints `stands`, `why` (each reason it doesn't, in the owner's terms) and
`lacking`: the bases of the routine's scene folders Drive holds that home
doesn't ("What still needs Drive"). Only a folder an earlier run wrote
carries such a base, in its description (`answers: <base>` or
`stock: <base>`); this run writes none (6a), since each folder it writes is a
copy of a scene home holds. Without Drive, `lacking` is
empty because nothing was listed, not because home holds every scene.

When the index doesn't stand, or there is none, do the bookkeeping as written
below, from the mailbox (and, with Drive, from what only Drive holds), and say
why in the summary in the owner's terms ("Home hadn't caught up, so this run
counted the lessons itself"). When it stands, each step below says what it
replaces ("When home's index stands"). The run never redoes or second-guesses
what the index says. A name in the index's `skipped` is a file home couldn't
read: say so in the summary.

### Voice notes

Home hears the voice notes, and the run reads what home heard: never the
audio. Install no speech model and download no note's audio, in any part.
Each transcript is a file in the mailbox's `transcript` folder,
`transcript-<note>-<n>.json`, holding
`{"schema":"some-ui.voice-transcript/1","note","of","ref","at","text","language","model","heardAt"}`:
`note` is the phone's id for the note, and `language` is Whisper's code (`en`
or `ko`). **One with an empty `text`** is home's answer for a note it found
silent or never heard (its `verdict`'s `kind` is `nothing_said` or `failed`):
that note has nothing to read and never holds its reflection or prompt back.
While another of its notes hasn't been heard, that one makes it wait, as
below; once none does, answer it from what it says in writing and in the
notes home did hear, never from a guess at what was said, and say in the
summary that home couldn't hear it. One with nothing
written either is **nothing to go on**, below. Home files its older silent notes many at a time, so one run may find many
reflections and prompts free to answer at once: the limits of steps 3 and 7
hold, and the rest wait for later runs. Count such a note in none
of `voice`'s numbers: the phone says of a `missed` note that home never got
it, and home has this one, under Takes, "Needs your attention".

Once per run, list the folder, live and archived, as 2a says. Then:

- **A reflection's note** is an entry in `<base>.json` whose `kind` is `voice`
  (its audio, if the phone shared it, is the `<base>_voice-*` file the entry's
  `file` names); its `id` is the note's id. Its transcript is the live
  `transcript-<id>-<n>.json` with the highest `<n>`, compared as a number.
  For a session read from the mailbox (step 3), its spoken reflections are
  the live transcripts whose body has `"of": "reflection"` and whose `ref` is
  the session's id, one note per distinct `note` (the highest `<n>` of each),
  in the order of their `at`. A session may have only these, and nothing
  written: it is a reflection as much as any other, and home's index lists it
  (step 3, RB2).
- **A drama prompt's scene notes** are named by its `Scene, spoken` line, in
  the order they were said (`drama-<stamp>.voice-<n>.<ext>`, in the order of
  `<n>`). The prompt names each one's id in a line under its agent note,
  `<!-- notes: {"<voice file name>":"<id>",...} -->` (the JSON between
  `notes: ` and ` -->`). Each note's transcript is found by its id, as a
  reflection's is. A prompt shared to Drive has the voice files beside it; a
  prompt read from the mailbox has none, and its notes are only these names
  and ids: never look for their audio.
- **A drama prompt shared before the phone named ids** has voice files beside
  it and no `notes` line. Their notes went home under the prompt's stamp, but their names don't carry it:
  fetch each live transcript no reflection or prompt claims by id, once per
  run, and match an older prompt to the ones whose body has `"of": "scene"`
  and `"ref": "drama-<stamp>"`, one note per distinct `note` (the highest
  `<n>` of each). They all carry the prompt's time, so their order is
  unknown: say so in the summary when there are several.
- **Each transcript you use:** fetch it with
  `GET "$JOBS_MAILBOX_URL/v1/transcript/items/<name>"`, check the bytes' SHA-256
  against the listing's `sha256` and the body's `schema` and `note`, and read
  its `text`.
- **Archived:** a note with an id (a reflection's, or one a prompt's `notes`
  line names) with no live transcript but an archived one is asked back by
  its own name (`PUT "$JOBS_MAILBOX_URL/v1/transcript/wanted/<name>"`, no
  body, the highest `<n>`).
  For an older prompt with too few matches, ask back the archived transcripts
  put (their `putAt`) between a day before the prompt's stamp and seven days
  after it, at most ten a run; a later run matches them by body.

**When home's index stands (2b)**, a reflection group or a drama prompt read
from the mailbox has its notes in the index (step 3's `reflections`, step 7's
`prompts`): its `notes`, each the phone's `note` id (and, for a prompt, the
voice `file` its `notes` line names) and its newest `transcript` (`name` and
`sha256`, or `null` while home hasn't heard it), and its `voice`. Its
`voice.state` is `heard` (every note has a transcript, or it has
none; a transcript may be an empty one, so read each before you answer, and
answer as above when it is),
`waiting` (one hasn't, and its two days, from `voice.since` to `voice.until`,
aren't over: it waits, as below) or `missed` (they are over: answer it from
what it says in writing, if anything, and in the notes home did hear, as below). Don't list the `transcript` folder or work
out the wait for these, but for a group a Drive reflection file holds part of
go by the `transcript` of the notes no file holds (step 3): fetch each transcript by that name as "Each transcript
you use" says, and check its bytes against that `sha256` as well. A missing
one is asked back as "Archived" says, and then it waits. A reflection or
prompt read from Drive keeps the rules above.

A note home hasn't heard is one with no transcript at all to use (an empty one
is an answer, above; for an older drama
prompt, fewer distinct notes than voice files beside it), including one asked
back this run. Its reflection or prompt waits, so what was said is read once
home has heard it: don't answer it this run, and skip it in step 3 or 7 so it
doesn't use up that step's limit. Count it in the run record's
`voice.waiting` (step 12).

A note reaches home from a paired phone once it is kept (a drama prompt's
scene notes too, before the prompt is shared), and from a phone that isn't
paired not until it is. So once its voice file
(or, without one, the reflection's file) has been in Drive for two days, or,
for a reflection or prompt read from the mailbox, its file has been there for
two days (its `putAt`; a reflection group's newest; for a group with nothing
written, the index's `voice` says when, counted from when home took its newest
note), and
nothing is coming back for it (this run asked none back for it, and
`GET "$JOBS_MAILBOX_URL/v1/transcript/wanted"` lists no open ask for it: a
note with an id by its transcript's name, and for an older drama prompt any
open ask), stop waiting: answer the reflection or prompt from what it says in writing, if
anything, and in the notes home did hear, and
count it in `voice.missed`.

**Nothing to go on.** When home heard none of its notes, by an empty `text`
or because its two days are over, and nothing is written beside them:

- a drama prompt still asks for something: write the drama its request block
  describes;
- a reflection is left. Write no scene for it, and let it use up none of step
  3's limit. A reflection file in Drive can be one. A mailbox group
  has something written, or, when home's index lists it with nothing written,
  words home heard in one of its notes, so
  it is one only if you read its notes and find no words after all. Count it in none of the run record's
  numbers (step 12: not `found`, `voice` or `spoken`), don't call the run `partly`
  for it or name it in `problems`, and name it in the summary.

If the transcript listing isn't the object 2a describes, every voice note
waits, whatever its age, and `voice.unread` is `true`; those notes count in
neither `waiting` nor `missed`, since whether home heard them is unknown.
Voice notes never go to the mailbox from this run.

### What I said with Speak

The owner can say a note on any page of the phone. Those for this run wait in
the mailbox's `spoken` folder, and home takes each back once every run it is for
says it has read it. Read them before part A, on every run with a usable
mailbox, whether or not home's index stands.

List the folder's live items as 2a says and save every page's `items` as one
array, `<scratch>/spoken/listing.json` (`[]` when there are none). Fetch each item
beside it under its own name (`GET "$JOBS_MAILBOX_URL/v1/spoken/items/<name>"`).
An answer that isn't the object 2a describes leaves them all for the next run: skip
part F too, go on with everything else, and say so in the summary. Otherwise, from the repo root:

```sh
npx turbo run build --filter="@some-ui/job-desk"
pnpm --silent --filter @some-ui/job-desk spoken reflections <absolute path of the folder> > <scratch>/spoken.json
```

It prints `take`, the notes to take in, each with what home `heard`, the page it
was said on (`ref`, its wing first) and what the owner said it is `about` (`app`,
`this` for what was on the screen, or `null`) and whether a wish in it `mayBeFiled`; `drop`, notes whose words aren't this
run's, now or any more; `left`, older copies of notes already read; and `skipped`,
files that don't read, which go in the summary by name: nothing of such a note is
taken in or signed.

Sort each of `take` as C1 sorts a reflection's statements:

- **About studying,** in a note begun in `practice`: it shapes the pairs and stock
  scenes this run writes (steps 4 and D3), as what a reflection says does: their
  level, and what to practise. Never quote it, in a `from` or anywhere else.
- **About the app or the repo's tools:** part F's. It files one only from a note
  whose `mayBeFiled` is `true`.
- **Neither:** nothing comes of it.

## Part A: word sets

3. List the mailbox's `reflection` folder (live items, paged as 2a says)
   and, with Drive, `Study ledger/reflections`, `Read aloud/sets` and each
   dated folder in `Read aloud/archive` (folder ids are in the SOP's table).

   A reflection is answered when a scene home holds carries its base: the
   mailbox's `scene` folder, live or archived (list both as 2a says), names
   `scene-<base>.json` or `scene-<base>-<n>.json`. A stock scene (part D)
   answers no reflection. Drive's scene folders answer too, for the scenes
   home doesn't hold. `Read aloud/sets` holds one folder per scene, named
   `TOPIK <level> · <genre> · <title>`, each with `read-aloud.json` and
   `lens.json`; a retired scene sits whole, with its description, in
   `Read aloud/archive/<date>/`. Listings show each folder's description. A
   folder an earlier run wrote has the description `answers: <base>` (or
   `stock: <base>`, answering no reflection), and one that holds both files
   answers that base, in `Read aloud/sets` or under `Read aloud/archive/`: a
   retired scene stays answered and is never written again. A folder with no
   such description answers nothing: it is a copy (6a), or not the routine's.
   A reflection Drive holds is `<base>.json`, answered as any other.

   A written reflection in the mailbox is `reflection-<id>.json`, holding
   `{"schema":"some-ui.reflection/1","reflection","session","at","text"}`:
   the phone's id for it, the session it is about, when it was written and
   the typed line. Fetch each with
   `GET "$JOBS_MAILBOX_URL/v1/reflection/items/<name>"` and check its bytes'
   SHA-256 against the listing's `sha256` and the body's `schema` and
   `reflection`, as for a transcript. One whose `reflection` is the `id` of
   an entry in a `<base>.json` in `Study ledger/reflections` belongs to that
   file: it was shared there first, so it is answered with that file and
   never again. Without Drive that can't be told, so each is taken as one of
   the others; say so in the summary, since a reflection shared to Drive
   before the phone sent it home may then be answered twice. The others are
   grouped by session and by the day of their
   `at` in `America/Los_Angeles`, and each group is one reflection to
   answer. Its base is `<day>_reflection_<session8>`, where `<session8>` is
   the session's last 8 letters, digits or `-`, as written: every id the phone
   or home makes now starts `session-`, so its first 8 are the same for all of
   those (RB1). The scene's `answers` and mailbox name carry it exactly as a
   Drive file's base does. Earlier runs took the first 8, so a
   scene may carry a group's earlier base, `<day>_reflection_` and the
   session's first 8 (`<day>_reflection_session-` for most): that scene
   answers the group only when no other group of that day still in the
   listing, answered or not, has the same earlier base, and otherwise none of
   them. A group whose session has no letter, digit or `-` can't be named, so
   leave it out of what follows, skip it, and say so in the summary. Don't
   work either base out by eye: save every group the listing's
   reflections make, answered or not, as
   `[{"day":"<day>","session":"<session>"},...]` in a scratch file outside the
   checkout and run, from `packages/ui/topik`,
   `node scripts/base.mjs <absolute path of the file>`. The file takes the
   reflections a Drive file holds too, grouped as the others are, though they
   are still answered with their file: home's index counts every group it
   gathered (paulgsc/server
   `apps/servers/file_host/src/mailbox/index/reflections.rs`, `waiting_groups`),
   and whether an earlier base names one group turns on all of that day's. It
   prints each group with its `base` and its `earlier` base,
   which is `null` when a scene under it answers none. A group is answered by
   a scene that carries its `base`, or its `earlier` base when that isn't
   `null`. If it says the groups don't read, fix what it names and run it
   again; if the command or path was wrong, fix that and run it again; if it
   fails any other way, stop part A, say why in the summary, and go to part B. A group whose newest `at` is under two hours old waits for the
   next run, since more of that session may be on its way; a reflection
   written on the same day after its group was answered is not answered
   again (say so in the summary). Its spoken reflections ("Voice notes",
   above) belong to it when their transcript's `at` falls on the same day,
   less any whose `note` a Drive reflection file holds: those belong to that
   file.
   A session with only spoken ones that day makes no group here: only home's
   index tells which of its notes the owner has set aside, which home hasn't
   heard and which have left the mailbox, so it waits for a run on which the
   index stands (RB2; step 12's `spoken`).
   The routine cannot ask an archived reflection back, so a group whose
   reflections have left the listing waits no more and is not counted.

   **When home's index stands (2b)**, the mailbox's side of this step is its
   `reflections`: each group of reflections, written, spoken or both, that no
   scene home holds answers, newest first, with its `base`, `session`, `day`,
   the names of its written
   reflections in the order they were written, its `notes`, `newestAt` (its
   newest of either kind), and `settled`
   (`false` while its newest is under two hours old: it waits for the next
   run). A group whose `reflections` is `[]` has nothing written and is
   answered from its `notes` alone; it is never one to skip for that (RB2). Don't
   list the `reflection` folder or group the reflections
   yourself: fetch each named one as above. Home has already applied the
   earlier-base rule to the scenes it holds (the one above for a group with
   anything written, its own for the rest), and each group's `base` is
   the session's last 8; don't run `scripts/base.mjs` for these groups. The
   index lists only the groups no scene home holds answers, so the run can't
   count a day's other groups or tell whether an earlier base is shared. A
   group of the index is answered only by a scene folder only Drive holds: one
   whose base in 2b's `lacking` is the group's `base` and that holds both
   files, as above; or, for a group whose `reflections` is `[]`, one that
   holds both files, whose base there ends in the same `_` and last 8 as
   the group's `base` and has no `_reflection_` in it (the base of a file the
   phone shared to Drive, `<day>_<session name>_<last 8>`), and which was
   made (its folder's created time) after the group's `newestAt`: one made
   before can't hold what was said since. One that carries the group's `base` and holds one file
   only is finished as step 4's last paragraph says. A scene in `lacking`
   under an earlier base (`<day>_reflection_` and a session's first 8,
   `<day>_reflection_session-` for most) answers no group of the index,
   whichever session it seems to match, and is never finished for one:
   matched by eye, one old scene could hide a second session's reflection. A
   group such a scene did answer is then answered again, with a second scene
   (RB1's Tolerance). Each of a group's reflections that a Drive
   reflection file holds as an entry (a written one by its `reflection`, a note
   by its `note`) belongs to that file and is answered with it, as above.
   But when every file that holds it is answered, and every scene under any of
   those files' bases was made before the entry's `at` (a folder's created
   time, a mailbox scene's `putAt`), none can hold it: take it as one no file
   holds. Older files of different sessions can share one base,
   and one's scene then seems to answer the other's file. A
   group whose every one is held so is no group to answer apart. One with any
   that no file holds, such as a note said after the session was shared, is
   answered from those alone, under its own `base`, and waits only on those of
   its notes. Answer a group with nothing written before any file its session has
   in Drive (one whose base ends in the same `_` and last 8), whatever the day
   of either: while it isn't answered, for whatever reason, leave that file
   unanswered too, since the file's scene would be newer than the note and home
   would take the group as answered by it. One with nothing to go on, or
   whose every note a file holds (none taken as one no file holds, above),
   holds no file back. And a scene in `lacking` under a shared file's base doesn't
   answer a group when that file can be read and lacks one of its notes.

   Take the unanswered ones, from the mailbox and from Drive together,
   newest first, skipping any that wait on a voice note ("Voice notes"), at
   most three this run. If there are none, go to part B.

4. For each: read the reflection (a Drive file's JSON, or a mailbox group's
   typed lines, if it has any, in the order of their `at`) and what home heard in each of its
   voice notes ("Voice notes" above; one home hasn't heard makes the reflection
   wait). Do part C for it now, before you write anything,
   then choose its context and write the pair, both following the deck prompt
   exactly:

   - context: a `genre` from the deck prompt's table, a K-drama genre unless the
     note asks for everyday life (vary it from the latest scenes home holds),
     and a `premise`, one English sentence that fits what the note mentions
     about studying; every line of both decks belongs in that scene. The
     scenes to vary from are this run's own and, when home's index stands
     (2b), its `recent` (the latest three, newest first, each with its
     `genre`), or otherwise the three newest live items in the mailbox's
     `scene` folder (fetch each; its `title` names its genre);
   - level: the one the learner asked for in the note, else the session's
     level (TOPIK 1-2 -> read-aloud level 1-2, higher -> 3; only a Drive file
     carries one); for a mailbox group, the level in the title of the newest
     scene home holds, else 1. That newest scene is this run's own newest,
     else, when home's index stands (2b), the first of its `recent` with a
     `level`, or otherwise the newest live item in the mailbox's `scene`
     folder;
   - the read-aloud deck: `practice: "read-aloud"`, one pool sized for a
     sitting, as many lines as the deck prompt's table gives the deck's level
     and a few over, no `lens` on any line, `id` kebab-case and unique (e.g. a slug of
     the title plus the reflection's date);
   - the lens deck: `practice: "lens"`, about 8 lines (the deck prompt leaves a
     lens deck's size to the request, and this is the run's), every one with a `lens`
     (misforms from the mistake catalogue, each wrong in its line, with
     `decides`, and a cue and situations where they help), `id` the read-aloud
     deck's plus `-lens`;
   - both: the same `title` (the scene in a few words), `context` and `from`
     (what it answers in the learner's own words, under 200 characters, e.g.
     `your note on Oct 13: "move to level two"`, or `your session on Oct 13`);
     a `role` on each written word and a `tense` on each line where the form
     shows one;
   - do not reuse a word id from
     `packages/some-content/prompts/read-aloud-generator/sets/*.json`, from any
     deck of a scene home holds, or from a scene only Drive holds, unless it
     is the same dictionary form (same `lemma`); do reuse it when it is. When
     home's index stands (2b), those decks are its `words` (each id with its
     `lemma`, from every deck home holds), with Drive the decks of the folders
     in its `lacking` (download those only), the Starter and Level one scenes
     (the repo's `sets/*.json` above) and this run's own decks. Otherwise they
     are every live item in the mailbox's `scene` folder, with Drive every
     deck under `Read aloud/` (scenes and archive alike), the repo's sets and
     this run's own; say in the summary that a scene home has archived was
     read only through its Drive copy, or, without Drive, not at all.

   If an earlier run's scene folder for the reflection (its description
   `answers: <base>`) holds one file only, that run stopped between its two
   uploads after it triaged the reflection: skip part C for it, keep that
   file's deck unchanged as its half of the envelope and write only the
   other, in its context and with its `title` and `from` (read the file for
   them). Its Drive copy finishes that folder (6a). If the kept deck fails
   step 5's check, drop the resume (part C stays skipped): write a fresh pair
   under a new title, put it (6) and give it a new copy folder (6a), as for
   any scene. Leave the half-written folder as it is: home's scene answers
   the reflection from then on.

5. Check each deck the way the phone will. Save the deck as bare JSON to a
   scratch file outside the checkout and run, from `packages/ui/topik`,
   `node scripts/check-deck.mjs <absolute path of the file>`. Its first line
   must be `[]`; anything else lists findings: fix every one and re-check;
   never upload a deck with findings. Its second line must show the practice
   you meant, your context, and the lines the app kept: for a read-aloud deck,
   at least the count the deck prompt's table gives its level and
   `lens lines: 0`; for a lens deck, `lens lines: N of N` with
   N at least 6.

6. Put the scene to the mailbox: that is how it goes home, and a put that
   answers `201` or `200` marks the reflection answered and triaged, so put
   it only after part C for it is done, or has failed with the reason in the
   summary. Its title is `TOPIK <level> · <genre> · <title>`, where `<level>`
   is the decks' highest line level; a scene that finishes an earlier run's
   folder (step 4's last paragraph) takes that folder's name as its title.
   Write one scratch file holding
   `{"schema":"some-ui.routine-scene/1","answers":"<base>","title":"<its title>","decks":[<the read-aloud deck>,<the lens deck>]}`,
   each deck the JSON you checked, unchanged (build it with `node` or `jq`
   from the two deck files, not by hand), then:

   ```sh
   curl -sS --max-time 30 -X PUT -H "Authorization: Bearer $JOBS_MAILBOX_TOKEN" \
     -H "Content-Type: application/json" --data-binary @<file> -w '\n%{http_code}\n' \
     "$JOBS_MAILBOX_URL/v1/scene/items/scene-<base>.json"
   ```

   `201` (added) and `200` (unchanged) are both success. `409` means another
   scene already holds that name (two reflections can share a base): put the
   same file as `scene-<base>-2.json`, then `-3`, up to `-9`, until one
   answers `201` or `200`. `422` names why the file was refused: if the
   reason is in your envelope, fix it and put again; otherwise say so in the
   summary. Anything else: say so in the summary and carry on. A scene that
   isn't home gets no Drive copy (6a), and its reflection stays unanswered,
   so a later run answers it again; part C files nothing twice, since C3
   finds the issues this run filed.

6a. With Drive, once step 6 answered `201` or `200`, copy the scene to Drive
for refreshing away from home: create a folder in `Read aloud/sets` (mimeType
application/vnd.google-apps.folder) named by the scene's title, with no
description, and upload the two decks into it as `read-aloud.json` and
`lens.json`: bare JSON (no code fence), contentMimeType application/json,
disableConversionToGoogleType true. Confirm each result's mimeType is
application/json and its fileSize equals your local file's byte count. A copy
that fails goes in the summary; the scene is home's either way, and no later
run makes the copy. For a scene that finishes an earlier run's folder (step
4's last paragraph), make no new folder: upload only the deck that folder
lacks into it, under its name there, and leave its description as it is.

## Part C: product feedback (done for each reflection inside step 4)

C1. Sort what the reflection says, statement by statement, typed lines and
transcripts alike. About studying (level, pace, what was hard, what to practise
next): it shapes the pair. About the app or the repo's tools (a bug, something
confusing, a control in the wrong place, a missing feature, how a screen should
work): it is product feedback. One statement can be both. File only what the
note clearly asks for; a line too garbled or too tentative to be sure of is not
filed, and goes in the summary instead, paraphrased.

C2. The repo and its issues are public, and the reflection is the owner's
personal data. An issue states the product change in your own words. Never
quote a note or a transcript, and never include study results, answers, levels,
moods, session dates or file names from `Study ledger`. Name the source only as
"a study reflection".

C3. Before filing, search the repo's issues, open and closed (`search_issues`
with the change's key words), for one that already covers it. An open one: file
nothing, and name it in the summary. A closed one the note says is still wrong:
file a new issue that links it.

C4. File one issue per distinct change, in the repo's style (see recent
issues): a plain title saying what is wrong or wanted; a body with what the
owner meets today, what they want instead, which surface it is on (the phone
APK or the desktop web: they are separate surfaces), acceptance criteria as a
checklist, and a last line "Source: a study reflection, triaged by the
scheduled routine." Label it `from-reflection` (if that label is refused, file
without it and say so) and with the area labels the repo uses (`bug`, `story`,
a workspace name), and with `kind:story` or `kind:defect` (the repo's
`CLAUDE.md`, "Two kinds of pull request"). When the change spans several steps
or workspaces, file an `epic` issue for the whole and its steps as sub-issues
of it (`sub_issue_write`). At most four new issues a run: file the clearest,
and list the rest in the summary for the owner.

C5. Start no session yourself and don't comment on the issues you file. Now
and then the owner has a session reconcile the open `from-reflection` issues
and fold them into the Residual Ledger; the label is how it finds them.

C6. If the GitHub tools are not available, or a call is refused, file nothing
more: put each piece of feedback, paraphrased, in the summary so the owner can
file it, and still write the pair.

## Part B: dramas

7. List the mailbox's `prompt` folder (live items, paged as 2a says), the
   mailbox's `drama` folder (live and archived, as 2a says), and, with Drive,
   `Dramas/requests` and `Dramas/played` (folder ids in the SOP). A prompt
   the phone asked for is `drama-<stamp>.prompt.json` in the mailbox, holding `{"schema":"some-ui.drama-prompt/1","prompt","text"}`:
   its stamp (`drama-<stamp>`, which the name carries) and its markdown,
   exactly what a Drive share held as `drama-<stamp>.prompt.md`. The folder
   also holds asks for other routines (`rust-<stamp>.prompt.json`, the Rust
   Rounds routine's): they are not yours, so skip every name that doesn't
   start with `drama-`, and never count or mention them. Fetch each
   with `GET "$JOBS_MAILBOX_URL/v1/prompt/items/<name>"`, and check its
   bytes' SHA-256 against the listing's `sha256` and the body's `schema` and
   `prompt`, as for a transcript. A prompt shared before is
   `drama-<stamp>.prompt.md` in `Dramas/requests`. One stamp found in both
   is one prompt. A prompt is answered when the mailbox's `drama` folder
   lists `drama-<stamp>.json`, live or archived, or, for a drama an earlier
   run left in Drive alone, when that name sits in `Dramas/requests` or
   `Dramas/played`. The routine cannot ask an archived prompt back, so one
   that has left the listing unanswered waits no more and is not counted (say so in the summary). Take the unanswered ones,
   from the mailbox and from Drive together, oldest first, skipping any
   that wait on a voice note, at most two this run. If there are none, go
   to part D.

   **When home's index stands (2b)**, the mailbox's side of this step is its
   `prompts`: each drama prompt no drama home holds answers, oldest first,
   by its `name` here and its stamp (`prompt`), with its `notes` and `voice`.
   Don't list the `prompt` or `drama` folders to join them: fetch each named
   one as above. A prompt is answered when its stamp is in the index's
   `answered.dramas` or, with Drive, Drive holds its drama as above.

8. For each: read the prompt (a mailbox file's `text`, or a Drive file with
   download_file_content; either is plain markdown) and
   read what home heard in each voice note beside it, in the order the prompt
   names them ("Voice notes" above; one home hasn't heard makes the prompt
   wait) before you write anything. Those transcripts stand in for the
   prompt's "listen to them first": the spoken scene is what the learner
   asked for. Then do what the prompt asks: write the drama as one scene tree,
   following the prompt exactly (it carries the tree prompt, the request, and
   the last drama to continue from). If the prompt names a last drama, read
   that drama to keep its cast and their registers: the `tree` of the
   mailbox's `drama` item whose title the prompt names (fetch live ones,
   newest first), or, for one older than the live items, its `.json` in
   `Dramas/requests/` or `Dramas/played/`, with Drive. If neither has it,
   keep to what the prompt says of it.

9. Check each drama the way the phone will. Save the drama as bare JSON to a
   scratch file outside the checkout and run, from `packages/ui/topik`,
   `node scripts/check-drama.mjs <absolute path of the file>`. It must print
   `[]`. Anything else lists findings by path: fix every one and re-check;
   never upload a drama with findings.

10. Put each drama to the mailbox: that is how it goes home. Write a
    scratch file holding
    `{"schema":"some-ui.routine-drama/1","answers":"drama-<stamp>","tree":<the drama you checked, unchanged>}`
    (built with `node` or `jq`, not by hand), and put it as in step 6 to
    `"$JOBS_MAILBOX_URL/v1/drama/items/drama-<stamp>.json"`. `201` and `200`
    are success. `409` means the mailbox already holds a different drama
    under that stamp: say so in the summary and don't retry. `422` and
    anything else as in step 6: a drama that isn't home gets no Drive copy,
    and its prompt waits for a later run.

10a. With Drive, once step 10 answered `201` or `200`, copy the drama to Drive
for refreshing away from home: upload it as `drama-<stamp>.json` into
`Dramas/requests`, next to its prompt if Drive holds it (a prompt from the
mailbox has none there, and the drama goes in alone): bare JSON (no code
fence), contentMimeType application/json, disableConversionToGoogleType true.
Confirm the result's mimeType is application/json and its fileSize equals your
local file's byte count. A copy that fails goes in the summary. Never edit,
rename or move a prompt, a voice note or a drama: home keeps which prompts are
answered.

## Part D: keep three scenes ready

D1. List the mailbox's `opened` folder as 2a says (live items only), then read
the newest file (the highest `seq`) with `GET "$JOBS_MAILBOX_URL/v1/opened/items/<name>"`:
`{"schema":"some-ui.routine-opened/1","opened":["scene/<name>","drama/<name>",...],"at":...}`.
These are the lessons of the last 30 days any of the learner's phones had opened when home filed it.

D2. List the mailbox's `scene` and `drama` folders (live items, paged as 2a
says). A lesson is unopened when it was put in the last 30 days (its `putAt`)
and `<folder>/<name>` is not in the newest `opened` list. If no `opened` file
exists yet, count as unopened only the lessons put in the last 7 days. This
run's own puts are listed too, and count.

**When home's index stands (2b)**, D1 and D2 are its `unopened`: `count`
lessons put in the last 30 days that the newest `opened` list doesn't name (in
the last 7 days while there is none), `lessons` naming each as
`<folder>/<name>`, and `opened` the list it went by. Add this run's own puts
(steps 6 and 10), which it doesn't count yet, and list none of the
`opened`, `scene` and `drama` folders for it.

D3. Count only the unopened scenes (`scene/<name>`): a drama left unplayed
doesn't hold back the scenes the owner does read (ENG3, #2536). If fewer than
3 scenes are unopened, write 3 minus that many stock scenes, at most 3 this
run. Name the unopened dramas in this run's summary (step 13). A stock scene is a word set pair written, checked, put and copied
exactly as in steps 4 to 6a, with these differences:

- it answers no reflection: there is no voice note and no part C; its
  base is `<today>_stock_<n>` (today as YYYY-MM-DD, America/Los_Angeles; n = 1,
  2 or 3, the first not already used by a name in the mailbox's `scene`
  folder, live or archived, or, when home's index stands (2b), a base in its
  `answered.scenes`);
- its title is formed as any scene's (step 6), and so is its Drive copy (6a);
- context: a genre not used by the last three scenes home holds (as step 4
  finds them) and this run's own, newest first, and a premise of your own
  that a learner at that level would enjoy;
- level: the level in the title of the newest scene home holds (as step 4
  finds it), else 1;
- `from`: `kept ready on <Mon D>`;
- in step 6's envelope, `answers` is `<base>`, and the name is `scene-<base>.json`.

## Part E: what the owner said in Studio, filed as pending issues

Home keeps what the owner says in Studio about something to be done (the take
and its transcript) and never files an issue itself; this run files each one as
a **pending** issue, which waits until the owner starts a session for it
(paulgsc/some-ui#2670, decisions 6 and 11; #2746). Today that is an answer to an
ask, said on the ask's page, a note left on an episode, with the categories the
owner picked and maybe a spoken note (#2745), and a Studio take the owner moved
to **ready for pickup** on the conveyor (CONVEYOR3, #2875). Only a take marked
ready is filed: recording one, or leaving it cooking, files nothing. Which these
are, where a note goes, and which were filed already, is
`@some-ui/video-render`'s `pending.ts`, never this run's reading. Known limit
(#2973): a take moved on from ready for pickup before this run is still filed,
because home doesn't take a pickup back and this run can't see where a take is
now; home then leaves the take where the owner put it, and the issue waits for
the owner to close.

E1. If the mailbox is usable (2a) and the GitHub tools are, list the
`transcript` folder's live items as 2a says, whether or not home's index
stands (2b): the index names only reflections' and prompts' notes. For each
note, take only its newest transcript, `transcript-<note>-<n>.json` with the
highest `<n>`, compared as a number. Fetch each one no reflection or drama
prompt claims by id, once per run, as "Each transcript you use" says, and save
their bodies as one JSON list in a scratch file outside the checkout (the
transcripts file). Then list the issues already filed with the label `from-studio`, open and closed,
whether or not they still carry `pending`, in `paulgsc/some-ui` and
`paulgsc/server` (`list_issues`, every page), and save them, with their
bodies, as one JSON list in a second scratch file (the filed file). Save each
issue as `{"repo":"paulgsc/<the repository you listed>","number":<n>,"body":<its body>}`:
the list doesn't say which repository an issue is in, and a take ready for pickup that an issue already
carries is answered with that issue. Last,
list the `feedback` folder's live items the same way, fetch each
`feedback-<note>.json` once, and save their bodies as one JSON list in a
third (the feedback file); if that listing is refused, save `[]` and say in
the summary that the notes on episodes wait for the next run. Some notes were
heard, but their words left the mailbox after 30 days: `take` names one with no
live transcript and an archived one. Only when `paulgsc/some-ui`'s list of
filed issues was read in full, and only for a note with a place no issue there
carries (`render pending` would give it an item), ask that transcript back by
its name, as "Archived" under "Voice notes" says, leave the note out of the
feedback file, and say in the summary that it waits for the next run: it would
otherwise be filed as one home couldn't hear. Never ask one back for a note
already filed everywhere it goes: a note stays in the mailbox longer than its
words do (90 days, paulgsc/server#1713), and they needn't come back. Then list the
`pickup` folder's live items, fetch each `pickup-<note>-<seq>.json` once, and
save their bodies as one JSON list in a fourth (the pickups file); and list the
`picked` folder's live items and save just their names as one JSON list in a
fifth (the picked file). If either listing is refused, save `[]` for both and
say in the summary that the takes ready for pickup wait for the next run. When either repository's list of filed issues was refused, save `[]` for the pickups and picked files too, so no take is filed or answered this run: a take is filed once across both repositories, and a list that is missing could file it twice. If a repository's list is refused, file nothing in that
repository this run and say so in the summary: a take whose issue the list
didn't show would be filed twice. An ask's take whose transcript, or a note whose
file, home archived before any run filed it (after 30 days, and 90) is not
asked back and is never filed; a daily run reaches every one well before then.

E2. From the repo root, run

```sh
pnpm --filter @some-ui/video-render render pending <transcripts file> <filed file> <feedback file> <pickups file> <picked file>
```

It prints `items`, what is left to file, oldest first; `passed`, each
transcript, note (`in: "feedback"`) or take ready for pickup (`in: "pickup"`)
that didn't read, by its place in its
list, and why; and `waiting`, the notes held back because home hasn't heard
their spoken note yet (each waits two days at most, then is filed saying so);
`unheard`, the answers to an ask home heard nothing in, by note, which are
never filed as answers (the recording is under Takes, "Needs your attention");
`answers`, the answers to put back for takes ready for pickup that an issue
already carries (E5); and `unanswered`, such takes whose issue the filed list
didn't say where to find, which wait for the next run. Each item names its `kind`, the `repo` it concerns, its `note`
id and when it was said or written (`at`), what home `heard` (`null` for a
note with nothing said), the `labels` to file it with, and the `line` its
issue ends with. An `ask` item names the issue it is `about`. A `feedback`
item is one place a note goes, `goes`: `nextFill`, `template` or `defect`,
with the note's `feed`, `episode`, its moment `atMs`, the `categories`
that send it there, its spoken note's `take` (or `null`), and `filed`, the
places this note already has an issue for; a note that goes to two places is
two items. A `pickup` item is a take the owner moved to ready for pickup: its
`seq` (that move's number), the `ref` it belongs to (`<project>:<shot>:<take>`),
the owner's `takeLabels`, and `picked`, the name its answer goes under. Never file
an item the script didn't print, and never change its `line`: that line is
how the next run knows it was filed.

E3. File one issue per item in the item's `repo`, at most four this run (a cap
of its own, beside C4's), the oldest first; the rest wait for the next run,
and the summary says how many. Each take is an answer of its own: when an
earlier pending issue (in E1's list, or filed this run) answers the same ask,
the new one links it and says which answer is newer, and closes neither.
What the issue says depends on its `kind`:

- **`ask`, an answer to an ask.** The phone no longer records one (asks
  moved to the desktop web, C1097), so this is a take recorded before then,
  still filed. Read the ask first (issue `about` in `repo`:
  its ` ```json ask ` block, as `docs/asks.md` describes it). Title:
  `Answer to #<about>: <the option chosen, or what was asked for instead, in a few words>`.
  Body: which option the owner chose, by its `says`, and what that unblocks
  (its `unblocks`); or that they chose none, and what they want instead. Then
  `Answers #<about>.`
- **`feedback`, a note left on an episode.** Title:
  `Feedback on <the feed: "the call" or "Playoff Delta"> <episode> at <m:ss of atMs>: <the categories, in a few words>`.
  Body: the episode and the moment, the categories as the owner picked them,
  and where the note goes, by `goes`:

  - `nextFill`: what the feed's next fill should do differently, for the
    session that next changes its guidance (`packages/video-render/CALL-ROUTINE.md`
    for the call; Playoff Delta's legacy narration is retired, so a note on
    one of its episodes goes to epic #3598);
  - `template`: how the feed's template should look or sound different
    (`packages/video-render/src/templates/`);
  - `defect`: the slide drawn wrong at that moment, which the template
    promised to draw right.

  With a spoken note (`heard` not `null`), say what it adds in your own
  words; with a `take` and no `heard`, say that a spoken note was left that
  home couldn't hear, so the owner's session listens to that take on home.
  Each item is its own issue. When the same note goes to another place whose
  issue is filed already (`filed`, found in E1's list by its line, or filed
  earlier this run), the new issue links that one; the earlier one is left as
  it is (C5, E4).

- **`pickup`, a take ready for pickup.** Title: what the owner wants done, in
  a few words of your own. Body: what they said should happen, in your own
  words; the shot it belongs to (`ref`); and their labels (`takeLabels`), as
  context, said as words in the body and never added as GitHub labels. A take
  with no labels says nothing of them.

Every issue, of any kind:

- states the change in your own words, C2's rule (decision 11): never quote
  the transcript, and name the source only as "said in Studio";
- says plainly when what home heard is unclear or matches no option, and
  what is unclear, rather than guessing which was meant: the owner's session
  reads the take on home before acting;
- is labelled with the item's `labels` and its kind, from the repo's
  `CLAUDE.md`, "Two kinds of pull request": `kind:defect` for a `feedback`
  item whose `goes` is `defect` (a promise of the template broke), and
  `kind:story` for every other (an answer or a note moves a story). `from-studio`
  is how E1 finds it again, so if it is refused, file nothing more in that
  repository this run, and name the issue just filed in the summary so the
  owner can label it, or the next run files its take again; any other label refused,
  file without it and say so;
- ends with a blank line and the item's `line`, exactly.

E4. As C5 and C6, and don't comment on, label, close or edit the ask or any
other issue: the pending issue waits for the owner, and the ask stays open
until a session acts on it. If a call is refused, put each item left in the
summary in your own words: an `ask` by its repo, `about` and `note`, a
`feedback` item by its `note` and `goes`, a `pickup` item by its `note` and
`seq`.

E5. For each `pickup` item filed this run, put its answer in the mailbox's
`picked` folder under the item's `picked` name, with a `PUT` as step 6 shows
(`/v1/picked/items/<name>`, the body built with `node` or `jq`, not by hand):
the body
`{"schema":"some-ui.take-picked/1","note":<note>,"seq":<seq>,"issue":"paulgsc/some-ui#<n>"}`,
`<n>` the issue just filed. Then put each of `answers` as it is, under its
`name`, with its `body`. Home records the take as picked up with that issue,
and the conveyor page shows where it went. `201` (added) and `200` (already
there) are both success. Unlike step 6, never put an answer under another
name: `409` means an answer is already held under that name, so say it in the
summary by its name and leave it. A put refused with `422` names why: say it
in the summary with the reason. A put that fails for any other reason (no
answer, `503`) goes in the summary too; the next run finds the take filed by
its line and answers it again.

## Part F: what the owner said with Speak, filed as pending issues

What this part files is public the moment it is filed, and nobody reads it first
(C3208). The notes are private and say more than an app's wishes. So these come
before everything else in this file:

- **Nothing the owner said is quoted,** not a phrase and not one telling word. An
  issue says the change in this run's own plain words.
- **Nothing of their life is in it:** their health, money, mood, studies, work, applications
  or plans, a sum, a date, a place, or any person or company, by any short or other name.
- **A wish that can't be said without one of those isn't filed.** It stays on home, where
  the owner has the recording and its words under Takes (F5 tells them).
- **Only a note the owner marked "About the app" is ever filed** (`mayBeFiled`): that tap is
  their own word that it is for this.
- **When in doubt, file nothing.**

F1. Skip this part when the folder couldn't be read, and skip to F5 when `take` and `drop`
are both empty. List the filed issues as E1 does, if part E didn't. If either repository's
list was refused, file nothing, close nothing, sign only `left`, and say so. When `take`
has a note whose `mayBeFiled` is `true`, make a transcripts file as E1 does of the
body of each such note, its newest copy as fetched, and of no other, and run E2's
command with it and the filed file alone: `render pending <that file> <filed file>`.
Each item it prints is a note no issue carries yet (`kind` `said`). Never file from any
other note, however plainly it asks.

F2. File an item only when the note clearly asks for something of the app or the
repo's tools: a thing that is broken, in the way or missing. A thought, a mood, a
half sentence, something garbled, or a wish you have to guess at is not one. This wins over E3, which files what is unclear.

F3. Write each by C2 and C3 and by E3's closing list, one issue per item, with these
differences: when an open issue covers it already, file nothing; the source is "a note said on
the phone", with the screen in plain words when it matters, never the `ref`; and the labels are the item's
two and `kind:defect` for something broken, else `kind:story`. At most four this
run, a cap of its own, the oldest first. Save the draft as `{"title","body"}`, without the item's `line`, and
check it against the note and home's Jobs index (the newest `index-jobs-…` in
the mailbox's `index` folder, of whatever day):

```sh
pnpm --silent --filter @some-ui/job-desk draft <draft file> <scratch>/spoken.json <note id> <Jobs index file>
```

It must print `[]`. Anything else says where in the draft the trouble is: write
that again. After a third refusal, file nothing for the note. The check is the last
guard and misses a good deal (a name the record doesn't hold, a thing said in other words), so a
draft that passes still has to meet the rules above. A passing draft is filed with a blank line and
the item's `line` added, exactly.

F4. When the owner marked a note "About the app" and then took that back (each of `drop`, and each of `take`
whose `about` is `this`), and an issue in the filed list is open and ends with its
line (`Kept on home as the take`, then its `note`), close that issue as not planned and write
nothing on it. This is the one exception to E4.

F5. Say what was read, each note only once all that came of it is kept:

- a marked note with a wish: its issue is filed or was found open;
- an unmarked note with a wish: now, unless it is about studying too;
- a note whose wish F2, F3's check or the rules above kept from being filed: now, whatever else
  is in it, so no later run tries to file it again;
- a note about studying: a pair or stock scene that took it in was put (`201` or
  `200`). One whose wish was filed too needs both;
- a note F4 had an issue to close for: it is closed;
- every other note of `take` and `drop`, and all of `left`: now.

Left for the next run, and not signed: a note past F3's four, one whose issue a refused
call kept from being filed or closed, a marked one with a wish when there is no Jobs index to check
against, and one about studying when this run wrote no pair. One that
waits for a pair alone, 20 days after its `at`, is signed all the same: say in the summary that no scene came to use it.

For each of a note's `sign`, in the order printed, and each of `left`:

```sh
curl -sS --max-time 30 -X PUT -H "Authorization: Bearer $JOBS_MAILBOX_TOKEN" \
  -w '\n%{http_code}\n' \
  "$JOBS_MAILBOX_URL/v1/spoken/read/<name>?by=reflections&seq=<seq>"
```

`201`, `200` and `410` are each fine. Anything else goes in the summary, and the
next run reads the note again.

Two sentences go in the run record's `problems` (step 12), word for word, each once
however many notes it is for, after any other but "Home hadn't caught up". The phone shows them. The run
isn't `partly` for either, nor for a note left for the next run.

- For a marked note that F2, the rules or the check kept from being filed: "Something you marked About the app wasn't
  filed: it wasn't clear enough, or it couldn't be put without your own words. Your note is in Takes."
- For an unmarked note signed this run that clearly asks for something of the app, by F2: "Something you said sounds
  like a wish for the app. To have it filed, go to the page you said it on, open your note
  there and tap About the app." Marked later, the note comes back as a new version, and the next
  run reads that.

## The run record

11. With Drive: never edit, move, rename or trash anything in `Study ledger/`,
    `Archive/`, `Dramas/` or `Read aloud/archive/`, nor the Starter or Level
    one scenes in `Read aloud/sets`, nor any scene folder you did not create
    this run, except the deck 6a uploads into an earlier run's half-written
    folder. Triage `Inbox/` per the SOP if it holds anything.

12. Record this run in the mailbox. Skip only if 2a skipped the mailbox;
    otherwise this step runs even when the run stops early. Take the start time
    you kept before step 1, and write one scratch file with `node` or `jq`,
    not by hand:

```json
{
  "schema": "some-ui.routine-run/1",
  "routine": "reflections",
  "startedAt": "<the start time you kept before step 1>",
  "finishedAt": "<now, ISO-8601 UTC>",
  "outcome": "done | partly | stopped",
  "found": {
    "reflections": "<unanswered reflections found in step 3>",
    "prompts": "<unanswered drama prompts found in step 7, mailbox and Drive>"
  },
  "added": [
    {
      "folder": "scene",
      "name": "scene-<base>.json",
      "title": "<scene folder name>"
    },
    {
      "folder": "drama",
      "name": "drama-<stamp>.json",
      "title": "<the drama's title>"
    }
  ],
  "problems": ["<one plain sentence per thing you could not do>"],
  "voice": { "waiting": 0, "missed": 0, "unread": false },
  "spoken": { "answered": 0, "left": 0 },
  "answeredInDrive": { "asOf": "<the index's asOf>", "bases": ["<base>"] },
  "nextBy": "<tomorrow 10:00 America/Los_Angeles, as ISO-8601 UTC>"
}
```

- `found`: every unanswered one you found, including any beyond this run's
  limit, each a number.
- `added`: only files whose mailbox put answered `201` this run (6, 10, D3),
  each under the exact name it went under. `[]` when you added nothing.
- `outcome`: `done` when you answered everything you found and stocked what D3
  asked for (finding nothing counts as done); `partly` when something was left
  for a later run, skipped or failed; `stopped` when the run ended early. A
  run without Drive is not `partly` for that alone: what it leaves undone
  ("What still needs Drive") goes in the summary.
- `problems`: written for the owner, in their terms: what was not done, and
  why, such as "One drama couldn't be made playable, so that prompt waits for
  the next run." The phone shows the first one, so put the one that matters
  most first. Never quote a note, and never name a status code, a token, a
  URL, a file id or a tool. `[]` when there were none. What became of the
  voice notes goes in `voice`, never here: the phone says each of those
  states in its own words and with its own mark.
- `voice`: what became of the voice notes in what you found ("Voice notes"):
  `waiting`, how many reflections and drama requests wait for home to hear
  one; `missed`, how many you answered without one home never heard (not one it
  answered with an empty `text`); and
  `unread`, whether the transcript listing couldn't be read. Write it on
  every run, zeros and `false` included, so a run that says nothing of them
  is never mistaken for one that didn't look. A note home answered with an
  empty `text` is in none of the three, so zeros don't say all was heard.
- `spoken`: of the groups home's index lists that you count in `found`, those
  whose `reflections` is `[]` (RB2; a file in Drive isn't one, whatever it
  holds):
  `answered`, how many you put a scene for this run; `left`, how many you
  didn't, for whatever reason: the limit, a note not heard yet, an ask for its
  words, a failure. Write it on every run, zeros included, so one that passes
  them over again shows. Leave `spoken` out only when home's index didn't
  stand, since you couldn't tell then, and put last in `problems` "Home hadn't
  caught up, so any session you only spoke about waits for the next run." The
  run isn't `partly` for that alone; with nothing added, the phone says the
  first of `problems` beside the mark, so that sentence when it is the only one.
- `answeredInDrive`: the groups home's index lists that Drive already
  answered, which home can't see and would list for good (#4415). `asOf` is the
  `asOf` of the index the run read, copied exactly; `bases` holds the `base`,
  copied exactly, of each group you left out of `found` because Drive
  reflection files hold every one of its written reflections and notes as an
  entry (step 3), when each of those files is answered, and each of those
  entries has a scene, under the base of a file that holds it, made after its
  `at`. Home then stops listing
  the group until something of it arrives after that `asOf`. Never name one:
  - because a scene folder carries its base, or its session's, alone: a note
    heard late would never get its answer;
  - with any reflection or note no file holds, or that step 3 takes as one no
    file holds: answer that group;
  - whose file isn't answered yet, whether this run left it or it waits on a
    voice note. One this run answered in full counts as answered.

  Leave the key out when there is none to name, and when home's index didn't
  stand or this session had no Drive.

- `nextBy`: compute it with `node` (`Intl` knows daylight saving), not by hand.

Put it as
`"$JOBS_MAILBOX_URL/v1/run/items/run-reflections-<startedAt as YYYYMMDDTHHMMSSZ>.json"`
with step 6's curl. `201` and `200` are success; anything else goes in the summary
and is not retried.

## Summary

13. End with a short summary: which reflections you answered (saying which had
    nothing written), and for each its
    scene's title, genre, premise, level and `from`, with the checker's
    second line for each deck; the issues you filed (number, title), the
    existing ones you matched, any feedback you did not file and why; which
    drama prompts you answered, each drama's title, level and what it
    continues; each mailbox put (name and status code), and if the mailbox was
    skipped, why; part D's count of unopened scenes, the unopened dramas,
    and each stock scene written (title, genre, premise, level); the run
    record's put and its
    status code; part E's pending issues filed (repo, number, title, the item's
    `note`, a `feedback` item's `goes`, and a `pickup` item's `seq` and whether
    its answer was put), each of `answers` put (its name and issue), the items
    left for the next run, the `unanswered`
    takes,
    the notes `waiting` for their spoken note to be heard, the `unheard`
    answers to an ask, and each `passed`
    transcript, note or take, never what home heard in a Studio take; of what the
    owner said with Speak, the issues filed (number, title), those closed, and
    how many notes were read, left, not filed by the rules and not filed by the check,
    never what one said, in any words (this wins over C1, C4 and C6); for each other voice note, its
    transcript's name and `text`, that home couldn't hear it (an empty
    `text`), or that home hasn't heard it; each base named in
    `answeredInDrive`; Drive (whether this session had it, each copy made
    or failed, each reflection, prompt or scene read from it because only
    Drive holds it, or, without it, what that left undone); and anything you
    skipped and why. If nothing was new anywhere, say so in
    one line.

## What review holds

**RB1: a reflection group's base tells its sessions apart.**

The rule is a test's: `src/lib/topik/reflection-base/index.test.ts`, "RB1",
holds `baseOf`, `earlierBaseOf` and `groupBases` (the session id's last 8
letters, digits or `-`; an earlier-base scene answers a group only when no
other group of that day still in the listing, answered or not, has the same
earlier base) over each id form, and
`apps/www/src/lib/tenant/__tests__/session-id.test.ts`, "RB1", holds that the
last 8 of every id `newSessionId` makes are random. What follows is the one
part no test can see.

- _Claim:_ step 3 has the run take every group's base from
  `scripts/base.mjs`, or, when home's index stands, from the index's
  `reflections` with only a scene carrying a group's `base` (none under an
  earlier base) in 2b's `lacking` answering it, or, for a group with nothing
  written, one under a Drive file's base for its session, and `scripts/base.mjs` prints
  `groupBases(readGroups(<the file>))` of the module it loads,
  `src/lib/topik/reflection-base/index.ts`, or says that the groups don't
  read.
- _Falsified by_ a hunk in this file's step 3 that has the run work out a base
  any other way, or that drops or changes the earlier-base clause; a hunk in
  step 3's "When home's index stands (2b)" passage that has a scene in
  `lacking` answer an index group under any base but the group's `base` (or,
  for one whose `reflections` is `[]`, a base with no `_reflection_` that ends
  in the same last 8), or
  that drops or changes the sentence saying an earlier-base scene there
  answers none; a hunk that changes which bases `lacking` holds (`baseOf` or
  `reflectionsIndexStands` in `src/lib/topik/home-index/index.ts`, or
  `scripts/stands.mjs`) or 2b's definition of `lacking` without that passage
  following it; a hunk in `scripts/base.mjs` that prints anything else or
  loads another module; or a hunk that deletes, renames or moves
  `scripts/base.mjs` without step 3 following it.
- _Scope:_ this file's step 3 and 2b's definition of `lacking`,
  `scripts/base.mjs`, `scripts/stands.mjs` and
  `src/lib/topik/home-index/index.ts`. Outside it: the index's `base` (the
  session's last 8) and its groups are paulgsc/server's `base_of` and
  `waiting_groups` (`apps/servers/file_host/src/mailbox/index/reflections.rs`),
  a dependency no hunk here can show.
- _Why not enforced:_ the run follows this file by hand, so whether it calls
  the script is something only a reader of this file can check.
- _Tolerance:_ a group that arrives late for a day whose other groups have all
  left the listing, when one of them was answered under the earlier base, is
  taken as answered by that scene. Earlier-base scenes are written only by runs
  from HF3 (#2396, 2026-10-31) until RB1 reached main, and a reflection leaves
  the listing only once home archives it, at least 30 days on, so such a
  written group
  would have to arrive more than a month late. One with nothing written is
  matched to them by home alone, and only one from that span could be hidden. And when home's index stands, a
  group an earlier-base scene only Drive holds answers is answered again, with
  a second scene: such a scene is one an earlier run wrote in that span whose
  mailbox put failed, and its reflections must still be in the listing.

**RB2: a session reflected on in either way is a reflection to answer.**

Until #4415 a session with nothing written made no group, here or in home's
index, so what the owner only said was never answered and no record said so.
Which groups the index lists is held by the tests of paulgsc/server's
`mailbox::index::reflections`. What follows is the part no test can see.

- _Claim:_ when home's index stands, step 3 has the run take every group it
  lists, whether its reflections are written, spoken or both, as one to answer,
  unless a scene folder only Drive holds answers it or Drive reflection files
  hold all of it, as step 3 says (when they hold part, from the rest; a
  reflection later than every scene of the files that hold it, all answered,
  is one no file holds); "Voice notes" has it answer one from its writing, if any, and
  every note home did hear; and step 12 has it say in `spoken` how many of
  the listed ones with nothing written it answered and left, but for one it
  read and found to be nothing to go on, and, with Drive, name in `answeredInDrive` the
  groups, and only those, that answered Drive reflection files hold all of. When the index doesn't stand, the run
  answers no session of the mailbox's with nothing written, leaves `spoken`
  out, and says in `problems` that any such session waits.
- _Family:_ what the group holds (written, spoken, both) × whether home's index
  stands × what home heard in each note (words, nothing, not heard yet, words
  archived) × what already answers it (a scene home holds, a Drive scene under
  its `base` or a shared file's, a Drive reflection file that holds all of it
  or part, one whose every scene was made before the entry,
  nothing).
- _Falsified by_ a hunk in this file that adds, drops or changes a reason for
  the run to skip, leave out or not count a group the index lists, or what
  answers one, without this claim following it; one that has it answer a group
  from its written side alone while home heard one of its notes; one that drops
  or changes `spoken` in step 12, when it may be left out or what `problems`
  says then; one that changes which groups step 12 names in
  `answeredInDrive`, or has its `asOf` be anything but the index's own; or one
  that has a run on which the index doesn't stand answer a
  session of the mailbox's with nothing written.
- _Scope:_ this file's "Voice notes" and steps 3, 4 and 12. Outside it: which
  groups the index lists, and what of home's answers them, is paulgsc/server's
  `waiting_groups`, which no hunk here can show.
- _Why not enforced:_ the run follows this file by hand, and only a reader can
  say what its steps have it leave out.
- _Tolerance:_ a session with nothing written waits for as long as home's
  index doesn't stand. A note said after its group was answered isn't answered,
  as a written one isn't. Nor is one said after its session was shared to
  Drive and before a scene answered the shared file, when that scene was
  written before this rule or by a run that couldn't see the note: that scene
  is the newer, so home takes the group as answered though it never held the
  note.
  A note home first hears after its session's Drive file was answered without it
  has its group listed again, and the next run may name it as answered.
  A file whose base another session's file shares, and a scene made for that
  one after both were said, still seems answered, and the run names its group
  so: when a scene was made is all the run goes by. A file whose entries
  home's index doesn't list goes by its base alone.
  A home whose index still lists only groups with
  something written gives a run no other, and its `spoken` then says zeros.
