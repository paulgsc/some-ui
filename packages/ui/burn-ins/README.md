# @some-ui/burn-ins

What code draws into every video (STUDIO ST15, #2273): the subtitles, the
Build Journal shorts' headline and card, the authorship mark (ST16, #2274),
and Game Week Bites' cards (GWB12, #2086). A video's takes, footage and
backgrounds are throwaway and stay in Drive or on home; these are generic,
drawn the same way into every video, and only their data changes per video. Web only (`someUi.audience: "web"`);
`apps/www` serves the preview at `/burn-ins` (and `/captions`, its old
address) through the web surface's door.

## What it is

A burn-in is a kind (`captions`, `headline`, `card`, `authorship`,
`game-card`, `preview-mark`, `status-badge`, `terminal`, `cheat-sheet`, `legend`, `rule`, `flow`, `bars`, `quiz`, `host`, `title-bar`, `disclosure`), a named design and one video's params, which the cut list
carries. `src/lib/burn-in.ts` holds the contract and says why it is the way
it is; each module's header does the same for its part:

- `src/lib/geometry.ts`: the frames, and each one's safe area and regions.
  A burn-in is drawn into the 9:16 short (1080x1920: Playoff Delta, the
  Build Journal shorts) or the 16:9 video (1920x1080: the weekly call), and
  any other frame is refused (SFEED11, #2707). Each kind lays itself out from
  the regions of its frame. The 16:9 frame's body is shorter, so a card that
  fits the short can be refused there, with the reason. A frame is arranged
  in one of a closed family of layouts, one per scene state (PDIP2, #3668):
  `cards`, every video's before it, and in the 16:9 video a conversation
  essay's `sideline-talk`, `sideline-card` and `sideline-moment`, the Ember
  stage's `ember`, `beside`, a guide's phone with its captions next to
  it (C2742), and `cast-cards`, a full card with a place for a character who
  points at it at either end of the captions under it (C2967). A kind
  draws in the layouts `REGIONS_OF` names for it; a region's name keeps one
  box in every layout of a frame, so a burn-in over the whole video never
  moves between scenes, and `src/lib/clash.ts` compares by name.
- `src/lib/text.ts`, `src/lib/advances.ts`: text set by the font's own
  advance widths, subtitles' lines included.
- `src/lib/themes/`: a video's whole look, as one value in the typed list
  `VIDEO_THEMES`, over content that never reads which one is on (C3126). Every
  part is required, so a theme that leaves one out does not compile. A season
  (`SEASONS`) is a second value over any theme, or none. No stage draws them
  yet: they wait for the essay in #4614.
- `src/lib/captions/`: the subtitles (GWB11, #2085), every feed's captions
  (SFEED11, #2707), and `captionSpace`, the band a stage leaves for them.
  In a sideline layout they sit in its own `captions` band (PDIP2). The
  `sideline` look names who says each line on a chip in whose colour
  (`src/lib/whose.ts`, shared with the disclosure), shows words still to
  come dim, and tints a said word by the feeling its notes carry most.
- `src/lib/journal.ts`: the Build Journal headline and card, design `v1`.
- `src/lib/authorship.ts`: whose idea and whose hands, design `cells-v1`:
  an intro and an end card over the bare cards that open and close the
  video, and the mark in the gutter beside the picture between them. Its
  params come only from `@some-ui/video-render`'s `authorshipParams`.
- `src/lib/authorship-link.ts`, `src/components/authorship-record`: the link
  end cards printed until 2026-12-29 (C3057), one character a scene, and the
  page it opens, `/authorship?r=…`, which draws the mark's key and that
  video's record from the link alone and keeps nothing. New videos print no
  address; the page stays for the ones already out.
- `src/lib/game-card.ts`: Game Week Bites' cards (GWB12), design `gridiron-v1`.
- `src/lib/preview-mark.ts`: the mark on every frame of a template's preview
  (SFEED12, #2757), design `plate-v1`, in the frame's foot: under the band
  captions are drawn in, where a stage draws nothing. Only a preview's cut
  carries it (`@some-ui/video-render`'s `previewOf`), never an episode's.
- `src/lib/badge.ts`: the status badge (CARDS1, #2466), design `badge-v1`:
  five states of a claim on screen, each a glyph drawn from paths, which spells out its
  definition at its first appearance in a video. The first card kinds (epic
  CARDS, #2465) draw it beside their lines.
- `src/lib/cards.ts`: what the cards share: a kicker and title in the
  header, items that appear one at a time, each with its badge, the
  values rule, which refuses text that gives a name a value, and the stamp
  (CARDS4, #2469), `as of <repo>@<commit> · <date>` at the foot of every
  card's body, which the cut list writes once for every card.
- `src/lib/terminal.ts`: the terminal card (CARDS2, #2467), design
  `terminal-v1`: a window of lines in the cards' monospace
  (`src/lib/mono.ts`); and `terminal-v2` (#3476), the same window with each
  command typed a character at a time behind a cursor, every line at the
  time v1 gives it, refusing a line that would appear while a command is
  still typing (C1425).
- `src/lib/cheat-sheet.ts`: the cheat-sheet card (CARDS3, #2468), design
  `sheet-v1`: a row per task with its badge, command and note; the task
  above the command where the two don't fit side by side.
- `src/lib/legend.ts`, `src/lib/rule.ts`: the legend card (`legend-v1`),
  the five badges beside what they mean, and the rule card (`rule-v1`),
  how far to trust a card as it ages, as three lines of algebra whose ∩
  and ⇒, which the monospace lacks, are drawn as shapes (CARDS4, #2469).
- `src/lib/flow.ts`: the flow card (CARDS5, #2470), design `flow-v1`: two
  to five steps joined by drawn arrows, side by side in the 16:9 video and
  stacked in the short.
- `src/lib/bars.ts`: the chart card, design `bars-v1`: one to eight rows,
  each a bar stacked from up to four parts in the dataviz palette's fixed
  order, with a legend and an axis, a row at a time (#3387).
- `src/lib/quiz.ts`: the quiz card (QF4, #4473), design `quiz-v1`: a question
  with lettered choices and its code. It is asking, or, once it names the
  right choice, answered: the answer and the pick marked in words, each
  choice's reason under it, and what settled it.
- `src/lib/host.ts`: the host (HOST1, #3522), design `cast-v1`: Tin Bird
  or Mochi over the card, beat by beat. Its closed unions (each
  character's emotions and ceremonies, the shots, the placements) and its
  seeded drawing live beside the cast in `@some-ui/styles/brand/host`,
  where the phone reads them too; this kind checks a cut list's beats
  against them. It claims no region: it floats over the safe area and covers
  what it covers (C1485), so it never clashes with another kind. On a
  conversation essay's sideline (PDIP2) a host is one character on its
  own side, Mochi on the left and Tin Bird on the right, and claims that
  region; a card's panel covers the left sideline, so Mochi isn't drawn in
  `sideline-card`. In `cast-cards` it stands the same way by the captions,
  always a long shot, to point at the card (C2967).
- `src/lib/title-bar.ts`: the title bar (PDIP2, #3668), design
  `sideline-v1`: a conversation essay's title, section and tally chips
  across the top of every sideline scene, changing at the moments its
  params name.
- `src/lib/disclosure.ts`: the disclosure (PDIP2), design `lower-third-v1`:
  who made what, a line for the owner's part and one for the agent's, in
  the sideline's lower third above the captions.
- `src/runtime/record.ts`, `src/components/record`: the recording protocol.
- `src/components/preview`, `src/components/stage`: the preview page.

## Recording

`apps/www/tests/record/burn-ins.ts` fills the renderer's `recordBurnIn`
port: it opens `/burn-ins?record` in a headless browser at the size of the
video's frame, and for each frame seeks to its exact time and captures the
picture with transparency, only when it changed, into a lossless `.mov`
the renderer lays over the video. With it, a video renders with its burn-ins:

```sh
pnpm --filter www build
pnpm --filter www record:short <video folder> --series <series folder>
```

The font is Barlow Condensed (SIL Open Font License 1.1), free to embed in
video, which the host page loads in the weights 600 and 800, and the cards'
monospace is JetBrains Mono (the same licence) in weight 500.

## Word timings

Captions need each word's start and end. A voiced feed (the weekly call,
Playoff Delta) has them from home's speaker (`/timed`), and the renderer
(`@some-ui/video-render`) draws each scene's captions from its take's words,
a scene at a time. Words from my own takes need home's transcriber
(whisper.cpp's per-word times), which the owner approved keeping
(2026-10-26, confirmed 2026-10-29; the shape is on GWB11, #2085).

## A caption look sent from Studio

The phone's Studio sets a template's caption look on its Templates page and sends it as a new
GitHub issue holding the look in one ` ```json caption-look ` block (SFEED11, #2707; www's
`lib/caption-look`). The look is code, so a session lands it:

1. Add the block's look to `THEMES` (`src/lib/captions/theme.ts`) under a new id in
   `THEME_IDS`. Leave the look it changed from as it is: videos already made name it.
2. Pin a new version of the series that names the old look
   (`packages/video-render/src/sample/series/<series>/v<n+1>.json`), its `designs.captions`
   naming the new id, and move `packages/video-render/src/templates.ts`'s import of it to that
   version (its test fails until both agree). Check that the recorder for that feed writes the
   new series version into its cut list, so the next render draws it.
3. Close the issue with the PR.

Studio's preview is one still line drawn from the look's values. The first render on home in a
new look is the one to watch.
