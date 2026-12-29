# @some-ui/video-render

The one renderer for my videos: Studio's (epic #2248, story ST1 #2249) and
Game Week Bites' shorts (#2074), run in a session today and on home by
GWB10's worker (#2084) later. A cut list goes in; an MP4 and the time of
every scene come out, the same bytes each time for the same inputs and
ffmpeg.

It applies no judgement: every duration is a number someone wrote, every
look is a plan or an override. Before ffmpeg runs, it refuses a cut list
with every reason it can't be drawn as written: a file missing or too
short, or a background, music bed or sound that changed since it was
chosen.

## What is here

Each module's header says why it is the way it is.

- `src/vocabulary.ts`: everything the renderer can draw, as schemas.
- `src/plans.ts`, `src/words.ts`: the Look and Voice plans, and every word
  the phone shows for them.
- `src/cut-list.ts`, `src/series.ts`: cut list v2, and a series (ST11): a
  folder of versions, `v1.json`, `v2.json`, …, which a video pins one of and
  which names the design each burn-in kind is drawn in. The first three are
  sampled in `src/sample/series/` (a Build Journal short, a long episode,
  a cheat sheet); their real content stays in Drive. A version may
  carry an `intro` and an `outro` (a card or a checked still, with its
  burn-ins), which the renderer adds to every video pinning it
  (`withSeries`): just inside the authorship mark's bare cards, so the mark
  still opens and closes the video and its record counts them as an
  agent's, drawn by code. `review.json` lists only the video's own scenes,
  so no note is pinned to the series'.
