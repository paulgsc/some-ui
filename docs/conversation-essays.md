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
job is what turns the essay into a monologue.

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
- **Fit the policy:** at most 80 turns and 30 minutes (`turnsMost`, `mostMs`). Trimming means
  fewer owner spans, not shorter answers, and never an introduction a later turn relies on.

## What is on screen

- **The cast is always visible, and framed as the scene asks** (`castFraming`,
  `packages/video-render/src/cast-framing.ts`, C2420, #3994). Over a picture or a card the two
  speakers yield to it and float in the bottom corners, in circles (C1548). In talk, who speaks
  is closer than who listens: the essay's first talk scene, and the first after a picture or
  card, opens on a long shot; a question holds at a medium, so the listener's reaction stays in
  view; any other line starts at a medium and punches in to a close-up on a long turn; where the
  two share one area (the cards layout), the listener steps aside for that close-up alone. Never pin one shot for every scene: that was
  #3994.
- **The owner's app footage plays behind motivating moments only:** the opening, the owner's
  turns about why the app matters, and the part about the app as a whole. Footage comes from
  `podcast/backgrounds` on Drive: its `index.json` (schema `podcast.backgrounds/1`,
  `packages/video-render/src/backgrounds.ts`) says what each clip shows and that it was
  screened for personal data, and a script names one by its file's name, `promo("constellation")`.
  Never use footage that was not screened.
- **Charts, code and treemaps get the screen to themselves,** with no footage behind them.
  Show real code at its commit, never a simulated terminal.
- **A picture stays up while people reply to it,** the owner's turns included, until the next
  picture, card or chapter. A clip held over several turns plays on rather than restarting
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
- every synthetic line was heard back and matches.

## A livestream as a source

The owner's livestream is a source of a conversation essay, as the owner's takes and the
backgrounds are (#3969, C2421). It shows their desktop with the phone mirrored onto it and a
browser, and it carries the voices of the owner and of the agent's replies played aloud. Its
real footage and voices take the place of most of what was generated. The cast stays over it,
framed as above, and only trivial inserts (charts, code drawn by code) are generated.

The raw recording never leaves the owner's computer (the owner, #3969, decision 1). Every step
that reads it runs there, through the folder the owner shares over Remote Control. The runner
is one file, `stream.mjs` (`pnpm --filter @some-ui/video-render stream:bundle`), which needs
only Node, ffmpeg, Tesseract, PySceneDetect and `whisper-ctranslate2` there, and no install of
this repo. It has two commands:

- `stream.mjs index` hears the recording with a local Whisper and places the known lines over
  what it heard (below). It also finds scene cuts and reads a frame every few seconds.
- `stream.mjs cut` redacts one span of up to ten minutes.

The index, the transcript, the known lines and each cut's evidence (`stream.redaction/1`) stay
beside the recording. Only `cut.mp4` leaves.

**Known lines.** The agent's replies on the stream were played aloud from the coordinating
session's transcript, and the owner's typed prompts are mostly dictation of what they said. So
what was said is largely known word for word, each line with the time it was written.

A `stream.known-lines/1` file of `{at, who, text}` lines is placed over the Whisper words near
each line's time (`packages/video-render/src/stream-known.ts`), before any free hearing is
trusted. A word no line covers is `unknown`, left to the voice that said it.

The owner's `setup.json`, beside the recording and never in the repo, names:

- their layout's regions: the phone mirror, and where app screens show records;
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

It fails closed: what is not cleared is blurred, muted or cut, and a word OCR read with low
confidence is blurred.

Two promises are held by a test, and the `describe` names carry their IDs.
`packages/video-render/src/__tests__/stream-redaction.test.ts` holds both:

- **Promise LSR1, every checklist item a pattern can name is found.**
  - _Claim:_ `findsInFrame` and `findsInWords` (`packages/video-render/src/stream-scan.ts`)
    find:
    - an email, a token or key (a private key's header, and any long hex run), a URL with an
      id, any address with a non-web scheme, localhost, an IP (IPv6 with `::`, and an IPv4 with
      a digit misread as a letter), and a phone number in any country's format (a run of 9 or
      more digits blurred whole, however it splits);
    - a line that prints an environment variable or a credential;
    - any of the owner's private terms, however spaces split them;
    - on the phone, a notification or call screen's words, which blur the whole phone;
    - in a records region, every word that is not app chrome;
    - any word OCR read with low confidence.

    Heard, an address or a number said as words, or split into tokens, is found too. OCR's
    lines are joined where a sparse read split one line of text.

  - _Family:_ each find kind (`FIND_KINDS`), on the desktop and on the phone, seen and heard.
  - _Tolerance:_ words Whisper mishears in both its hearings (the index's, and the cut's,
    LSR3), and anything no pattern names, fall to LSR4.
- **Promise LSR2, a cut is cleared only when every moment of it was read.**
  - _Claim:_ `redact` (`packages/video-render/src/stream-redaction.ts`) clears a span only when
    all of these hold:
    - its samples leave no stretch wider than `sampleEveryMs` unread, edges included;
    - every sample was read;
    - its words were heard.

    Each find is blurred from the sample before it to the sample after. A sample is the frame
    shown at its own time: each is sought on its own (`framesAt`).

  - _Family:_ unread samples, gaps inside the span and at each edge, no hearing, and finds at
    each sample.

> **LSR3: only a cleared, rechecked cut is kept, and nothing raw is left beside it.**
>
> - _Claim:_ in `packages/video-render/src/stream-cli.ts`, `cut` does all of the following:
>   - refuses an index whose `sha256` is not the recording's, or that heard nothing;
>   - once its arguments name the folders, removes any earlier `cut.mp4` and writes
>     `evidence.json` as not cleared, before it reads the recording;
>   - cuts to a partial file in its work folder only after `cleared` holds;
>   - reads that file again at frames halfway between the first read's, and hears it again
>     (a doubtful word counts there unless it lies mostly inside a blur, or is the same word the
>     first read saw where it lies a sample either side), and refuses any stretch of the cut
>     left unread;
>   - renames it to `cut.mp4` only when that second read and hearing find nothing;
>   - works in a fresh folder of its own (`mkdtemp`), and removes it (frames, sound, partial
>     file, filter graph) on every path, so no folder of the owner's is ever removed.
>
>   No command writes the recording, its frames, its words, the known lines or the evidence
>   outside the `--out` folder, and none sends anything over a network. `stream-tools.ts`
>   passes every argument as a list, never through a shell.
>
> - _Falsified by_ a hunk in `stream-cli.ts` or `stream-tools.ts` that does any of these:
>   - writes or copies a file outside `--out`, or adds a network call (an upload, a fetch, a
>     remote transcriber);
>   - writes `cut.mp4` other than by the rename after an empty recheck;
>   - narrows or removes the second read, the second hearing, the index check or the
>     not-cleared first evidence;
>   - moves the work folder's removal out of its `finally`, or makes it a folder that is not
>     its own;
>   - runs a tool through a shell;
>   - samples frames other than one seek per time (`framesAt`), or labels a frame with a time
>     other than its own;
>   - renames, moves or deletes `cleared`, `redact` or the recheck, so that the cut no longer
>     passes through them.
> - _Scope:_ `packages/video-render/src/stream-cli.ts` and
>   `packages/video-render/src/stream-tools.ts`.
> - _Why not enforced:_
>   - Lint sees a call, not where its path points.
>   - A type cannot say that a file stays on one computer.
>   - A test of the commands needs ffmpeg, Tesseract and Whisper, which CI does not carry. The
>     synthetic sample's run is recorded on #3969's PR instead.
>
> **LSR4 (not reviewable): what no pattern reads is the owner's review.** No scan can find
> faces, other people spoken aloud, a record drawn as a picture, or a banner OCR misses. For
> every cut, the session renders a frame sheet (one frame a second) and reads it and the
> transcript before handing the cut over. The owner reviews it before upload (C1536). Tracked:
> #3969.
>
> **LSR5 (not reviewable): the known lines stay on the owner's computer.** The known-lines
> file is raw transcript: personal records, repo talk, possibly secrets. The session attached
> to the owner's folder builds it there, from the coordinating session's transcript, and reads
> it only from there. It is never committed, uploaded, or written to a session's own container.
> The repo holds only the code that reads it and synthetic fixtures. No diff can show where a
> session writes a file at run time, so it is held by the session's own conduct. Tracked: #3969.
