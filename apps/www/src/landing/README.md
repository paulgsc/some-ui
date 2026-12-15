# The public site

GitHub Pages serves a static CV at https://paulgsc.github.io/some-ui/ (PAGES, #3401;
C1055). It is a landing, the résumé's pages, `/authorship` and a 404 page, with no app.
The landing reads whole with no script. Its one script, `enhance.ts` (C1422), adds
the desktop workspace, the phone's deck, and in-place media.
`render.ts` draws the landing at build time from the résumé's data and `words.ts`, and
`apps/www/render-public-site.ts` writes the pages for `vite.config.ts`'s `publicSite` to
fill.

The landing's clips and stills are never committed (C1059). Their producer workflows
(Site Assets, Snips Capture) upload them as `site-assets-<kind>-<sha>` artifacts, and
`apps/www/scripts/fetch-site-media.sh` puts the newest of each kind where the build looks.
A slot with no media draws its placeholder.

## The features

The page leads with the work (#3792, C1919-C1921). Under "What I built and use every day",
each feature (`words.ts`, `features`) is one project shown as evidence: one sharp still
in its own shape, captioned as sample data, its claim in two lines that stay put, and
what a reader can open to check it. What it offers is one family (`FeatureAction`): a
`proof`, a permalink to one commit's lines on GitHub, or a `demo`, a clip by key. The
Rust service leads, its claim taken from the résumé and its proof the test that holds
it. The Android app opens on a still of the interview week and that chapter's cut, the button
saying the cut's own length, read from its file when the site is built: with
no script the demo is a link the browser plays with its own controls; with it,
`enhance.ts` plays the clip in place of the still, with controls. A demo the build has
no clip for is left out. The features reuse the show's own media (a walk's still, a cut,
a dashboard row), so they need no producer of their own.

The show follows as the extra, under "Every project, a scene at a time". Experience
follows the show, and "What I'm investigating" (the gaps, each a question) comes last.

## The desktop workspace

At 64rem wide and 38rem high, `portfolio.ts` enhances the same static articles into
one viewport. Work, Experience and Investigations switch the stage; one accordion
item is open at a time. Work opens on its first item: when the scenarios show
(below), the newest drop among those whose frames are all there, else the first
of those in `stories.ts`; with no scenario, the Rust service. The same work, walkthrough and
investigation nodes go back in document order when the viewport no longer fits.
Phones and no-script readers still have the existing document. The desktop stage
does not run the show’s shared typewriter or cube clock.

The readable copy is present immediately. The selection timer waits for media or
a bounded fallback and allows a playing demo to finish within the dwell budget.
Selecting an item or section stops rotation until Resume; keyboard focus inside
the evidence and hidden tabs do not advance it. Reduced motion starts without
rotation or autoplay. The visible Android demo uses the same controlled player as
its Watch link, starts muted, and retains the still as its poster.

A normal Pages publish checks the built lead stills and demo before replacing the
public site. PR previews and the local build can still exercise the compact fallback.
Optional walkthrough and investigation media are not publish blockers.

## The show

The show is a script (C1180): `show.ts` lists the episodes, a
project each. Each episode is one to four scenes, and each scene is some copy and two faces.

- **Copy.** A scene's copy is a chapter of the episode's walkthrough
  (`apps/www/tests/walk/jobs-walkthrough.json`,
  `packages/video-motion/walks/home-server.json`), or its own words where there is none,
  marked `draft` until the owner has read them. A draft shows only in a preview
  (`SITE_SHOW_DRAFTS=1`), never on Pages; agreeing one sets its `draft` to false.
- **Timing.** `timeline.ts` lays the whole show on one clock: copy streams in, then the
  cubes turn.
- **Faces.** The faces are made by `apps/www/scripts/show-faces.ts` in the producer jobs:
  each still copied from a walk's screens, each cut taken silent from a rendered video by
  shot, and each still of an app's route (a `screen` face) copied from the same Snips
  Capture run's bundle (`docs/snips.md`), on sample data. A face the build doesn't have
  shows its title card.
