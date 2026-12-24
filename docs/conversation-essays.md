# Editing a conversation essay

How the agent shapes a conversation essay: which of the owner's words to keep, how the turns
between them are written, and what is on screen while each one plays. The record and its steps
are `packages/video-render/src/conversation.ts`. This doc is the editorial half that the record
leaves to the agent (the owner, C1536: "the editorial task of how the part the AI speaks, how
it segues to my part where I speak, that is not on my end. That remains an editorial task by
the AI").

It is one essay's working method, written down after the owner green-lit it: "Why is the app
5.4 MB?" v2 (#3827, 2026-12-10). The owner on that cut: "it reflects my mental model, and it
reflects my evaluation of what I wanted as a digestible video essay." One green light, and the
owner's review of the Clock essay's first cut (2026-12-12, "Structure"), are the evidence
so far. Change any rule here when a later review shows it wrong, and say so in
the PR.

**When in doubt, see `podcast/reference/current.json` on Drive** (schema `podcast.reference/1`):
it names the essay the owner most recently green-lit as the reference, with its transcript,
cut list and frame sheet, which are quicker to read than the video. Today that is v2, whose
inputs sit beside its video in `podcast/apk-size/`: `script.py` (the script, with every helper
below; Drive id `1RKtUW7zD-mweIFv0kDqtsdv66Cj328Tj`), `facts.json`
(`1VABJf-KFZrEvmrbZvFk-CvRQWMlGaim8`) and `episode.json` (`1FEaFalidQ05ZOmFncWSNw-ZckKcWkbnO`).
Episode data stays on Drive, never in the repo (the Drive SOP's `podcast/` section).

## The voices and their jobs

A conversation essay has three voices, each with one job. A turn that does another voice's
job is what turns the essay into a monologue. In an evidence essay, the kind the rules below
describe first, the agent answers the owner's question with what it measured.

- **The owner (Mochi)** raises the issue, in their own words: the motivation, the doubt, the
  question. Their turns set up what the essay answers. They never carry the answer.
- **The moderator (Tin Bird)** passes the mic and turns the owner's words into a claim to
  test ("So the claim to test: nobody holds a bound on the app's size, from one change to the
  next. Is that true today?"). The moderator never answers, never adds a fact, and stays short.
- **The agent (Tin Sparrow)** answers, and only with what it measured or read: a number, a
  file at a commit, a build. An estimate is said to be one. An answer ends on what it means
  for the owner's question, not on a new topic.

In v2 the owner had 14 turns (5.7 to 33.8 s, about 19 s on average), the moderator 10 (2.7 to
18.6 s, most under 6 s) and the agent 15 (16 to 27 s). The longest stretch of one voice was
one turn.

**A thesis essay** is the other kind (the owner, 2026-12-16, C2432): an opinion and a thesis,
not research, where the owner gives the intuition in plain words and the agent makes it
precise, verifiable and falsifiable. In the owner's words, close paraphrase: "I surface the
intuition, then nudge an LLM to give it better grammar, making it precise, verifiable and
falsifiable, and then to engage it." The owner chose three voices for it, a black stage with one
diagram, and an ending that states the motif and then tests it.

How its voices divide that work is the agent's design (Claude's reading of the owner's choice,
2026-12-16), kept to the three seats above:

- **Mochi** says the intuition in plain words, and the thesis is theirs. On screen and in the
  description it is framed as the owner's opinion, never as an authoritative lesson.
- **Tin Bird** turns each intuition into a claim to test ("So the claim: pride survives any
  outcome. What would show it wrong?"), and never answers.
- **Tin Sparrow** states the intuition precisely (the algebra, a definition), says what would
  falsify it, and engages it, including where it breaks: a counterexample or a limit, said as
  a general, well-known pattern rather than as research, with no invented numbers. It is held
  to precision and a falsification test rather than to measured facts only.

As in every essay, each term is introduced before it is used, and here Sparrow is the voice that
defines it.

## Slicing the owner's takes

The owner records notes once, freely, and they run long (v2 had 11.6 minutes of notes; it
kept 4.4). The agent picks spans, not whole takes.

- **Keep where the motivation or a segue lands:** the sentence that says why it matters, the
  question, the turn of thought that leads to the next part. Leave out repeats, false starts,
  asides, and points the essay can't answer with evidence.
- **Cut on words, not seconds.** Snap a span to the hearing's word times, start at a word's
  start and end after a complete thought, with a little air either side (`M()` in the
  reference script: 150 ms before, 250 ms after). Where the hearing got an owner turn's words
  wrong, give the turn the words it plays as its `transcript`, joined the way the captions join
  them (a hyphenated word the hearing split is rejoined, `joinedHyphens` in
  `packages/video-render/src/heard.ts`). A note on a turn's words (a tint) needs them, or the
  words the owner reads (`reads`): the script recorder (`record:conversation-script`) leaves a
  turn without either untinted and says so.
- **One take can feed several turns,** in its own order or not. The order of the essay is the
  agent's.
- **Most notes are left out, and that is the editing.** The record lists each take it leaves
  out with why (`conversation.ts`, the editorial selection).

## Before the script

The source pack is what the agent gathers to write the script from: the owner's own messages
about the story, quoted, with what was decided and built between them. It starts where the
story starts. The owner, on the Clock essay's first cut (2026-12-12): "it seems to be starting
in the middle, not starting from the beginning". That pack began at the message that asked for
the essay, and the epic's paraphrase of the origin left out the owner's own framing (a day as
24 slots, a week that repeats). So before the script is written, the pack names the owner's
first message about the story, with its date, and quotes the owner from there. A paraphrase,
such as an epic's "Why" or a call's summary, points to the owner's message, which the pack
quotes.

## Structure

- **Everything is introduced before it is used** (the owner, 2026-12-12, reviewing the
  Clock essay's first cut, as relayed by the essay session; close paraphrase): "At no point
  do we allow room for implicit understanding. Everything must be explicit. Never assume
  the audience knows the context, is ramped up, understands the salience, the why, the who,
  the what. Never assume the audience is me, and even if it is, don't assume it's fresh in
  my memory. Motivate everything explicitly; the dialogue form exists to do that." The
  essay session reports the owner named this as that cut's key weakness. So every thing the
  essay names (a screen, a tool, a person, an earlier version, a term) is introduced in a
  turn before the one that relies on it: what it is, who it is for, and why it matters here.
- **The order** (the owner, the same day, close paraphrase): what exists now, why it exists,
  the problem before it and why that problem mattered, and only then the journey.
- **The first chapter carries that order through the voices** (Claude's reading of the two
  rules above, so the voices keep their jobs): after the moderator's one-turn frame, the
  owner says what now exists and why they wanted it; a short moderator bridge; the agent shows
  it as it stands, from what it measured or read; the owner says what the problem was before
  and why it mattered. When the owner's takes don't say these, ask the owner for a take that
  does (as the Clock essay's read-aloud did) rather than giving their part to another voice.
  The journey's chapters follow, each opening on one of the owner's asks.
- **Each of the owner's asks becomes a chapter,** titled in the owner's terms ("The database:
  the part Mochi wasn't aware of"). The asks the owner stressed most get the most time.
- **A chapter's rhythm:** the owner's span, a short moderator bridge, the agent's answer, and
  the owner again where they had more to say. No chapter opens with the agent.
- **The essay opens on the moderator's one-turn frame and the first chapter above,** and
  **closes on a verdict:** the moderator asks for it, the agent gives it with what to do, and
  the moderator closes in one line.
- **Fit the policy:** at most 120 turns and 30 minutes (`turnsMost`, `mostMs`). Trimming means
  fewer owner spans, not shorter answers, and never an introduction a later turn relies on.

## What is on screen

- **A character is on screen for a reason** (`castReasons`, `packages/video-render/src/cast-reason.ts`,
  C2965 to C2969). The owner's idiom behind it (2026-12-23, by voice): "the brain responds to
  change, right? To delta. … if we have this pattern of like just having the characters always
  there in that particular cinematographic shot, you quickly learn blindness to it, and it also
  stops emulating liveliness. Instead, if the characters show up here and there, especially when
  they want to be emphatic, and especially when they want to gesture to something you should be
  pointing to, your brain notices a change". The same can happen to the reasons, so don't
  have someone point in every line. Each line's scene has one, read from the script:
  - **Introduce:** each character's first line. Both are there, and the one who speaks is in
    close-up; in the 9:16 cut, where the close-up fills the area they share, only the one who
    speaks is there. That line shows nothing else, and a chapter card due on it moves to the next
    line, which then has no card of its own.
  - **Exchange:** the owner's lines (their recording or its copy) that show nothing of their own,
    the line that answers one, and a question put to them. Both are there, the one who speaks
    larger and out of its bubble, each at the corner nearer the other, or in the 9:16 cut each at its own corner. The water is a bubble of its own, so Mochi keeps it.
  - **Point:** the script's author sets it, `"point": {"x": 0.7, "y": 0.5, "on": "total"}` on a
    line, the place across the whole 16:9 frame and the word it is pointed at on. Whoever says the
    line stands beside what is shown, out of its bubble, and on that word looks at the place and points, from the side nearer to it, or for a place in the
    middle third from the side across from the last point's, unless its body would hide the wing from there and the other side is better. The sparrow is never on screen, so its lines
    don't point. No one stands beside a walk,
    whose own taps are marked, and in the 9:16 cut nobody points: what is shown has the screen.
  - **None:** the card, the picture or the walk has the screen to itself.

  The recorder prints how often the characters come on screen, and names four or more entrances
  in a row that look the same (`castRhythm`). It is a count for the author to judge, never a refusal.

- **Tin Bird has no captions; its key phrase is a card** (the owner, 2026-12-23, C2965). Mochi
  keeps them, for the recordings and the copy alike, and so does the agent's sparrow (`CAPTIONED`,
  one table for both cuts). What Tin Bird's line comes down to goes in the middle of the screen: `{"kind": "key", "words": "Healthy is not the
  same as working"}`, at most 70 characters. The words are the script author's to choose, and only a
  statement worth remembering gets one. The
  recorder leaves `<cut>.srt` beside the video, with every voice's words, for a viewer who turns
  subtitles on.
- **No line is heard over an empty screen,** the sparrow's included, nor Tin Bird for more than
  30 s over one unchanging picture (`BARE_VOICE_POLICY`, `packages/video-render/src/cast-reason.ts`).
  The recorder refuses the script and names the lines, the empty screens before anything is
  voiced for a guide, and before the cut for any other. A walk counts from the end of the line that plays it, a clip from its last frame and a
  live log from its last line; a promo that starts over always moves.
- **The picture says whose voice it is.** While the owner's own recording plays, Mochi is in the
  water with the tank; the copy of their voice is the plain Mochi (the owner, 2026-12-23: "water
  for my real voice works", C2958). A sports episode (`genre: "playoff-delta"`) keeps Mochi behind
  the tackling dummy for their recordings (C1674, C2960).
- **The owner's app footage plays behind motivating moments only:** right after the characters are
  introduced, the owner's
  turns about why the app matters, and the part about the app as a whole. Footage comes from
  `podcast/backgrounds` on Drive: its `index.json` (schema `podcast.backgrounds/1`,
  `packages/video-render/src/backgrounds.ts`) says what each clip shows and that it was
  screened for personal data, and a script names one by its file's name, `promo("constellation")`.
  Never use footage that was not screened.
- **A still can push in slowly over the turn that defines a term,** by the script naming how far
  (`push` on a `still` or `pic` card in `record:conversation-script`, 0.1 is 10%). A turn that holds the
  picture on starts it whole again.
- **A picture of an idea can move:** a `clip` card in the script plays an .mp4 drawn for the
  episode by code, by its path from the script (C2745). It plays once, on through the turns that
  hold it, then holds its last frame. Draw it to the cards window (1260x760 in
  `conversation-wide` v2) and time each change to its word on the video's clock, where a
  scene is its line plus a lead (200 ms, or its rest less 300 ms where that is longer) and a 300 ms tail. One
  picture for each key moment, and little else on screen. The clip and its code stay with the episode, never in the repo.
- **Charts, code and treemaps get the screen to themselves,** with no footage behind them.
  Show real code at its commit, never a simulated terminal.
- **A live log is a real capture,** shown as it printed: a `log` card in the script names the
  capture by its path from the script, and the recorder draws it as the terminal burn-in's
  `terminal-v3` (C2672). Its lines appear at the times the capture gives, wrap rather than
  being cut, and scroll once the window is full; the lines holding `keep` (the tag the
  essay points at, such as `SomeUI`) are in the key colour, the rest muted. `command` shows
  what was run first, `from` and `to` pick the capture's lines, and `speed` plays it faster
  (or, under 1, slower). `record:conversation-script` draws it, and so does
  `record:explainer --video`. Make the capture with a timestamping tee:
  `<command> 2>&1 | while IFS= read -r l; do printf '%s %s\n' "$(date +%H:%M:%S.%3N)" "$l"; done > run.log`.
  `adb logcat` prints its own times, so a phone's log needs no tee. The capture is the
  episode's data and stays in its Drive folder, never the repo. Blank lines are left out, a tab shows as
  spaces, and lines printed together show a beat apart. The recorder refuses, naming its
  number in the capture, a line that gives a value (`NAME=value`) or uses a character the
  card's type lacks (vitest's `✓`, say): pick a range without one.
- **A card or picture stays up** over the lines after it, until the next picture, card or chapter,
  or until the cast has the screen (an introduction or an exchange). To keep a still or a card up
  while the owner replies to it, name it again on their line. A clip held over several turns plays on rather than restarting
  (`packages/video-render/src/turn-pictures.ts`).
- **Every still sits in the area the cast and captions leave clear.** The renderer does this
  from the series version's window for the cards layout, the one a picture is drawn in
  (`windows` in `conversation-wide` v2, C2100); a still drawn with its own margins names its
  content box rather than being cropped by hand.

## Checking the voices

- **Listen back to every synthetic line** by transcribing the voiced audio, and compare it with
  the script. The voice model repeats words and garbles some (v1 said "Fertic" for "Verdict",
  "mevopites" for "mebibytes"). Reword the line and voice it again until the hearing matches.
  Prefer plain words to units it trips on ("twenty six megabytes").
- **Every speaker is as loud as the others.** The recorders bring each said line to -16 LUFS on
  its own, within about 1 dB, the guide's and the copy of the owner's voice alike (`levelTurn`,
  C2747), as the owner's own takes are conditioned to. The owner, on the first guide's video
  (2026-12-22): their voice should be "a little bit louder".
- **Round real numbers when spoken,** and keep the exact ones in the description.
- **Never show home's real telemetry or the owner's records** in a public essay.

## Before the owner hears it

The owner reviews the podcast version as audio and green-lights it (C1536). Check before
sending it:

- a reader with no context (a fresh agent given only the transcript and the frame sheet)
  lists every thing it had to assume; each item is introduced before its first use, or the
  line that relies on it is cut, and the list is kept beside the cut list;
- every owner span ends on a complete thought;
- no moderator line answers anything;
- every agent claim names what it measured;
- every synthetic line was heard back and matches;
- its script was reviewed before it was voiced, and every finding answered ("The review", under
  "Explainer essays"): the podcast stage refuses one that wasn't.

## Explainer essays

An explainer essay is a short podcast that keeps what the owner knows in step with what the
project has become (#4119). The owner is the app's architect, decision maker and user, but
doesn't work at the level of the code, and text prompts let the project grow faster than they
can know it. The essay is a deliberate slow-down. It is the same family as the essays above,
recorded by the same `record:conversation-script` podcast stage, with three differences the
owner chose on 2026-12-22: no takes of the owner's unless they ask to be heard in it (as for the
Grafana guide's intro, 2026-12-23, #4225), two voices in place of three, and audio only unless
it's a guide ("The look", below).

The owner's own words for every rule below are on #2980, in the comments of 2026-12-21 and
2026-12-22: the three situations
([7932552905](https://github.com/paulgsc/some-ui/issues/2980#issuecomment-7932552905)), what
"human digestible" means
([7932781710](https://github.com/paulgsc/some-ui/issues/2980#issuecomment-7932781710)), the
verdicts on drafts v1 and v2
([7933721074](https://github.com/paulgsc/some-ui/issues/2980#issuecomment-7933721074),
[7934027810](https://github.com/paulgsc/some-ui/issues/2980#issuecomment-7934027810),
[7934059170](https://github.com/paulgsc/some-ui/issues/2980#issuecomment-7934059170)), the cast
and the register
([7934906956](https://github.com/paulgsc/some-ui/issues/2980#issuecomment-7934906956)), the
opening hook
([7934973004](https://github.com/paulgsc/some-ui/issues/2980#issuecomment-7934973004)), and v4
and the fourth situation
([7935314686](https://github.com/paulgsc/some-ui/issues/2980#issuecomment-7935314686)), and
podcasts by default, with the visual mix for guides
([7939010593](https://github.com/paulgsc/some-ui/issues/2980#issuecomment-7939010593)). Read
them when a rule here is unclear. What follows is Claude's reading of them, not the owner's
words. It was distilled from four drafts of `podcast/car-and-clock/`, which the owner
corrected until v4 ("Yep, this is really good"), and then tested by a fresh session that made
`podcast/car-link-code/` from the guide alone. Both are in Drive. A rule that fails a new
essay is fixed here, in the PR that finds it.

Where a rule above (the three voices, the moderator's frame, slicing takes) differs from one
here, this section governs an explainer essay.

### What it is for

Each essay serves one goal, in one of four situations:

1. **The owner forgot how to use part of the app** (where in Studio a script is spoken and
   shared to Drive, say).
2. **Something is broken and the owner doesn't know where to look.** The essay can simply be
   the instructions for capturing evidence (phone logs, CLI logs, screenshots) to hand to a
   Claude session.
3. **The story is moving and the owner wants to walk through the options.**
4. **The owner wants to understand, or remember, how something works,** at a level they name:
   the user story, the architecture or the code.

### The rules for human digestible

1. **Open with the purpose hook,** always the first line, worded to fit the essay: "You're
   listening to this because you want to …". One breath, the essay's goal, so a replay tells
   the owner at once whether it's the one they want.
2. **Pick the one thing.** Not a tour of everything. v1 surveyed a whole feature, and the
   owner "got nothing out of it".
3. **Build the audience as you go.** Establish what the essay relies on before relying on it
   (what Bluetooth is for here, and what "not working" means). Never assume it. The listener
   is the owner months from now, who has forgotten it all, so "you said" and "as you know"
   are out, our own words ("home") are stopped on and explained, and the user story comes
   before the exercise or the taps it leads to (the owner, on the first Rust Rounds podcast,
   2026-12-22: "me at contemporary is not me 3 months from now"). Leave room to breathe: one
   idea a line, and a longer `rest` before the line that starts a new one (C2744). In a video the
   line's own scene is up for all of its rest but the first 300 ms, so a picture is seen
   before it is talked over.
4. **Motivate each new term the moment it appears:** what it is and why it matters, in a
   sentence. Never front-loaded into a monologue intro.
5. **Declare the scope briefly:** the level of detail (user story, architecture or code), what
   the essay won't cover, and whether it introduces the app or the feature or says it won't.
   One short line each, never a list read out. In a follow-up, a one-line pointer to the essay
   before stands in for the introduction.
6. **Never spend time on metadata:** no voices introducing themselves; no commit hashes, file
   paths or ids read aloud (even in a code-level essay, name code by its role, "a small piece
   of Java called a receiver", and put the exact names in the notes); nothing self-evident;
   never "this is for you", since who it's for is named by its subject.
7. **Choose the structure per essay.** A how-to or tutorial suits some, not all.
8. **Register.** Talk naturally and loosely by default, the way the owner talks: general and a
   little hand-wavy where nothing is lost by it. Be exact only where exactness matters: a
   screen's name, the taps, a command, a file. The owner's own prompts are the model.
9. **Always end in something to do.** Every essay leaves the owner able to act. Exercises are
   each said in a line at the end, so the ending works without the notes. Run every command
   yourself first, and include only those that work. An essay that hands out exercises also
   gives "a cheat sheet for where I can paste that to Claude to unblock me" (the owner, on v4):
   a ready-to-paste block in the notes, for a Claude session, that says what the owner was
   doing and asks for the help they'd need if stuck.
10. **Show as well as tell.** An essay that's audio puts anything to copy (commands, files,
    steps) in a notes file beside the audio, and the audio says it's there. A guide shows it
    on screen too, on its pause cards ("The look"), and keeps the notes file.

### The cast

The owner's pick on 2026-12-22 ("version D" of the voice bake-off in
`podcast/car-and-clock/voice-bakeoff/`), "not perfect, but much better than the synthetic":

- **The guide** (`tb` in the script): Chatterbox's stock voice. It explains and leads.
- **The owner's voice** (`sp`): Chatterbox's copy of the owner, made from a short span of one
  of their takes. It asks what the owner would ask ("what's that, and why does it matter?")
  and says the owner's lines, written the way the owner talks.
- **The owner themselves** (`mo`), only where they gave a recording for it: a span of one of their
  takes, in their own recorded voice ("Making one", below).

Which take and which span is `podcast/reference/cast.json` in Drive (`podcast.cast/1`), read at
run time; the repo names nothing of the owner's voice. The take's md5 is read from Drive on
every run, so a take replaced there is fetched again. No audio of the owner's, real or copied,
is ever committed. That is the owner's never-list, which `record:explainer` holds by refusing a
work folder inside any git work tree (C2633, C2634). The model is
the original Chatterbox, the one version D was made with (C2632).

### The look

**Audio or video.** An explainer that tells the owner where things stand is a podcast, audio
only; now and then one is picked to become a video essay that shows the work. The visual mix
below is for **guides**, where the owner needs "to be shown what is being spoken": finding
something in the app, running a command, reading logs or a workflow (the owner, 2026-12-22,
#2980).

The owner's pick of that mix, 2026-12-22, from four prototypes (Drive
`podcast/visual-prototypes/`): "go with the mix the session suggested" (#2980). A guide draws
what follows, and `record:explainer --video` makes it (C2742); without `--video` it makes the
audio only and ignores a turn's `card`.

- **While explaining,** the thing working: a real log or terminal capture, never a simulated
  one (above, "What is on screen").
- **The app's own screens:** a `walk` card, the phone at the frame's full height with the taps
  that reach the screen listed beside it (C2742). Its walk is made first, on the app's own
  build at the commit the guide speaks of, with sample data only (C2741): build it
  (`pnpm --filter @some-ui/mobile build:web` in a clone at that commit), start the stand-in
  home (`node apps/mobile/compat/stub-home.mjs --routes apps/mobile/compat/stub-routes.json
  --routes <journey.json>`), then `pnpm --filter @some-ui/video-motion motion walk phone
  --sample <journey.json> --out <walks/name>`. The journey (`some-ui.walk-sample/phone/1`,
  `packages/video-motion/src/walk/phone.ts`) names the build, the clock's time, what home
  answers and the steps; each step's `label` is what the card's `way` calls that tap, so word
  it as the button reads. The card's `steps` pick the part a line plays: about one screen for
  every two seconds said. What only Android draws (its settings, a share sheet) can't be
  walked; say it on a pause card instead.
- **At each pause, the pause card:** a `pause` card in the script, which the recorder draws as
  the cheat-sheet burn-in's `sheet-v2` (C2671). Its kicker says "PAUSE HERE", and over its
  steps it says what they assume the machine already has (`assumes`: "adb on the laptop, USB
  debugging on, …"). Each step is numbered (once the card gives any of `assumes`, `on`, `does` or `doesnt`;
  the number takes a line of its own, so a pause card holds fewer steps than a plain sheet)
  and names the device it happens on (`on`: `laptop` or `phone`), the
  task, the exact command or the taps, what the command does (`does`) and what it doesn't
  (`doesnt`), so the owner can tell it's safe to run. Every command on it is one you ran.
  A card of a few steps is drawn larger, to be read from a chair (C2743).
- **The cast** where it has a reason to be there (above, "What is on screen"), never over a pause
  card or a walk unless the script has someone point at the card.

```json
{
  "n": 18,
  "who": "tb",
  "said": "Plug the phone in. The two commands are on screen…",
  "card": {
    "kind": "pause",
    "title": "Save the phone's log",
    "assumes": "adb on the laptop, USB debugging on, the phone plugged in and allowed",
    "steps": [
      {
        "on": "laptop",
        "task": "Empty the log",
        "command": "adb logcat -c",
        "does": "empties Android's running log",
        "doesnt": "touch the app or its data"
      },
      {
        "on": "phone",
        "task": "Try it again",
        "command": "Settings > My car's Bluetooth > Choose"
      }
    ]
  }
}
```

### Making one

`pnpm --filter www record:explainer --episode <episode.json> --script <script.json> --work
<dir outside the checkout> --name <name-vN> --review <review.json>` goes from the script to an mp3 on CPU
(`apps/www/tests/record/explainer.ts`; its Python half and pinned packages are
`packages/video-render/essay-voice/`). `.claude/skills/explainer-essay/SKILL.md` is the order
a session follows, from the request to the file in Drive.

- **The script** is the recorder's: `{turns: [{n, who: "tb" | "sp", said, rest?, card?} |
  {chapter, sub}]}`, numbered over said lines only; `card` and `point` ("What is on screen") are
  drawn only with `--video`, and `rest` is the silence before a line, in ms. Aim for 2 to 4
  minutes, about 300 to 550 words; one that has to start from nothing takes what it needs.
- **The owner's own recordings** are played by a turn of its own, `{n, who: "mo", take, fromMs,
  toMs, shown?, card?}`: the take by its file's name, and the span of it, in ms. Name each take in
  the episode's `takes` and pass their folder as `--takes`, `<take>.m4a` each. Every
  recording of the owner's is such a turn, in the podcast as much as the video: never a kept `sp`
  line, which skips what follows. Give the recording as it is but for a sniff that stands alone
  between two phrases, which is silenced in a copy, its timing kept: the recorder denoises it, trims its quiet ends, shortens long silences, plays it 1.2
  times as fast and levels it with the other voices (`conditionTake`). A silence after it is the
  next line's `rest`, where that line isn't a recording too. One script may hold both these and `sp` lines, the copy of their voice.
- **The retelling, before the voice.** A fresh agent told nothing about the repo reads the
  script once and retells it: each term, the story, what to do and why. Reword whatever it
  can't retell or got wrong, and ask another. It costs a minute; a voiced line costs more.
- **The episode** is `{title (at most 60 characters), topic (the goal in the owner's words),
  sources: ["paulgsc/some-ui@<the sha you checked>"], date, at, takes: [], genre?}`.
- **Every line is heard back** with faster-whisper, and the recorder prints each line whose
  words differ from what was heard. Reword and run again any near-miss that changes the
  meaning ("car in Settings" heard as "current settings"); only the reworded lines are said
  again. Leave one that doesn't ("were" heard as "are"), or that differs only in spelling.
- **Delivery** is the mp3 (a guide's mp4 and its `.srt`), the notes (`.md`), the script and its review, in Drive `podcast/<episode>/`,
  per the Drive SOP (`.claude/skills/drive-sop/SKILL.md`).

### The review

Every essay's script is reviewed before any of its lines is voiced, while a cut costs nothing. The owner,
2026-12-24, on keeping it for every essay after a first trial: "Yes and all three, especially the
essay check. I think we failed to run them on some of the videos that are already on YouTube, but
it's fine." What they asked it to catch, in their words, is on #4291: the same thing said again,
a run-on with nothing small to keep, time that doesn't pay its rent, a purpose or promise that
isn't clear or isn't kept, and time spent on the essay's own making.

- **The plan comes from the goal, before the script.** It names the goal, what the essay sets out
  to do, and about 12 questions, half of them a new case rather than recall, each with the facts
  that answer it and how many are needed (`EssayReviewPlanSchema`,
  `packages/video-render/src/essay-review.ts`). Questions written from the script only find that
  the script says what it says.
- **`review:essay` runs it** (`apps/www/tests/record/review-essay.ts`). Fresh small models hear
  nothing, a quarter from the start, the middle or the end, or all of it, and answer. A larger
  model marks the answers without being told what was heard. Others read the whole script and flag
  what repeats, says too much at once, is about the essay itself, leaves the subject or could go.
  Others say what they took it to be for after a minute, and whether it did what it set out to.
  It reads a recording of the owner's (a `mo` turn) by its `shown` words or its hearing: run
  `record:explainer` once without `--review`, which hears the takes and stops, and pass the folder
  it prints as `--heard`. Do that with `--video` for any guide, takes or none, so what it can't
  stage is refused before the review is paid for.
- **Rent** is what a quarter taught over what the whole taught, with what a listener who heard
  nothing knew taken off. A quarter near 1 means the rest added nothing the questions can see. The
  same script's scores move by about 0.1 from one run to the next, so read a smaller gap as none.
- **A finding is what three of five say,** or what the scores show. Each is answered in the
  review's file: `cut`, `changed`, or `kept` and why. Kept is a real answer: the review can't
  tell a line someone chose, or a story or a breath, from one that doesn't pay.
- **The recorders hold it** (C2986). `record:explainer` refuses before it voices a line, and
  `record:conversation-script`'s podcast stage, whose lines were voiced beforehand, before it lays
  one: a script with no review, with a finding nobody answered, or with more than 15% of its words
  new since. A line reworded for the voice, moved or cut needs no new review. They trust what the
  file says: whether an answer is true is the maker's to hold.
- **What it can't do.** The listeners are models: they don't tire or lose the thread, so they are
  weak evidence on a run-on, and they hear no voice, sound or picture. They can't say what is
  missing, or that a command isn't one the owner uses. In its trial, on two versions of one essay,
  it found the one run-on the owner had marked and none of the three things they wanted added;
  and padding moved no score, so only the markers can see it. A reading is one datum. The owner's
  ear decides.

### Known snags

- **Names.** Try the plain word first, and respell it for the voice only when the hearing
  gets it wrong. "Claude" came out right in essay 2; "Clawd" was heard as "quad" and "Clode"
  as "clone", and "Klawd" worked.
- **Pace.** The stock voice reads fast, about 240 to 325 words a minute on single lines. The
  owner said to leave it as it is (2026-12-22).
- **Speed.** Saying a line takes about 4 to 6 times its length on CPU, so a 3-minute essay
  takes 15 to 20 minutes the first time.

## A livestream as a source

The owner's livestream is a source of a conversation essay, as the owner's takes and the
backgrounds are (#3969, C2421). It shows their desktop with the phone mirrored onto it and a
browser, and it carries the voices of the owner and of the agent's replies played aloud. Its
real footage and voices take the place of most of what was generated. The cast stays over it,
framed as above, and only trivial inserts (charts, code drawn by code) are generated.

The raw recording never leaves the owner's computer (the owner, #3969, decision 1). Every step
that reads it runs there, through the folder the owner shares over Remote Control. The runner
is one file, `stream.mjs` (`pnpm --filter @some-ui/video-render stream:bundle`), which needs
only Node, ffmpeg, Tesseract 5.3 or newer, PySceneDetect and `whisper-ctranslate2` there, and no
install of this repo. Its bounds are one typed policy (`stream-policy.ts`). It has two
commands:

- `stream.mjs index` hears the recording with a local Whisper and places the known lines over
  what it heard (below). It also finds scene cuts and reads a frame every few seconds. It writes
  `index.json`, raw, into the raw folder (`--raw`), which only `cut` reads, and `index.md`, with
  every find replaced by its kind (`[email]`, `[record]`), into the output folder (`--out`).
- `stream.mjs cut` redacts one span of up to ten minutes into `cut.mp4`, beside
  `evidence.json` (`stream.redaction/1`), which holds what was read with every find replaced by
  its kind.

The output folder holds only `index.md`, `evidence.json` and `cut.mp4`: all a session reads,
and only `cut.mp4` leaves the owner's computer, stripped of the recording's own metadata and
chapter marks. The raw folder (`index.json`, the work folders' frames and sound), the recording,
`setup.json` and the known lines stay there unread by any session; the two folders are apart,
neither inside the other.

**Known lines.** The agent's replies on the stream were played aloud from the coordinating
session's transcript, and the owner's typed prompts are mostly dictation of what they said. So
what was said is largely known word for word, each line with the time it was written.

A `stream.known-lines/1` file of `{at, who, text}` lines is placed over the Whisper words near
each line's time, by the essays' own alignment (`alignedIndices`), before any free hearing is
trusted. A word no line covers is `unknown`. Telling the voices of `unknown` speech apart is a
later step, not built yet.

The owner's `setup.json`, beside the recording and never in the repo, names:

- their layout's regions: the phone mirror, the webcam (left out of where the picture
  changes, so it must lie inside the frame, take at most a quarter of it,
  `webcamMostShare`, and keep clear of the phone and the records: `webcamRefusal`), and where app screens show records;
- their private terms: home's hostnames, the Wi-Fi's name, other people's names;
- the app chrome that is never a record.

The redaction checklist is the owner's (#3969). It covers:

- notification banners and the shade;
- calls;
- other people;
- emails, tokens, keys and URLs with ids;
- anything that locates home;
- terminal output that prints credentials;
- the owner's own records on any app screen (decision 2).

It fails closed: what is not cleared is covered, muted or cut. What a pattern names (an
address, a key, a number, a private term) is covered by an opaque fill, which no filter can
undo; a screen, a record or a doubtful word by a heavy blur.

Two promises are held by a test, and the `describe` names carry their IDs.
`packages/video-render/src/__tests__/stream-redaction.test.ts` holds both:

- **Promise LSR1, every checklist item a pattern can name is found.**
  - _Claim:_ `findsInFrame` and `findsInWords` (`packages/video-render/src/stream-scan.ts`)
    find:
    - an email, a token or key (a private key's header, any long hex run, a card number), a
      URL with an id, any address with a non-web scheme, localhost, an IP (IPv6 with `::`, and
      an IPv4 with a digit misread as a letter), and any run of 6 or more digits but a date,
      whole however it splits (two numbers side by side, a number dialled from abroad);
    - a line that prints an environment variable or a credential;
    - any of the owner's private terms, however spaces split them;
    - on the phone, a notification or call screen's words (the shade's `• 5m`, `Reply`), which
      cover the whole phone, whatever desktop text OCR joined to the line;
    - in a records region, every word that is not app chrome;
    - any word OCR read with low confidence.

    Every word OCR reads is scanned, however tall: a word taller than half the frame
    (`tall`) may be a picture region taken for a glyph, which only the second read may forgive
    (LSR3).

    Heard, an address or a number said as words ("double oh nine", "twelve thirty four"), or
    split into tokens, is found too. OCR's lines are joined where a sparse read split one line
    of text.

  - _Family:_ each find kind (`FIND_KINDS`), on the desktop and on the phone, seen and heard.
  - _Tolerance:_ words Whisper mishears in both its hearings (two different models, LSR3), and
    anything no pattern names, fall to LSR4. Covering every run of 6 or more digits (`digitsLeast`,
    so a sign-in code "482 913" is one) blurs some harmless figures (a table, a timestamp), and
    a date shorter than eight digits ("12-06-13", "2013-07") is blurred as one could be a code.
- **Promise LSR2, a cut is cleared only when every sampled moment of it was read.**
  - _Claim:_ `redact` (`packages/video-render/src/stream-redaction.ts`) clears a span only when
    its samples leave no stretch wider than `sampleEveryMs` unread, edges included
    (`unreadStretches`), and every sample was read. A sample is taken every `sampleEveryMs` and
    wherever the picture changes (`sceneChange`, `changeTimes`, scored with the setup's
    `webcam` box painted out, `changeFilter`), each the frame on screen at its
    own time, sought on its own (`sampleTimes`, `seekArgs`). Each find is covered from the
    sample before the first that shows it to the sample after the last, where a neighbouring
    sample that reads a word of the find's line on its box still shows it. The words heard
    `contextMs` either side of the span are read with it, so a number its edge splits is muted
    where it is said inside.
  - _Family:_ unread samples, gaps inside the span and at each edge, finds at one sample and
    at several, a neighbour that misreads a find, a change between samples beside a moving
    webcam, words across the span's edges.
  - _Tolerance:_ a change the scene score puts below `sceneChange.threshold` (a few characters
    on a still screen), or, shown and gone between two samples, a change in a second whose
    `mostPerSecond` biggest changes were elsewhere outside the webcam (a scroll and a flash in
    the same second, or motion a setup names no `webcam` box for), or a change inside the
    `webcam` box, which is never scored, is not read. `webcamRefusal` refuses a box over the
    phone or the records, or over more than a quarter of the frame; keeping it clear of where
    the desktop's notifications land is the owner's. The second
    read samples at other times, halfway between and at
    the cut's own changes (LSR3), which narrows this; LSR4's frame sheet is the last look.

> **LSR3: only a cleared, rechecked cut is kept, and a session reads nothing raw.**
>
> - _Claim:_ in `packages/video-render/src/stream-cli.ts`, `cut` does all of the following:
>   - once its arguments name the folders, removes any earlier `cut.mp4` and writes
>     `evidence.json` as not cleared, before it reads the recording;
>   - refuses an index whose `sha256` is not the recording's, or that heard nothing, and a
>     Tesseract older than 5.3;
>   - cuts to a partial file in a fresh work folder of its own (`mkdtemp`, inside the raw
>     folder) only after `cleared` holds, with none of the recording's metadata or chapter
>     marks;
>   - reads that file again unlike the first read (upscaled, other page modes, frames halfway
>     between the first read's and where the cut's picture changes) and hears it again with
>     another Whisper model, refusing what
>     `recheckFinds` finds (it forgives only a record or doubtful find whose every word was read
>     below `glyphConfidence` and lies wholly under a cover, or is taller than half the frame
>     (`tall`), touches a cover and lies mostly inside the phone or mostly under the covers
>     together; never a pattern's or a phone screen's find; and a clear word reread to the
>     letter, or alike against a cover or over an opaque fill, never mostly under the blurs,
>     C2423), any stretch left unread, and any window the second hearing
>     heard less than half of (`unheardStretches`);
>   - renames it to `cut.mp4` only when that second read and hearing find nothing, through a
>     landing file in `--out` it removes in a `finally`;
>   - removes its work folder on every path, a stop by signal included.
>
>   `index.md` and `evidence.json` hold what was read and heard only with every find replaced by
>   its kind (`redactedLines`, `redactedWords`), and name the recording by its `sha256`, never
>   its file's name. What either command prints is its progress, a refusal's own words or
>   the name of the step that failed, never a file's contents, name or path. No command writes the
>   recording, its frames, its words, the known lines or `index.json` outside the `--raw`
>   folder, nor anything but `index.md`, `evidence.json` and `cut.mp4` into `--out`, which
>   may not hold the recording, the setup or the known lines; and none sends anything over a
>   network. `stream-tools.ts` runs every tool through
>   `runTool` (`node.ts`), its arguments a list, never a shell.
>
> - _Falsified by_ a hunk in any file of the Scope that does any of these:
>   - writes or copies a file outside `--out` and `--raw`, or adds a network call (an upload,
>     a fetch, a remote transcriber);
>   - loosens what the second read or hearing forgives or misses: `glyphConfidence`,
>     `alikeShare`, `mostlyShare`, `tallestWordShare`, `secondHearing`, `sceneChange`,
>     `webcamMostShare` (or `webcamRefusal`),
>     `sampleEveryMs`, `minConfidence`, `digitsLeast` or `padPx` in `stream-policy.ts`, or `tall`,
>     `mostlyInside`, `overlapArea`, `coveredShare`, `wholly`, `likeness`, `changeTimes`, `changeFilter` or
>     `findsInFrame`;
>   - writes raw read or heard text into `index.md` or `evidence.json`, or anything raw
>     (`index.json`, a work folder, a landing file left on any path) into `--out`, or a file's name
>     into `index.md` or `evidence.json`, or lets `--out` and `--raw` be one folder or
>     one inside the other;
>   - lets the recording's metadata or chapter marks into `cut.mp4`;
>   - checks the second hearing by anything coarser than `unheardStretches`' windows, or counts
>     words it heard inside a mute;
>   - prints anything but its progress, a `Refused` message or a step's name, an error's own message
>     included, or a file's name or path in what it prints;
>   - writes `cut.mp4` other than by the rename after an empty recheck;
>   - narrows or removes the second read, the second hearing, the index check, the Tesseract
>     check or the not-cleared first evidence, or makes the second read alike to the first;
>   - widens what `recheckFinds` forgives;
>   - moves the work folder's removal out of its `finally` and signal handlers, or makes it a
>     folder that is not its own;
>   - runs a tool other than through `runTool`, or through a shell;
>   - samples frames other than one seek per time (`seekArgs`), or labels a frame with a time
>     other than its own;
>   - renames, moves or deletes `cleared`, `redact` or the recheck, so that the cut no longer
>     passes through them.
> - _Scope:_ `packages/video-render/src/stream-cli.ts`, `stream-tools.ts`, `stream-redaction.ts`,
>   `stream-policy.ts`, `stream-read.ts` and `stream-scan.ts`, under `packages/video-render/src/`.
> - _Why not enforced:_
>   - Lint sees a call, not where its path points, nor what a string printed holds.
>   - A type cannot say that a file stays on one computer.
>   - A test of the commands needs ffmpeg, Tesseract and Whisper, which CI does not carry. The
>     synthetic sample's run is recorded on #3969's PR instead; the pure parts (`recheckFinds`,
>     `redactedLines`, `seekArgs`) are tested.
>
> **LSR4 (not reviewable): what no pattern reads is the owner's review.** No scan can find
> faces, other people spoken aloud, a record drawn as a picture, or a banner OCR misses. For
> every cut, the session renders a frame sheet (one frame a second) from `cut.mp4` and reads it
> and the redacted `index.md` before handing the cut over. The owner reviews it before upload
> (C1536). Tracked: #3969.
>
> **LSR5 (not reviewable): nothing raw reaches a session.** `setup.json` holds the owner's
> private terms in plain text, and the raw folder (`--raw`) holds `index.json` and the work
> folders' frames and sound: the session attached to the owner's folder never reads either. The known-lines file is raw
> transcript: personal records, repo talk, possibly secrets. It is an export the coordinating
> session writes of its own transcript into the owner's folder, and the session attached to
> that folder never reads it; it never reads `index.json`, a frame or the recording either. The
> repo holds only the code that reads them and synthetic fixtures. No diff can show which file
> a session opens at run time, so it is held by the session's own conduct. Tracked: #3969.
