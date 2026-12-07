/**
 * The game-day recorder through a game that moves (GWB24, #3723): the
 * phone page's recorder over the fixture's drive (`fixtureFeed`, told beat
 * by beat with `advance`) on the page's own clock, which this walk holds
 * and moves (`passes`), so how long the walk itself takes changes nothing. Before a snap, a bite talks, falls quiet and stops
 * itself; Undo's moment passes; during the drive, one that never falls
 * quiet stops at the minute; after the big play, one said on what just
 * happened changes unit and is stopped; one is picked from Every scenario;
 * and the drive reaches halftime. Every tap is held to HS1 as
 * `./stays-put-rounds.spec.ts`'s are, at each of `PHONE_VIEWPORTS`.
 *
 * - Family: the quiet stop, the minute's cap and Undo's expiry, each on
 *   the page's clock, and an offer arriving between bites, at each phone.
 * - Proof: this spec.
 * - Tolerance: a real Sunday (#2080's real-phone run stands): the drive is
 *   made up, and home's socket is not in it.
 */
import type { Locator, Page } from "@playwright/test"
import type { MicScript } from "@some-ui/voice-capture/testing"
import { button, waitsFor, type Tap } from "@tests/layout-invariants/stays-put"

import { happens, passes, walkEachPhone } from "./harness"

/** Talks for a second, then falls quiet. */
const QUIETS: MicScript = {
  open: { kind: "after", ms: 0 },
  finish: { kind: "after", ms: 0 },
  level: 0.4,
  quietAfterMs: 1_000,
  bytes: 5,
}

/** Talks for as long as it is open. */
const TALKS: MicScript = { ...QUIETS, quietAfterMs: undefined }

/** A Sunday afternoon, the page's clock from the start. */
const SUNDAY = Date.UTC(2026, 10, 1, 21)

const kept = (page: Page): Locator => page.getByText(/^Kept, /)

const recording = (page: Page): Locator =>
  page.getByRole("button", { name: "Stop, and keep it" })

const undo = (page: Page): Locator => page.getByRole("button", { name: "Undo" })

/** The recording's meter, as the take last read it. */
const level =
  (value: string) =>
  (page: Page): Locator =>
    page.locator(`[role=meter][aria-label="Level"][aria-valuenow="${value}"]`)

const DRIVE: ReadonlyArray<Tap> = [
  happens("script", "the next bite talks, then falls quiet", QUIETS),
  {
    ...button(/3rd & 9 at the SEA 38/, "says the likeliest, before the snap"),
    reflows: "step: the bite records in place of the offers",
  },
  // Each step waits on the meter, so the take has read the clock it moved
  // to before the next move: heard, then quiet.
  passes(500, "talks a while", { then: level("0.4") }),
  passes(1_000, "the talking stops", { then: level("0") }),
  passes(3_000, "stays quiet, and the bite stops itself", {
    then: kept,
    reflows: "step: back to the offers, the bite's row below",
  }),
  waitsFor(undo, "Undo is offered"),
  passes(3_000, "Undo is still offered, its moment not over", { then: undo }),
  passes(3_000, "Undo's moment passes", { then: undo, hidden: true }),
  {
    ...happens("advance", "the third down is converted"),
    reflows: "step: home's next offer, during the drive",
  },
  waitsFor((page) => page.getByText("1st & 10 at the SEA 22"), "it shows"),
  happens("script", "the next bite never falls quiet", TALKS),
  {
    ...button(/1st & 10 at the SEA 22/, "says it, during the drive"),
    reflows: "step: the bite records in place of the offers",
  },
  passes(59_000, "still recording, short of the minute", {
    then: recording,
  }),
  passes(2_000, "the minute runs out, and the bite stops itself", {
    then: (page) => page.getByText(/^Kept, 6[01] s\.$/),
    reflows: "step: back to the offers, the bite's row below",
  }),
  {
    ...happens("advance", "the big play"),
    reflows: "step: home's next offer, after the big play",
  },
  {
    ...button(/22-yard touchdown run/, "says what just happened"),
    reflows: "step: the bite records in place of the offers",
  },
  button(/^SF offense/, "moves it to the next unit"),
  {
    ...button("Stop, and keep it", "keeps it"),
    reflows: "step: back to the offers, the bite's row below",
  },
  {
    ...button("Every scenario", "opens every scenario"),
    reflows: "sheet: every scenario, over the screen",
  },
  {
    does: "picks the first scenario listed",
    act: (page) =>
      page.getByRole("dialog").getByRole("listitem").first().click(),
    reflows: "step: the bite records in place of the sheet",
  },
  {
    ...button("Stop, and keep it", "keeps it"),
    reflows: "step: back to the offers, the bite's row below",
  },
  {
    ...happens("advance", "the extra point"),
    reflows: "step: home's next offer",
  },
  {
    ...happens("advance", "the half ends"),
    reflows: "step: home's next offer, at halftime",
  },
  waitsFor((page) => page.getByText("SF up 11 at the half"), "halftime shows"),
]

walkEachPhone("the recorder through a game that moves (GWB24)", [
  {
    panel: "rounds-game-week",
    ready: /^Say it first$/,
    taps: DRIVE,
    label: "game day, a drive",
    freshStorage: true,
    clock: SUNDAY,
  },
])