- **The server's dashboards are sample data.** Each server scene is one grouping, a row of
  one of the server's Grafana dashboards (C1441), drawn from a pool of eight. Its two panels
  are its faces, on the cubes and the phone's deck. On a wide screen the whole row shows on
  the **dashboard band** under the stage (C1443): a plate a place, each the row of the server
  scene in view, the last held while other episodes play and the first draw's first row on
  the page's first round, captioned with the grouping's name and "sample data". The band
  keeps one shape, so the page never changes size. The producer makes both
  (`stills/server/NN.png`, `stills/server/rows/NN.png`), and the cores gap's still, from
  paulgsc/server's jsonnet over a made-up week of telemetry, in Site Assets' `dashboards`
  job (`packages/video-motion/scripts/dashboards-on-sample.sh`). Home and its numbers are
  never reached (the owner on #3401, 2026-11-23), and the episode's words say so.
- **Skeletons.** Until an episode's pair turns in, each of its places stands as a skeleton
  of what is coming, a clip's frame or a still's, by the face's slot (`slotOf`, C1185).

- **The cubes.** On a wide screen every block is a cube in one family (C1424): the copy
  block turns about Y, an episode a face, and each media block about X, a scene a face.
  Each faces the reader square-on at rest; its depth shows as it turns, the faces coming
  round on a closed, rounded shell with opaque blank faces and end caps. A media cube
  stands as tall as its episode's narrowest picture needs (`pairTall`), and each face's
  picture sits in an aperture of its own shape.

## Pools

An episode can hold a pool of snacks instead of fixed scenes (#3473, C1440): more than a
page shows, each a short first-person line, its two faces, and the record its words rest
on (`from`: an issue, a call or a file). The page is built with the pool's first draw in
place, which is what a reader with no script sees. With the script, each visit draws
afresh (`drawSnacks` over the repo's seeded Fisher-Yates; `pool-dom.ts`) and puts the drawn snacks in the same places, from an
inert template that holds every snack, so nothing in it loads until drawn. The show's
clock times each place for the pool's longest title and lines (`timedScenes`), so any
draw fits. The Android episode's pool says why its apps exist: growth through engagement,
with friction as one reason a weak muscle goes untrained.

## The show on a phone

Below 900 px, with the script, the show is a deck (`deck.ts`): one scene at a time, its
narration and its two faces. A swipe on any of the three turns all three together about Y,
following the finger and easing into the next face once let go. It goes round: past the
last scene to the first, and back. The finger is read by the phone's own pager
(`createPager`, `@some-ui/shared`), so the landing turns as the APK's decks do. Dots say
where you are, the arrow keys turn it, and a screen reader hears each scene once it lands.
Without the script, or with it blocked, the same scenes lie flat as a list.

## Media

Each face's clip or still sits in an aperture of its own shape, over its preview: the
producer's 40 px WebP frame (`show-faces.ts`), which the build serves within
`PREVIEW_BUDGET` (2 KiB each, 24 KiB a page), else broad theme shapes. Both carry one still
grain and the slot's mark, and a sheen crosses twice while the media waits. With the
script, the media crossfades in once it can be shown (a still decoded, a clip's first
frame), and gives way to the title card if it fails. Without it, the media paints over its
preview as it loads. The show's clips are ambient on every screen: autoplay, muted, loop, inline, no
controls (a feature's demo is the one clip with controls, and only once pressed). With the script, a clip plays only while its face is in view (on screen, and on
the stage only while the show's clock has its scene up). A reader who prefers less motion
sees each clip's preview, still.

## Frozen captures

An investigation's figures are evidence: a write-up cites what a browser showed on one
day, at one commit, so a later recapture must never take their place. Such figures are
frozen once as a capture. Its manifest sits beside the write-up,
`investigations/<investigation>-capture.json` (Page Filter's is the first), and names
the capture's id, the commit it was taken at, its release tag, and the byte count and
SHA-256 of the archive and of every figure in it. `frozen-capture.ts` reads it, for the
two places that touch the archive:

- **Publishing.** The archive becomes a GitHub release under the manifest's tag, made
  only by the Publish Frozen Capture workflow (`.github/workflows/publish-capture.yml`),
  so the release says which run made it and from which manifest. Run it from main,
  under Actions, with the capture's id and an https link that downloads the archive
  without signing in (`investigation` only if two manifests share the id). It checks
  the archive's size and SHA-256, then that it holds exactly the manifest's figures,
  each with its size and SHA-256, and publishes nothing if any differs. The release
  names the pinned commit, is never marked latest, and its notes link the run and the
  manifest. Run again, it changes nothing when the release already holds the same
  archive, and fails, for a person to look at, when the tag holds anything else.
- **Building.** `fetch-site-media.sh` downloads each manifest's release, runs the same
  checks (`scripts/verify-capture.sh`), and moves the figures in only if all pass. The
  renderer checks each figure against the manifest again. Without them, the figures
  keep their labelled fallback.

Neither step extracts a path from the archive: each figure the manifest names is
streamed out by name and cut at its expected size plus one byte.

## Themes

The landing wears the repo's session themes (C1184): `themes.ts` takes each one's colours
from `@some-ui/styles` when the site is built, and the page names no colour of its own.
The device's light or dark setting picks Mochi or Mochi Night, and the header's theme
picker (radios, no script) tries any other; the page keeps nothing about the choice. It
opens behind the app's own palette icon, drawn from lucide at build time
(`theme-icons.ts`), as the app's theme switcher shows it, and closes on a click outside
it, on Escape, or when a theme is picked: its open state is a popover, which the browser
dismisses.

A slot's media may come in a light and a dark variant (C1925, `variants.ts`): drawn on
Mochi and on Mochi Night, kept beside each other under the slot's folder as `light/` and
`dark/` (`stills/android/light/09.png`). Each theme shows the variant of its own mode: the
device's by default, the picked theme's over it. A slot stays one element whose sources the
device's setting picks (a still's `<picture>`, a clip's `<video>`), so the browser fetches
only the variant it shows, with scripting on or off (C1926); when a reader picks a theme of
the other mode, the script moves each slot to its variant. Room a card leaves around a
themed picture (a cube taller than its picture) is the variant's own ground,
`--media-ground`. A slot without both variants shows its own file in every theme.
`tests/local-mode/landing-variants.spec.ts` holds that the hidden variant is never fetched,
that the script follows the picker, and that a themed clip that fails shows its title card.

## The mochi

Until the owner's photo is bundled, the photo slot holds the mochi (`mochi.ts`). It blinks
and sways (C1186), and a reader can send it a hug (C1187): it is a button, and pressing it
squeezes it and sets a heart rising past its frame, all CSS, with no script and nothing
kept. Both play at every width where the reader allows motion, the phone included
(C1423); on a touch screen a quick tap plays the hug as the finger lifts. A reader who prefers less
motion gets a still heart that fades.

## Previewing a branch on your machine

To see a branch's site exactly as Pages would serve it, before it merges and without a
Pages run (C1111):

```sh
git fetch origin && git checkout <branch>
nix develop .#ci --command pnpm install
nix develop .#ci --command pnpm --filter www preview:pages
```

Run it in the repo's `.#ci` shell, the one Pages builds in. That shell carries the Node and
pnpm `nix/node` pins (`packageManager` is a copy of them), plus `pdftotext` for the
résumé's checks. The `default` shell has no Node or pnpm. A pnpm from outside the flake
(a global or home-manager install) that differs from `packageManager` tries to fetch and
switch to the pinned one, and can fail before it runs anything.

It fetches the newest media from main's runs, builds www with the Pages build's settings
(the `pages` profile, static data, the `/some-ui/` base), and serves the result at
http://localhost:4173/some-ui/ until you press Ctrl-C.

It needs:

- Nix, for the `.#ci` shell (or pnpm and Node at the versions `packageManager` and
  `.nvmrc` name);
- `gh`, signed in to an account that can read this repository's Actions (`gh auth status`).

Without `gh`, the command says so, and the page shows each slot's placeholder, as a
deploy with no media would. If a fetch finds nothing, the media from your last preview
stay. The first build takes a few minutes. A later one rebuilds only what changed. One
difference from Pages: a path the site doesn't have shows the landing here, where Pages
shows its 404 page.

### Scenario accordion

When the Pages build has the recorded frames for a scenario, Work opens that
scenario as one row. The right-hand stage shows its beats in order. The border
measures the entire row, the portfolio pause preserves the current beat, and
Previous/Next lets a reader step through without rotation. At narrow widths or
without script all beats read in order as a regular article. Each scenario's
evidence is a set of stills, then its walk's silent recording when the capture
has one.

`stories.ts` names the editorial beats and their exact walk labels.

The newest app leads (C2370). A story whose app, or the version of it shown, went
out new carries the day it did (`dropped`). Of the scenarios the build can show,
the one with the newest day comes first, on the page, in the desktop workspace and
on the phone's cubes alike, and only it carries the "Latest drop" badge and the
day (`words.ts`, `latestDrop`, `droppedOn`); the rest keep their order. A new app
is one more story with its day: nothing else moves it. Its frames come from its
own walk like any other, so until a capture has them it is withheld whole, and
no badge shows. The redesigned Clock is the first such story (#3937): its walk
(`packages/video-motion/src/walk/clock.ts`) seeds a made-up Monday morning into
the phone's own Clock records (`tests/walk/clock-morning.json`) before Clock opens.
The APK and dashboard stops are from their own sample fixtures; the failed
essay is not an explanation of the Grafana trace. Snips Capture exports the
matching real frames as `site-assets-stories-<sha>`; the existing Pages asset
fetch picks up the newest successful capture from main. Raw captures are not
checked in. A missing frame withholds that whole story, and with no complete
stories Work falls back to its existing artifacts. To locally stage a verified
capture, run `tsx scripts/portfolio-story-assets.ts <walks> <site-media>` from
`apps/www` before building Pages.
