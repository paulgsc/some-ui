# @some-ui/interview-week

The interview week (#2931): a week of mock interview and teleprompter reads by
voice on the phone, then an essay on how I communicated. The essay counts
faults and charts them over the weeks; nothing here grades.

## What it holds

`src/lib/week` (#2935, #3175): the week's format, `some-ui.interview-week/2`, and
`readWeek`, the one door a week comes in by. A week sets an invented company
and role, 4 to 6 questions from a closed list of families
(`FAMILIES`: about yourself, a time you…, why this role, strengths and
weaknesses, a decision), and 2 to 4 teleprompter cards, each presenting an
epic, a doc or a declared invariant of this repo. Ids follow IW1's refs: a
week is `YYYY-wNN`, a question or card a kebab slug of at most 64
characters, and no question is named `read`. The second version,
`some-ui.interview-week/2` (IW8, #3175), gives every question its `ready`
answer, the first rung of its ladder: a good answer in parts with a note on
why each works, another good answer, a poor one with notes, and cue words,
every claim citing the owner's body of work (`WorkSource`). A first-version
week still reads, with no ready answers. `questionOfDay` is today's question:
one a day, in the week's order from Monday, with nothing carried over.

**A real step's session** (`some-ui.interview-week/3`, #3844, C2120): the
same format with an `occasion`, written ahead of a phone screen, an
interview or an assessment a job asked of me, for the real company and role
from the step's deck. It is named `step-<outcomeId>`, is due at the end of
the step's day, and asks the plan its kind of step asks (`lib/monday/step.ts`,
C2121), with three families only a step asks (`logistics`, `the-role`,
`approach`). `@some-ui/job-desk`'s `rehearsalsOwed` decides which steps are
owed one. A step's session has no essay.

`src/lib/quickfire` (#4470, epic #4469): Quickfire's cards, short facts of a
language or a framework, each a question with choices. The owner picks one and
may say why aloud; the phone never says whether a fact's pick was right, and the
week's essay does. The routine writes a card whole, and `offer` (`key.ts`) splits it:

- **The set** (`set.ts`, `some-ui.quickfire-set/1`), which the phone gets: one
  per week and topic, named `2027-w02-typescript`. A card is `knowledge`
  (Rust, TypeScript, React, Next.js) or `decision` (a recorded call, #3181).
  Its cards are numbered and its choices shuffled, and the schema refuses
  anything of the key. A spoken reason's ref is `<set>:<card>`.
- **The key** (`key.ts`, `some-ui.quickfire-key/1`), which only the routine
  reads while its week runs, and home archives
  after, once #4472 lands (C3031): the right choice, why each is right or wrong, the concept and the
  proof. A proof is a run of the subject's own tools or its official docs'
  page and version (`PROOFS`); a decision's is its recorded call at a commit. The package exports nothing of it
  (`__tests__/apart.test.ts`, C3027).
- **The routine** (`routine.ts`, `finish.ts`, `scripts/quickfire.ts`, #4474),
  run as `QUICKFIRE-ROUTINE.md` says. Each week it writes a set for each
  subject: at most three facts to ask again, chosen from the decay record
  (`@some-ui/video-render/decay`) of what was picked, and the rest new
  (C3033). QP1: `finish` runs each program itself (`@some-ui/program-proof`)
  and finds each quote on its page, and refuses a card whose proof doesn't
  hold (C3034). QP2: a proof that can't be made costs its own set and no other. Its essay half writes the closed week's essay (`essay.ts`).
- **Readings** (`../reading`, `scripts/reading.ts`, #4697): what the routine
  makes of a reflection said after a set, with the reading asked for in it
  (`page.ts`, `some-ui.reading/1`), which home's web page draws. `owed.ts`
  chooses what is owed an answer and `finish.ts` proves it, as a card is.

A card's level says how commonly its fact is met: `everyday`, `sometimes` or
`seldom` (C3026). `sample.json` holds eight proved cards, two a subject, keys
and all; it is public, so the routine must not offer them.

`essay.ts`, with `owed.ts` and `words.ts` (#4473, C3045), turns a closed week into its essay, a cards essay
(`@some-ui/video-render`'s `cards-essay.ts`) with a chapter for each language
(C3046). For each card: the question, the owner's own reason, then the answer, why,
and why not each other choice (C3047). `essayOwed` gives the routine what a week is
owed, or why it has to wait: a set is still open, or a take isn't heard yet. A week in
which nothing was picked or said is owed none (C3072). The
model writes only what is said (`sample-words.json`), and `quickfireEssay` checks it
and gives the file to put. It teaches at most `TAUGHT_MOST` cards: one of each
language, then the ones picked wrong, the ones with a reason to play, the ones with no pick,
then the ones picked right (C3049); the others are named in the video's description
and listed as `untaught`. A newer take home couldn't make out is said beside the
one it plays. Each card's newest take that couldn't be made out, with none heard after it,
is listed as `unheard` for the routine to report, an untaught card's too. When the owner's takes run long, the longest is left out
whole, and the essay says so (C3048). The sample's essay is
`@some-ui/video-render`'s showcase `sample/videos/quickfire`.

`src/lib/monday` and `scripts/monday.ts` (#2935): the Monday routine that
writes each week, run as `ROUTINE.md` says. Code chooses every question's
family and variant, each decision question's recorded call, and each card's
source and situation, each rotated least recently asked first; the model
writes only the words, and `finish` checks their lengths, the schema, that
no real employer is named (C277–C280), and that every source a ready answer
cites is in the body of work at the checkout's commit (`next.sources`).

`src/lib/faults` (#2934): the faults of one take, from the words home heard
(`some-ui.voice-transcript/1`'s `words`, each with its timing and `p`).

- **An answer** (`measureAnswer`), against the question's target length:
  fillers and fillers a minute, pauses between words and the longest, the
  silence before the first word and after the last, mumbled words, words a
  minute, and spoken time against the target.
- **A teleprompter read** (`measureRead`), against the card's script: words
  skipped, substituted, repeated and inserted by a word-level alignment,
  pauses at the script's breaks against pauses inside a phrase, pace and its
  variation across phrases, and the lead-in from the cue to the first word.
- **The judged half** (`JudgedAnswerSchema`): STAR, hedges, and a decision
  question's parts.

The thresholds are in `thresholds.ts` (C263–C266); the filler list is
`fillers.json` (C265), which home's transcriber copies (#2933).

## Limits

- Words are compared as written: a script's "2" and a heard "two" are a
  substitution. `@some-ui/video-render`'s `tokenized` folds spoken numbers,
  but also drops a plural "s" and joins hyphenated words, so it is not used.
- The alignment takes the fewest changes, so a word said twice in place of the
  next one ("a a c" for "a b c") is one substitution, not a repeat and a skip.
- A full stop inside an abbreviation ("e.g.") is a break of the script.
- A hyphenated word counts as one word per part ("state-of-the-art" is four),
  each with the whole word's timing.
- Pitch and loudness need the audio, so they are home's (#2942), not here.

## What reaches it

The interview week's essay (#2937, IW6) will call these measures; until it
lands, nothing does. The week's routine runs from this workspace's own
`monday` script, which no deployable imports, so `report:vestiges` may still
list the workspace as unreached until the phone plays a week (IW5).