- `src/format.ts`, `src/episode.ts`: a show (SHOW, #2525) is a series plus
  a format, the ordered scenes every episode has (name, picture source,
  hold, when left out), versioned as a series is (`readFormat`). An episode
  is a format applied to one period's data, pinned to its show's name,
  format, period and the data's sum.
  Only tests write and read an episode file (`src/episode-file.ts`, on
  `./testing`); Studio keeps the pins of the episodes a phone holds
  (`src/episode.ts`). A voiced episode's stills come from `src/stills.ts`,
  each scene's take marked with the speech model that said it (`speaker`).
- `src/call.ts`: the weekly call (ST29's first template): the agents'
  stand-up for the owner, the same sections every week (the week, the
  ledger's board, where each epic is, what landed in batches, gray-area
  calls, calls made without the owner, what waits on the owner, the close),
  filled from one week's data (`CallWeekSchema`). Its format repeats a
  scene once per item, which a format now may (`repeat`), and is pinned
  under `src/templates/conference-call/`, beside its sample week; its
  series is sampled in `src/sample/series/conference-call/`. `callScenes`
  gives the scenes in order, each ask with the id a reply names.
- `src/essay.ts`: the Rust Rounds essay (RR15, #2690), the second template
  beside the call and drawn in its series: after a week's deadline, each
  ticket's question, the owner's take or silence, a best fit, the two side
  by side on SOLO's whole scale, and two deep dives, then the weeks and next
  week, from one essay's data (`EssaySchema`, `some-ui.rust-essay/1`). Its
  format is pinned under `src/templates/rust-essay/`, beside its sample
  essay. `essay.ts` keeps that versioned schema, its parsing and the
  sample; its pure readings and shared problem checks are `src/essay-reads.ts`,
  its speakers and voices `src/essay-voices.ts`, and its scenes
  `src/essay-scenes.ts`, where `essayScenes` gives them in order, a group
  per ticket. www's `/essay` stage draws it in template A, the call's two
  bubbles. `essayCutList` lays a recording on a timeline (RR16, #2691): the
  tutor in the voice its version gives each chapter (`essaySceneVoices`,
  C840), each answer the owner's own take, played whole and named as
  theirs, not the speaker's; www's `record:essay` records it.
- `src/clip.ts`: clips (SFEED7), what a user-facing change built, kept in
  `paulgsc/testing`'s `clips/` and listed for Studio's Library. A walked side
  is `motion walk`'s own folder. `render clip-check <folder>` checks it
  before it is pushed.
- `src/session-note.ts`: a session's note (SFEED9, #2753), what its agent
  distills before archiving it, kept in `paulgsc/testing`'s `sessions/` and
  read by the weekly call's routine. `render session-check <folder>` checks
  the folder before it is pushed.
- `src/templates.ts`: every template Studio lists (SFEED1, #2731), each
  the newest version pinned under `src/templates/<id>/`, the Rust Rounds
  essay's included (`src/essay.ts`).
- `src/synth.ts`, `src/music-bed.ts`: the sounds we make ourselves
  (#2673); `render music-bed --out <file>.wav` writes the music bed.
- `src/storyboard.ts`: a template's storyboard (SFEED3, #2744), every frame
  of one episode drawn from its sample before the fill, the fill's words
  left as bars. Each is pinned as `storyboard.json` beside its formats,
  since the phone can't carry the code that makes it (the call's
  `callStoryboard`), and that code's test
  holds the pin to it.
- `src/preview.ts`: a template's preview, its sample cut to 15–30 s (SFEED12,
  #2757).
- `src/resolve.ts`, `src/timing.ts`: each lever from the layer that sets
  it; each scene placed in whole frames.
- `src/plan.ts`: the ffmpeg calls, as data. `src/render.ts` runs them over
  ports; `src/node.ts` gives it ffmpeg and the file system.
- `src/steps.ts`: who owns each step of making a video, now and by when
  (ST10, #2258); its test holds the rules for moving one.
- `src/heard.ts`, `src/hearings.ts`: a take's words as heard, numbers
  however written, and its two hearings lined up (ST25, #2323).
- `src/authorship.ts`: whose idea and whose hands each scene shows (ST16,
  #2274), read from each scene's `idea`, its voice, who said its take
  (`speaker`: a speech model's take is never the owner's) and the step
  table. A
  video carries the mark as a video-wide `authorship` burn-in with no
  params, between a bare card first and last; the renderer writes its
  params from the scenes.
- `src/badges.ts`: which status badges (CARDS1, #2466) the video showed
  before each scene, written into each scene's burn-in that shows one, so a
  badge spells itself out at its first appearance in the video only.
- `src/stamp.ts`: the cut list's `stamp` (CARDS4, #2469), the commits its
  cards were checked against and the day, given to every card, so no card
  carries its own.
- `src/cards-essay.ts`: a cards essay (CARDS7, #2979), a cut list of cards
  alone that home renders as it renders the call: its key, its index in
  `paulgsc/testing`'s `cards/`, and `render cards-check`. A session writes
  the cut list (`CARDS-ROUTINE.md`), and code and home do the rest.
- `src/timeline-v1.ts`: the build-journal skill's `timeline.json` shorts as
  cut list v2.
- `src/cli-files.ts`, `src/cli-timeline.ts`, `src/cli-clones.ts` and
  `src/cli-call-facts.ts`: what the command reads, by job: its input files, a
  v1 short's timeline for `from-timeline`, the clones behind `cards-check`
  and `cards-stale`, and the GitHub searches behind `call-facts`.
- `src/cli.ts`: the command, and its usage:

```sh
pnpm --filter @some-ui/video-render render <video folder> --series <series folder>
```

A render, `call-facts` and www's episode recorders (`record:call`,
`record:cards`, `record:conversation`, `record:conversation-script`, `record:essay`, `record:report`,
`record:preview`, `record:short`) say where they are on stderr as they go
(`src/command-progress.ts`, #2793): each step of how many, the time so far, and
a line at least every 15 s. `--quiet` leaves that out; what a command makes and
prints on stdout is the same either way.

Needs `ffmpeg` and `ffprobe` on `PATH`; the repo's nix shells carry them
(`nix/video`).

## A mark's theme sent from Studio

The phone's Studio shows a template's mark in every theme of the app's on that template's page
and sends the one chosen as a new GitHub issue holding it in one ` ```json mark-theme ` block
(SFEED14, #2766; www's `lib/mark-theme`). A template's shape is built in code, and its pinned
file is held equal to what the code builds, so a session lands it:

1. In the code that builds the template's shape (`shapeOf` in `src/call.ts`), make the next version set `brand.theme` to the
   theme, keeping the scenes' `theme` as it was (`inTheme` sets both). Leave every earlier
   version as it builds now: videos already made pin it.
2. Move the template to that version (`CALL_VERSION`, or `FORMAT_VERSION`), pin it as the code
   builds it (`src/templates/<id>/v<n+1>.json`; each one's test fails until the two agree), and
   move `src/templates.ts`'s import to it. The call then refuses a folder whose newest week was
   written for the old version until a week is written for the new one, as every version did.
3. Close the issue with the PR.

## Compositions, a scene's picture

A scene's picture may be a HyperFrames composition (HYPER2, #2725): `{ kind:
"composition", ref, variables, files }`, one of `@some-ui/video-motion`'s by its folder's
name, its inputs, and the files in the video's folder it reads. The renderer draws it
through the `compositions` port, just before the scene's segment, and lays the scene's
captions over it; `@some-ui/video-motion`'s `motion video` fills the port.

`src/zoom.ts`'s `zoomPicture` makes one from a `some-ui.screens/1` record (`src/screen.ts`):
`screen-zoom` on one screen, zoomed to the regions named, in order (RR31, #3288). The Rust
essay's question scenes use it once `record:essay --week-file` has photographed the week's
cards: the ticket's question, each speak-to point, the program and rustc's first two
diagnostics (`essayZoomRefs`, C797). Without the cards the essay renders as before. A cards
essay places one through a screen of the app (`src/snip.ts`, SNIPS4; C818), zoomed or whole.
`src/sample/videos/phone-card` is one, on a mock Rust Rounds card handed as `snips/`; like
any essay with a screen it is drawn only by `record:cards --snips`, never by `render` on its
folder alone.

## Captions, a scene at a time

A video asks for captions with one burn-in over the whole video, kind
`captions` and nothing written for it (SFEED11, #2707): the renderer draws
each scene's from the words heard in its take, in the look the video or its
series names (`designs.captions`). Each scene's captions are recorded as
their own burn-in, as long as the scene shows before the next starts, kept
in the step cache under what they draw (the look, the words and their
times, the frames and the frame: `withCachedBurnIns`), and laid over that
scene's segment before the join (`planSegment`). No step holds more than
one scene's frames, so a long video costs more time, never more memory, and
a retry records only the scenes whose words changed.

## Not yet

- **Burn-ins** (headlines, captions, cards, the authorship mark) are drawn
  by `@some-ui/burn-ins` (ST15, #2273) and recorded through
  `Ports.recordBurnIn`, which `apps/www`'s `record:short` fills from the
  built app (`pnpm --filter www record:short <folder> --series <folder>`).
  This package's own CLI has no browser, so it still renders burn-ins only
  left out (`--without-burn-ins`).
- **`fromRenderPack`**, GWB9's render pack (#2083) as a cut list, waits on
  that pack's shape, and with it B-roll by library id (GWB12, #2086).
