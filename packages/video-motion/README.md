# @some-ui/video-motion

The motion in my videos, drawn by [HyperFrames](https://github.com/heygen-com/hyperframes)
(Apache-2.0) rather than by code I write (HYPER, epic #2722). A composition is a folder
of plain HTML under `compositions/`, animated on a paused, seeked timeline. This
workspace renders one to a lossless clip, the same bytes every time, which
`@some-ui/video-render` treats as a scene's picture (HYPER2, #2725).

```sh
pnpm --filter @some-ui/video-motion motion prove sample
pnpm --filter @some-ui/video-motion motion render sample --out sample.mkv --variables v.json
pnpm --filter @some-ui/video-motion motion video <video folder> [--series <folder>] [--brand <folder>] [--prove]
```

- `prove` renders a composition `--runs` times (two unless given) and fails unless every
  clip is the same bytes, printing each one's sum and time. When two differ it names the
  frames that do and, for the first four, where: the box of the pixels that differ, how
  many, the largest change in a channel, how many the second run draws lighter, and the
  first few pixels in both runs' colours (`src/difference.ts`, #2739). A box over one
  element says something drew it differently; one over the whole frame, the capture.
- `video` renders a video folder's `cut-list.json` through `@some-ui/video-render` into
  `video.mp4` beside it, its composition scenes drawn here (`src/node.ts`, the renderer's
  `compositions` port). Each step is kept in the folder's `cache/`, so a retry draws only
  the scenes whose inputs changed; with `--prove` it is drawn twice from nothing and fails
  unless the bytes match. The series is `series/vertical` unless named:
  1080x1920 at 30 fps, the frame alone, for videos whose scenes are compositions.
  `sample/video` is a composition scene, then a card.
- While `prove`, `video`, `promo` and `walkthrough` work, they say where they are on stderr
  (#2793): each step as it begins (`video.mp4 run 2 of 2, scene 1 of 3`, `walking suspender-ledger`), the
  time so far, a rough time left once an earlier run gives one (said as an estimate), and a
  line at least every 15 s from the moment it starts. Nothing of it reaches stdout or a
  file, so what a command makes stays the same bytes. The lines come from `startProgress`
  in `@some-ui/core-utils`, shared by any command that runs long. `--quiet` leaves them out. A time
  left exists only for a later run of the same command (`prove`, or `--prove`): the kept
  steps make one command's time a poor guess at the next one's (C3041).

- `--brand` names home's brand folder (`/brand` in the render service): the series' music bed
  and sound kit are copied into the video's folder from it first (`placeBrandFiles` in
  `@some-ui/video-render/node`), and the renderer refuses any file whose sum isn't the
  series' pin.

- `walk <app> --sample <file> --out <folder>` replays an app's scripted walk (SFEED7a,
  #2736; WALK1, #3282) on a stage holding only the sample, driven step by step. It writes
  each step's screen as a snip and `walk.json`: each snip's time and each tap's place and
  time, on the walk's own timeline. A step is one of a closed set of actions (open, tap,
  type, dwell, scroll, pick a file, ask the app's own API for a sample record and the rest of
  `Action`), and a walk names its stage (C860, `src/walk/run.ts`):

  - **sandbox** (`src/walk/stage-sandbox.ts`): the app's own built pages, served from
    `http://sandbox.invalid` with every other request refused. Suspender Ledger's popup
    walks here (`src/walk/suspender-ledger.ts`); its stand-ins answer the popup's four
    reads from the sample.
  - **apk** (`src/walk/stage-apk.ts`): the debug APK on a booted emulator, its WebView
    driven by Playwright, each snip the whole screen. Jobs walks here
    (`src/walk/jobs.ts`), against the stand-in home answering its story sample
    (`apps/www/tests/walk/jobs-week.json`), and so does Rust Rounds
    (`src/walk/rust-rounds.ts`, #3476), on the snips' sample
    (`apps/mobile/snips/sample-routes.json`), the Monday the APK's snips show. Clock
    walks here too (`src/walk/clock.ts`, #3937): its records are the phone's own, so its
    sample is page storage (`apps/www/tests/walk/clock-morning.json`, a made-up Monday
    morning) that the walk seeds before the page's own scripts first read it
    (`Walk.storage`), never over what the page has kept since. All are run by
    `apps/mobile/walk/walk-apk.sh` inside Snips Capture's emulator.
  - **phone** (`src/walk/stage-phone.ts`, C2741): the Android app's own build
    (`apps/mobile`'s `build:web`) at the commit a guide speaks of, in Chromium at a phone's
    size, its native half (`src/walk/native-half.ts`) and home played by stand-ins on sample
    data. It needs no emulator, and shows nothing only Android draws (its settings, the home
    screen, a share sheet). A screen whose control asks a stand-in that has no answer is not
    one to film, nor is one that behaves otherwise in Chromium than on the phone: the guide
    says it instead. `walk phone` plays a journey the guide's episode writes (`some-ui.walk-sample/phone/1`, `src/walk/phone.ts`),
    never one kept here; `docs/conversation-essays.md`, "The look", says how one is made.
  - **A probe** (C2425, C2426): a walk that tests the app rather than films it. It may
    move the device's clock forward (`jump`), send the app to the background and back
    (`resume`), and read page storage after a step (`Step.reads`); it then leaves
    `evidence.json` beside its snips, each step's real elapsed time, device and page
    clocks, and what it read. Clock's time jump is one (`src/walk/clock-jump.ts`, on
    `apps/www/tests/walk/clock-projects.json`). Probes are named in walk-apk.sh's table
    but walked only by APK Walk Probe (`.github/workflows/apk-walk-probe.yml`,
    dispatch only), never by Snips Capture.
  - **Clock's whole day** (`src/walk/clock-day.ts`, C2428), the promo's walk, is walked the
    same way, from 06:30 on `apps/www/tests/walk/clock-day.json`. Two things are made up
    and named on every step that rests on them: the car's Bluetooth, played by a stand-in
    for the phone's car link under the app's own `lib/car-link/native.ts` (`src/walk/car.ts`,
    `Walk.car`, C2427), which sends the plugin's "edge" each time a stretch opens or ends,
    as the phone's receiver does (WALK15), and the home network (`network`, the stand-in
    home's `/away`). A
    step can pick a native select's option by its words (`select`). Its words are
    `apps/www/tests/walk/clock-day-walkthrough.json`, fitted to the run's frames before a
    render.
  - **In an app theme** (C1925, C1927): `motion walk`, `motion promo` and
    `motion walkthrough` take `--theme <app theme>`. A promo or walkthrough is then drawn
    in that theme's own palette (`src/theme-palette.ts`: ground, ink, accent and accent
    ink from its `--background`, `--foreground`, `--primary` and `--primary-foreground`).
    A walk's stage is told the theme's light or dark, and our app opens in the theme. A
    Grafana walk refuses it. The landing's light and dark media are drawn this way, in
    Mochi and in Mochi Night.
  - **grafana** (`src/walk/stage-grafana.ts`): a throwaway Grafana, each page opened at one
    size, dark, in UTC, over the sample week (`WEEK`). A page is a single panel (`/d-solo/`),
    or a whole dashboard in kiosk that names one of its rows (`walk-row`, `ROW_PARAM`): the
    stage opens the row if collapsed, grows the screen down to it so its panels mount, and
    shoots just that row. It holds no key: the Grafana lets an anonymous Viewer read. Every
    request is fetched by the stage: another origin is refused, a redirect fails the walk
    (one to the login page would be photographed), service workers and sockets are blocked,
    and a panel (on a row, one of its own) that draws "no data" fails it. Grafana's own Inter
    is given to every page before its scripts run, and every pixel is drawn on the CPU, so
    the same telemetry gives the same bytes. `scripts/dashboards-on-sample.sh <server
    checkout> <out>` builds that Grafana on any machine with docker: paulgsc/server's jsonnet
    compiled by the dashboard-builder image its release pins, a Prometheus loaded with one
    made-up week (`src/walk/dashboard-telemetry.ts`, written by `motion dashboards-sample`),
    both images pinned by the same release. It then walks `home-server` (each grouping's two
    panels, a phone's faces), `home-server-rows` (each grouping's whole row, made for a wide
    screen)
    and `home-cores` (the CPU panel), from `src/walk/home-dashboards.ts`'s
    `SERVER_GROUPINGS`. Site Assets' `dashboards` job runs it for the landing's server episode
    and cores gap (the owner on #3401, 2026-11-23 and 2026-11-24: never home's own numbers;
    a scene is one grouping). A step may `visit` another page of the stage's own origin.

  A walk can also be given a microphone (`src/walk/microphone.ts`, WALK3): the page's
  audio `getUserMedia` answers a canned clip, so the app's own recorder records it.

  `promo-feature` draws a walk's screens at their own pixels, made smaller only where
  they would not fit above the caption: a popup's walk at full size, an APK walk's whole
  9:16 screen at 1320 px tall, about seven tenths of the frame's width, its caption just
  below it (the owner, 2026-11-21: the phone at three-quarter size, the caption below).

- `walkthrough <words.json> --walk <walk folder> --out <folder> [--home <weekly.json>] [--takes <folder> | --speaker <url>] [--brand <folder>] [--prove]`
  makes an app's walkthrough (WALK4, #3282): the promo with chapters. The words
  (`some-ui.walkthrough/1`, `src/walkthrough.ts`) give a caption per screen and the stops,
  each from a screen of the walk; the cut list is the promo's opening, then per stop a
  chapter card (`walk-chapter`) and that stop's screens in `promo-feature`, then the
  promo's close. It takes a walk already made, since an APK walk needs the emulator:
  Snips Capture's `walks-<run>` artifact holds `jobs/` and `rust-rounds/`. Jobs' words are
  `apps/www/tests/walk/jobs-walkthrough.json`.

  Voiced (WALK5, #3337; the owner's call C945). It writes `lines.json`, every line home's
  Kokoro says: each stop says its own `narration` from the words (part promo, part mission:
  what the screen can't show), never its captions, and the chapter cards stay silent. With
  `--home` (home's weekly read, `GET /app-events/weeks/:week`; mapped onto the registry by
  `frictionOf` and kept as `friction.json`), each stop then says what real use shows of it,
  its card shows the same, and the last stop names the modules nobody opens, with a card
  before the close (#3338). With `--takes` (the folder the lines were said into: `<file>.wav`
  and `<file>.json`, `{ms, words, said}`; a take whose `said` is another line is refused), each stop's lines are laid back to back a breath apart
  into `<shot>.wav`, and its screens are stretched by one factor until they hold them (C1000).
  With `--speaker <url>` instead (home's Kokoro, as `http://kokoro:8880`), it says `lines.json`
  itself into `<out>/takes`, each take kept in that folder's step cache, as the recorders do
  (`@some-ui/video-render/node`'s `sayLines`).

- `promo <release folder> --out <folder> [--brand <folder>] [--prove]` makes a release's promo (HYPER3,
  #2726): the folder's `release.json` (`some-ui.promo/1`, the words a session writes) and
  `sample.json` (the walk's), from paulgsc/testing's `promo/<app>/<version>/`. It walks
  the app into `<out>`, writes a cut list of three composition scenes (`promo-hook`, the
  walk's screens in `promo-feature`, `promo-close`; `src/promo.ts`) and renders it as
  `video` does. The release's version must be the built app's, and the fill needs one
  caption per screen; each line is held to what fits its place in the frame. It pins
  `series/vertical` version 2, which names the sound kit (HYPER4, #2727): a whoosh as the
  hook leaves, a pop as the frame opens, a click on each tap, a whoosh as the feature
  leaves and a ding as the close's mark comes in. So it needs `--brand`, whose `sounds/` holds
  the kit `render sounds --out <brand>/sounds` writes (`@some-ui/video-render`'s `cues.ts`).

## A screen, zoomed to its parts

`screen-zoom` (RR31, #3288; calls C795, C796) shows one photographed screen whole, eases in
to each region it is given in turn, a ring on it, and back out. The screen and its regions
come from a `some-ui.screens/1` record (`@some-ui/video-render`'s `screen.ts`): the Rust
essay's capture photographs the phone's own ticket cards from the owner's week, and any
other capture may photograph a screen whose parts carry `data-region`. `zoomPicture` in
`@some-ui/video-render` turns a record and a list of region names into the composition
picture any cut list can place, with the picture in its files. It fits any frame and keeps
`foot` of the frame's height clear for captions.

`sample/zoom` is one: a mock Rust Rounds card on sample data (not the app's own drawing),
zoomed to its question, its code and rustc's error, in the vertical series.

CI runs `prove`, `video` (on `sample/video` and `sample/zoom`) and `promo` on every change here (`pr.yml`, "HyperFrames renders the
same bytes twice"). They need `ffmpeg` on `PATH` and Playwright's Chromium **headless shell**:
found under `PLAYWRIGHT_BROWSERS_PATH` or Playwright's cache, or named with `--chrome`
(`src/browser.ts`). The full Chrome is refused (see "The pins, and why").

## Objects that go through each other, in a Blender scene

`blender/pass_through.py` (C3230) lists every pair of objects in a Blender scene that cut through
each other, or lie one wholly inside the other. It draws nothing: for each picture of a range, and
the moments between two, it takes the moved shapes and computes. The same scene gives the same
file.

```sh
python3.13 -m venv ~/scratch/blender && ~/scratch/blender/bin/pip install bpy==5.3.1
~/scratch/blender/bin/python packages/video-motion/blender/pass_through.py scene.blend \
  --from 1 --to 180 --rules rules.json --out result.json [--between 1]
```

Install Blender in a folder outside the checkout (about 430 MB). It is GPL-3.0 and this repository
is MIT, so it is never in `package.json`, a lockfile or a published image (C3131).

The scene is a `.blend` file, whose own scripts are run, or a Python file that builds it. That
file may define `put(i)`, which moves the scene to picture `i` (`i` is a fraction between two
pictures); without it, the scene's own animation is played. `--between` is how many moments are
tested between two pictures. It exits with 0 when nothing is left, 1 when something is, and 2 when
it couldn't check.

What may touch is named in the rules, each with its reason. A name is a pattern (`re.search`) over
the object's path from its topmost parent, such as `figure/arm/hand`:

```json
{
  "notSolid": [{ "name": "steam", "why": "steam is air" }],
  "allowed": [
    {
      "a": "^cup",
      "b": "^table",
      "by": 0.01,
      "why": "it stands there",
      "scenes": ["kitchen"]
    }
  ]
}
```

- **`allowed`** means: moved by `by` in one of 26 directions, `a` and `b` come apart. A cup on a table
  does; a long rod through a wall doesn't, however thin the wall. Keep `by` well under the
  thickness of both: a nail shorter than `by` comes out of the wall too. An excused pair where one
  is thinner than twice `by` is printed with "LOOK". Touching counts as a cut, so what stands on
  something needs an allowance. `scenes`, the scene's file name without its ending, may be left
  out.
- Every pair is tested at every moment, moving or not, so nothing has to be named to be tested.
- Everything excused is printed with its reason, and so is a rule nothing used.

For each pair it gives the first and last picture, the length across the cut, about how large the part
the camera sees is in pixels (0 is hidden), and the worst picture.

What it can't find, or only says:

- **Parts of one thing** (the same topmost parent) aren't tested against each other. It says how many
  each has, and stops when everything has the same one. The copies an object draws (particles,
  instances) are parts of it.
- **Something fast** can pass a thin thing between two moments. It warns "not tested finely enough"
  when that may have happened, and then `--between` should be higher. It takes the
  way between two moments to be straight and each object to move as one, so a fast turn, or one
  part of a mesh that moves while the rest stands still (a hand of a one-mesh figure), can escape
  it or be warned about for nothing. Raise `--between` for those.
- **"LOOK" goes by the whole object**, so a thin part of a thick one (a table's top on its legs, a
  bowl's wall) isn't marked. Keep `by` small there.
- **A collection hidden in one place and shown in another**, both inside one instance, can be left
  out.
- **Inside an open shape** (an edge with one face, as a sheet or a glass with no thickness) can't
  be told, so the pair is listed as "inside not tested".
- **Two flat sheets in exactly one plane** count as apart.
- **Faces that point the wrong way** in part of a shape can make something beside it read as
  "inside".
- **Glass hides what is behind it** when it says what the camera sees, unless it is `notSolid`.
- Hair, points, volumes and drawn strokes aren't read, nor is a material's displacement. It names
  the ones it leaves out, but not the displacement. Only the scene's active view layer is read.

`blender/pass_through_test.py` holds the cases it must get right. No job on GitHub has Blender, so
CI doesn't run it: run it by hand with the same Python when you change the check.

## The pins, and why

`src/pin.ts` holds every one, and its test holds them.

- **`hyperframes` is exactly `0.9.22`.** It releases about daily and is pre-1.0, so a range
  would change the frames with no commit. A bump is a change of its own, proven
  twice-equal again with `motion prove`, here and on home.
- **One worker, `--low-memory-mode`, no GPU.** Home's `render` service has 4 GB and 2 CPUs
  (paulgsc/server `infra/compose/call-render.yml`). Each worker is a Chrome of about
  256 MB, and HyperFrames' own low-memory check reads the host's RAM, not the container's,
  so the mode is set (`PRODUCER_LOW_MEMORY_MODE` too), never detected. Without a GPU,
  Chrome draws with SwiftShader.
- **Telemetry off:** `HYPERFRAMES_NO_TELEMETRY=1` and `DO_NOT_TRACK=1` on every run.
- **Frames, then our ffmpeg.** HyperFrames' own MP4 is not the same bytes twice (measured on
  0.9.22: the PNG frames matched, the MP4s did not), so it writes PNG frames and the clip
  is encoded here: FFV1, RGB, one thread, bit-exact, as the renderer's VR1 does each step.
- **Playwright's headless shell, every tile rastered whole, drawn only once raster is done.**
  Not HyperFrames' `render --docker` image: the browser is Playwright's, as the recorders'
  is (home's image, CI's nix shell). HyperFrames starts it through a wrapper adding
  Chrome's own switches (`DRAW_FLAGS` in `src/pin.ts`), since it takes none of ours:

  - `--disable-partial-raster`: with partial raster, a reused tile is redrawn only inside
    what changed, and antialiased edge pixels just outside it can keep the frame before's
    (measured here: it changes a few edge pixels of the moving mark). A guard, not the
    cause of #2739, which was layer demotion ("Writing a composition").
  - `--run-all-compositor-stages-before-draw` and two more, which HyperFrames adds only
    for its BeginFrame capture, not for the screenshots `--low-memory-mode` takes, so a
    screenshot never catches a tile mid-raster.

  The wrapper is written into the render's work folder and run once with `--version`
  first, so a drive mounted `noexec` fails with a reason. The full Chrome never draws a
  frame with the second, so it is refused. The headless
  shell's revision is the environment's (home's image, CI's flake; the newest found),
  which is why bytes match per machine.

- **Strict:** a lint error, an undeclared variable or unready media fails the render.
- **No network.** Every font is vendored by the lockfile (`src/fonts.ts`, `@fontsource/*`,
  OFL) and copied in beside the composition. A font HyperFrames reached the network for
  fails the render, since home's render network reaches nothing.
- **Its temporary files on the work drive.** HyperFrames refuses to start with home's 1 GB
  `/tmp` (a RAM disk, counted against the render's memory), so `TMPDIR` is the work folder.

Measured on home's image and limits (Playwright 1.62.1-noble, Ubuntu noble's ffmpeg,
`--memory 4g --cpus 2 --network none`, uid 10000, read-only root), 2026-11-08: the sample
(2 s, 60 frames) took 9.4 s a run, the same bytes three times (`a9c7b986…`), and the
container peaked at 576 MB. Bytes match per machine, not across machines: another
Chromium or CPU draws its own.

## Writing a composition

- **What a render copies in beside it:** `lib/` (`compositions/_lib`, what they share), the brand's
  mark as `brand/mark.svg` (`packages/some-styles/brand/favicon.svg`), the fonts under
  `fonts/`, and the files a cut list names under `assets/`. A scene's length is set on the
  root's `data-duration`, and its size must be the video's frame, unless the root is marked
  `data-fit-frame`: then the runner sets its `data-width` and `data-height` to the frame, and
  its CSS sizes everything in `%` and `vmin`.
- **Paint the ground on the root.** HyperFrames captures the page with no background, so
  anything see-through over `body`'s colour loses its blend.
- **Name nothing at the top level of a script after a `window` property** (`top`, `name`,
  `status`): the page throws and draws nothing.

- **Motion through `lib/motion.js`'s `track`, nothing else.** Each frame's styles are set
  from its time when HyperFrames seeks to it, so no animation runs on a timeline of the
  browser's own: CSS keyframes and the Web Animations API, seeked by HyperFrames, gave two
  sums on one CI machine (#2737). The root is marked `data-no-timeline`. `track` also puts each element it moves on a layer of
  its own for the whole scene (`will-change: transform, opacity`): Chrome otherwise moves a
  still element back into the page's layer at a moment that depends on timing, and the two
  draw its edges differently (#2739). Not GSAP, whose
  licence is not open source (ask #2723), though most of the catalogue animates with it.
- **Android only:** the catalogue's iPhone, macOS and App Store blocks fail
  `pnpm check:android-only`; use `device-frame-stage` and a Google Play badge.
- **No clock, no unseeded randomness, no fetch.** Every string and colour is a variable
  (`data-composition-variables`), read with `window.__hyperframes.getVariables()`.

## The brand's open and close

Every version is kept (HYPER5, #2728). A version is one composition, `compositions/brand-v<n>`:

- `part` (`open` or `close`, an `enum` HyperFrames itself holds to) picks which it draws;
- it fits any frame (`data-fit-frame`), so the call's 16:9 and a vertical share it;
- `theme`, one of the app's themes, picks the mark's colours. The mark is the app's own, from
  the code (`@some-ui/styles`' `brand/mark`): the runner writes it as `mark.svg` in that
  theme at render time (`src/mark.ts`), and gives the theme's ground as `ground` unless the
  cut list sets one. So the mark follows the code, and the template names its theme
  (`brand.theme`, `markThemeOf`; ask #2674).

`src/brand.ts` pins each version's files by sha256, and its test fails if a released version
is edited: a version freezes its motion, and a new motion is a new folder and a new entry there.
Version 1 is the still mochi, drawn in with a small overshoot and out with a shrink. What
the versions share, `lib/motion.js`, isn't pinned: a change there must keep what `track`
draws for the keys a version uses. The step cache's pin covers every theme's mark, so a retuned
theme draws again.
